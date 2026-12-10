import { getEmailAddress } from "@/lib/email/address";
import type { OutboundProviderMessage } from "@/lib/email/outbound-provider-types";

/**
 * Sending through Mailgun's HTTP API. Configured only with Worker secrets and variables, so the key is never
 * stored in the database:
 * - `MAILGUN_API_KEY` (secret).
 * - `MAILGUN_REGION`: "eu" for domains created in Mailgun's EU region; anything else means US.
 * - `MAILGUN_DOMAIN`: only when the domain verified in Mailgun differs from the sender's (a subdomain, say).
 */
export type MailgunConfig = { apiKey: string; baseUrl: string; domain: string };

type MailgunEnv = { MAILGUN_API_KEY?: string; MAILGUN_REGION?: string; MAILGUN_DOMAIN?: string };

export function getMailgunStatus(env: CloudflareEnv, hostname: string) {
	const vars = env as unknown as MailgunEnv;
	return {
		configured: !!vars.MAILGUN_API_KEY?.trim(),
		region: vars.MAILGUN_REGION?.trim().toLowerCase() === "eu" ? ("eu" as const) : ("us" as const),
		domain: vars.MAILGUN_DOMAIN?.trim() || hostname,
	};
}

export function requireMailgunConfig(env: CloudflareEnv, hostname: string): MailgunConfig {
	const status = getMailgunStatus(env, hostname);
	if (!status.configured) throw new Error("Mailgun is selected but the MAILGUN_API_KEY secret is not set");
	return {
		apiKey: (env as unknown as MailgunEnv).MAILGUN_API_KEY!.trim(),
		baseUrl: status.region === "eu" ? "https://api.eu.mailgun.net" : "https://api.mailgun.net",
		domain: status.domain,
	};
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
