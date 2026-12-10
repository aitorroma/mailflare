import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { domains } from "@/db/schema";
import { isPublicHttps } from "@/lib/domains/resend-receiving";
import { mailgunRequest } from "@/lib/email/mailgun";
import { getMailgunFeed, requireMailgunSettings, saveMailgunFeed } from "@/lib/email/mailgun-settings";
import { addWebhookUrl, FEED_EVENTS, removeWebhookUrl } from "@/lib/email/mailgun-webhooks";

export const mailgunEventsUrl = (origin: string) => `${origin.replace(/\/$/, "")}/api/provider-events/mailgun`;

/** Points the bounce and complaint webhooks of every Mailgun sending domain at this app. */
export async function setupMailgunFeed(env: CloudflareEnv, origin: string): Promise<void> {
	if (!isPublicHttps(origin)) {
		throw new Error("Mailgun delivers events by calling this app over public HTTPS. Set APP_URL to your public address (localhost will not work).");
	}
	const settings = await requireMailgunSettings(env);
	const rows = await getDb(env).select({ hostname: domains.hostname }).from(domains).where(eq(domains.sendingProvider, "mailgun"));
	const hostnames = rows.map((row) => row.hostname);
	if (!hostnames.length) throw new Error("Choose Mailgun as the sending provider of a domain first");
	// Read only: asking Mailgun to create the key would replace the one other systems verify with.
	const key = await mailgunRequest<{ http_signing_key?: string }>(settings, "GET", "/v5/accounts/http_signing_key");
	if (!key.ok || !key.data?.http_signing_key) throw new Error(`Mailgun webhook signing key: ${key.data?.message ?? `request failed (${key.status})`}`);
	const url = mailgunEventsUrl(origin);
	const feed = { url, signingKey: key.data.http_signing_key, domains: hostnames, connected: false };
	// Saved before registering, so that the first event already verifies.
	await saveMailgunFeed(env, feed);
	for (const hostname of hostnames) {
		for (const event of FEED_EVENTS) await addWebhookUrl(settings, hostname, event, url);
	}
	await saveMailgunFeed(env, { ...feed, connected: true });
}

export async function removeMailgunFeed(env: CloudflareEnv): Promise<void> {
	const feed = await getMailgunFeed(env);
	if (!feed) return;
	const settings = await requireMailgunSettings(env);
	for (const hostname of feed.domains) {
		for (const event of FEED_EVENTS) await removeWebhookUrl(settings, hostname, event, feed.url).catch(() => undefined);
	}
	await saveMailgunFeed(env, null);
}
