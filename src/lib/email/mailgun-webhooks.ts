import { mailgunRequest, type MailgunSettings } from "@/lib/email/mailgun";

/** The events the suppression list listens to. */
export const FEED_EVENTS = ["permanent_fail", "complained"] as const;
export type MailgunEvent = (typeof FEED_EVENTS)[number];

/** Mailgun keeps at most this many addresses per event and domain. */
const MAX_URLS = 3;

type Hook = { webhook?: { urls?: string[]; url?: string } };

const hooksPath = (hostname: string) => `/v3/domains/${encodeURIComponent(hostname)}/webhooks`;
const failed = (hostname: string, result: { status: number; data: { message?: string } | null }) => new Error(`Mailgun webhook for ${hostname}: ${result.data?.message ?? `request failed (${result.status})`}`);

export async function webhookUrls(settings: MailgunSettings, hostname: string, event: MailgunEvent): Promise<string[]> {
	const result = await mailgunRequest<Hook>(settings, "GET", `${hooksPath(hostname)}/${event}`);
	if (result.status === 404) return [];
	if (!result.ok) throw failed(hostname, result);
	return result.data?.webhook?.urls ?? (result.data?.webhook?.url ? [result.data.webhook.url] : []);
}

/** Adds our address without removing the ones already there. */
export async function addWebhookUrl(settings: MailgunSettings, hostname: string, event: MailgunEvent, url: string): Promise<void> {
	const urls = await webhookUrls(settings, hostname, event);
	if (urls.includes(url)) return;
	if (urls.length >= MAX_URLS) throw new Error(`${hostname} already has ${MAX_URLS} ${event} webhooks in Mailgun; remove one there first`);
	const result = urls.length
		? await mailgunRequest(settings, "PUT", `${hooksPath(hostname)}/${event}`, { url: [...urls, url] })
		: await mailgunRequest(settings, "POST", hooksPath(hostname), { id: event, url });
	if (!result.ok) throw failed(hostname, result);
}

/** Removes our address and leaves the rest. */
export async function removeWebhookUrl(settings: MailgunSettings, hostname: string, event: MailgunEvent, url: string): Promise<void> {
	const urls = await webhookUrls(settings, hostname, event);
	if (!urls.includes(url)) return;
	const rest = urls.filter((value) => value !== url);
	const result = rest.length
		? await mailgunRequest(settings, "PUT", `${hooksPath(hostname)}/${event}`, { url: rest })
		: await mailgunRequest(settings, "DELETE", `${hooksPath(hostname)}/${event}`);
	if (!result.ok) throw failed(hostname, result);
}
