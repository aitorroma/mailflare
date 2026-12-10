import { createDnsRecord, listDnsRecords, updateDnsRecord } from "@/lib/cloudflare-dns";
import { isManualZone } from "@/lib/domains/provision";
import { isSpf, mergeSpf, sendingDnsRecords, spfCovers, unquoteTxt, type MailgunDnsRecord } from "@/lib/domains/mailgun-records";
import { mailgunRequest, type MailgunSettings } from "@/lib/email/mailgun";
import { getMailgunFeed, requireMailgunSettings, saveMailgunFeed } from "@/lib/email/mailgun-settings";
import { addWebhookUrl, FEED_EVENTS, webhookUrls } from "@/lib/email/mailgun-webhooks";
import type { MailgunDomainView } from "@/lib/domains/mailgun-domain-types";
import type { DomainRow } from "@/lib/domains/types";

type MailgunDomain = { domain: { name: string; state: string }; sending_dns_records?: MailgunDnsRecord[] };

const domainPath = (hostname: string) => `/v4/domains/${encodeURIComponent(hostname)}`;

async function findDomain(settings: MailgunSettings, hostname: string): Promise<MailgunDomain | null> {
	const result = await mailgunRequest<MailgunDomain>(settings, "GET", domainPath(hostname));
	if (result.status === 404) return null;
	if (!result.ok || !result.data?.domain) throw new Error(`Mailgun: ${result.data?.message ?? `request failed (${result.status})`}`);
	return result.data;
}

const normalize = (value: string) => unquoteTxt(value).replace(/\s+/g, "").toLowerCase().replace(/\.$/, "");

/** TXT values at a name inside the zone; Cloudflare returns nothing for names that are not in it. */
const zoneTxt = (env: CloudflareEnv, zoneId: string) => async (name: string) =>
	(await listDnsRecords(env, zoneId, { type: "TXT", name })).map((item) => item.content ?? "");

async function isPublished(env: CloudflareEnv, zoneId: string, record: MailgunDnsRecord): Promise<boolean> {
	const existing = await listDnsRecords(env, zoneId, { type: record.record_type, name: record.name });
	if (isSpf(record.value)) {
		const spf = existing.find((item) => isSpf(item.content ?? ""));
		return !!spf && spfCovers(spf.content ?? "", record.value, zoneTxt(env, zoneId));
	}
	return existing.some((item) => normalize(item.content ?? "") === normalize(record.value));
}

/** Returns a warning when a different record already sits where Mailgun wants its own. */
async function publishRecord(env: CloudflareEnv, zoneId: string, record: MailgunDnsRecord): Promise<string | undefined> {
	const existing = await listDnsRecords(env, zoneId, { type: record.record_type, name: record.name });
	if (isSpf(record.value)) {
		const spf = existing.find((item) => isSpf(item.content ?? ""));
		if (spf?.id) {
			if (await spfCovers(spf.content ?? "", record.value, zoneTxt(env, zoneId))) return;
			const merged = mergeSpf(spf.content ?? "", record.value);
			if (merged) await updateDnsRecord(env, zoneId, spf.id, { content: spf.content?.startsWith('"') ? `"${merged}"` : merged });
			return;
		}
	} else if (existing.length) {
		// Never replace someone else's key at the same name.
		if (existing.some((item) => normalize(item.content ?? "") === normalize(record.value))) return;
		return `${record.name} already has a different ${record.record_type} record in Cloudflare; it was left as it is.`;
	}
	if (record.record_type === "CNAME") await createDnsRecord(env, zoneId, { type: "CNAME", name: record.name, content: record.value, ttl: 3600, proxied: false });
	else await createDnsRecord(env, zoneId, { type: "TXT", name: record.name, content: record.value, ttl: 3600 });
}

async function toView(env: CloudflareEnv, domain: DomainRow, found: MailgunDomain | null): Promise<MailgunDomainView> {
	const managed = !isManualZone(domain.zoneId);
	const records = sendingDnsRecords(found?.sending_dns_records);
	let missingDns: number | null = null;
	if (found && managed) {
		try { missingDns = (await Promise.all(records.map((record) => isPublished(env, domain.zoneId, record)))).filter((published) => !published).length; }
		catch { missingDns = null; }
	}
	return {
		registered: !!found,
		status: !found ? "not_registered" : found.domain.state === "active" ? "verified" : found.domain.state,
		records: records.map((record) => ({ record: isSpf(record.value) ? "SPF" : "DKIM", type: record.record_type as "TXT" | "CNAME", name: record.name, value: record.value, priority: null, status: record.valid === "valid" ? "verified" : "pending" })),
		dnsManaged: managed,
		missingDns,
	};
}

export async function getMailgunDomainView(env: CloudflareEnv, domain: DomainRow): Promise<MailgunDomainView> {
	return toView(env, domain, await findDomain(await requireMailgunSettings(env), domain.hostname));
}

/** Adds the user's permanent-failure webhook unless the domain already has one of their own; then the app's reporting hooks. */
async function ensureWebhook(env: CloudflareEnv, settings: MailgunSettings, hostname: string): Promise<string | undefined> {
	const feed = await getMailgunFeed(env);
	const warnings: string[] = [];
	try {
		if (settings.webhookUrl) {
			const urls = await webhookUrls(settings, hostname, "permanent_fail");
			if (!urls.some((url) => url !== feed?.url)) await addWebhookUrl(settings, hostname, "permanent_fail", settings.webhookUrl);
		}
		if (feed?.connected) {
			for (const event of FEED_EVENTS) await addWebhookUrl(settings, hostname, event, feed.url);
			if (!feed.domains.includes(hostname)) await saveMailgunFeed(env, { ...feed, domains: [...feed.domains, hostname] });
		}
	} catch (error) {
		warnings.push(error instanceof Error ? error.message : String(error));
	}
	return warnings.join(" ") || undefined;
}

/**
 * Creates the domain in Mailgun if needed, writes its SPF and DKIM to the Cloudflare zone (when Mailflare
 * manages it), asks Mailgun to verify and adds the webhook.
 */
export async function setupMailgunDomain(env: CloudflareEnv, domain: DomainRow): Promise<MailgunDomainView> {
	const settings = await requireMailgunSettings(env);
	let found = await findDomain(settings, domain.hostname);
	if (!found) {
		// The same account can hold it in the other region; creating it again here would split it in two.
		const other = settings.region === "eu" ? "us" : "eu";
		if (await findDomain({ ...settings, region: other }, domain.hostname).catch(() => null)) {
			throw new Error(`${domain.hostname} already exists in Mailgun's ${other.toUpperCase()} region. Change the region instead of creating it again.`);
		}
		const created = await mailgunRequest(settings, "POST", "/v4/domains", { name: domain.hostname });
		if (!created.ok) throw new Error(`Mailgun: ${created.data?.message ?? `could not create the domain (${created.status})`}`);
		found = await findDomain(settings, domain.hostname);
		if (!found) throw new Error("Mailgun created the domain but does not list it yet; try again");
	}
	const warnings: (string | undefined)[] = [];
	if (!isManualZone(domain.zoneId)) {
		for (const record of sendingDnsRecords(found.sending_dns_records)) warnings.push(await publishRecord(env, domain.zoneId, record));
	}
	await mailgunRequest(settings, "PUT", `${domainPath(domain.hostname)}/verify`);
	warnings.push(await ensureWebhook(env, settings, domain.hostname));
	return { ...(await toView(env, domain, await findDomain(settings, domain.hostname))), warning: warnings.filter(Boolean).join(" ") || undefined };
}

export async function verifyMailgunDomain(env: CloudflareEnv, domain: DomainRow): Promise<MailgunDomainView> {
	const settings = await requireMailgunSettings(env);
	let warning: string | undefined;
	if (await findDomain(settings, domain.hostname)) {
		await mailgunRequest(settings, "PUT", `${domainPath(domain.hostname)}/verify`);
		// A domain that already existed in Mailgun may not have it yet.
		warning = await ensureWebhook(env, settings, domain.hostname);
	}
	return { ...(await toView(env, domain, await findDomain(settings, domain.hostname))), warning };
}
