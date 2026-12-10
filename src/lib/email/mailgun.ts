import { getEmailAddress } from "@/lib/email/address";
import type { OutboundProviderMessage } from "@/lib/email/outbound-provider-types";

/**
 * Mailgun's HTTP API. The key comes from the `MAILGUN_API_KEY` secret or, failing that, from the settings saved
 * on the Domains page. `MAILGUN_REGION` is "eu" or "us"; `MAILGUN_WEBHOOK_URL` is optional.
 */
export type MailgunSettings = { apiKey: string; region: "eu" | "us"; webhookUrl?: string };
export type MailgunConfig = { apiKey: string; baseUrl: string; domain: string };

export const mailgunBaseUrl = (region: MailgunSettings["region"]) => (region === "eu" ? "https://api.eu.mailgun.net" : "https://api.mailgun.net");

export function readMailgunEnv(env: CloudflareEnv): MailgunSettings | null {
	const vars = env as unknown as Record<string, string | undefined>;
	const apiKey = vars.MAILGUN_API_KEY?.trim();
	if (!apiKey) return null;
	return { apiKey, region: vars.MAILGUN_REGION?.trim().toLowerCase() === "eu" ? "eu" : "us", webhookUrl: vars.MAILGUN_WEBHOOK_URL?.trim() || undefined };
}

export async function mailgunRequest<T>(settings: Pick<MailgunSettings, "apiKey" | "region">, method: string, path: string, fields?: Record<string, string>): Promise<{ status: number; ok: boolean; data: (T & { message?: string }) | null }> {
	let body: FormData | undefined;
	if (fields) {
		body = new FormData();
		for (const [name, value] of Object.entries(fields)) body.append(name, value);
	}
	const response = await fetch(`${mailgunBaseUrl(settings.region)}${path}`, { method, headers: { Authorization: `Basic ${btoa(`api:${settings.apiKey}`)}` }, body });
	return { status: response.status, ok: response.ok, data: (await response.json().catch(() => null)) as (T & { message?: string }) | null };
}

export async function sendWithMailgun(config: MailgunConfig, message: OutboundProviderMessage): Promise<{ messageId: string }> {
	const messageId = message.headers?.["Message-ID"] ?? `<${crypto.randomUUID()}@${getEmailAddress(message.from).split("@")[1] || config.domain}>`;
	const form = new FormData();
	form.append("from", message.from);
	for (const field of ["to", "cc", "bcc"] as const) {
		for (const address of message[field] ?? []) form.append(field, address);
	}
	form.append("subject", message.subject);
	// Mailgun refuses a message with neither body.
	if (message.text || !message.html) form.append("text", message.text || " ");
	if (message.html) form.append("html", message.html);
	for (const [name, value] of Object.entries({ ...message.headers, "Message-ID": messageId })) {
		form.append(`h:${name}`, value);
	}
	// This is person-to-person mail: never rewrite links or add a tracking pixel.
	form.append("o:tracking", "no");
	for (const attachment of message.attachments ?? []) {
		const blob = new Blob([attachment.content], { type: attachment.type });
		// Mailgun takes the Content-ID of an inline part from its filename.
		if (attachment.disposition === "inline" && attachment.contentId) form.append("inline", blob, attachment.contentId);
		else form.append("attachment", blob, attachment.filename);
	}

	const response = await fetch(`${config.baseUrl}/v3/${encodeURIComponent(config.domain)}/messages`, {
		method: "POST",
		headers: { Authorization: `Basic ${btoa(`api:${config.apiKey}`)}` },
		body: form,
	});
	const body = (await response.json().catch(() => null)) as { id?: string; message?: string } | null;
	if (!response.ok) throw new Error(`Mailgun: ${body?.message ?? `request failed (${response.status})`}`);
	// `id` is the Message-ID the message left with; replies thread against it.
	return { messageId: body?.id ?? messageId };
}
