import { htmlToReadableText } from "@/lib/email/reply-content-utils";
import { getEmailAddress, parseEmailAddressParts } from "@/lib/email/address";
import type { ContentJudge } from "../types";
import { findHeader } from "../analyzers/utils";

/**
 * Asks TypeSafe's Jev model whether a message from an unfamiliar sender looks like phishing or unsolicited bulk
 * mail. Off unless `TYPESAFE_API_KEY` is set; `TYPESAFE_DOMAINS` (comma separated) limits it to some receiving
 * domains. What leaves: sender name and domain, subject, the start of the text, link domains and the
 * authentication results, with email addresses and long numbers masked. Any failure means "no opinion".
 */
const ENDPOINT = "https://api.typesafe.ai/v1/systemone";
const BODY_CHARS = 4000;
const TIMEOUT_MS = 4000;

const QUESTIONS = {
	phishing: { type: "noul", instructions: "Is this email an attempt to trick the recipient into giving credentials, money or personal data, or into opening something harmful?" },
	unsolicited: { type: "noul", instructions: "Is this email unsolicited bulk advertising or a cold sales pitch that the recipient did not ask for?" },
};

export function maskPersonalData(value: string): string {
	return value
		.replace(/[\w.+-]+@([\w-]+(?:\.[\w-]+)+)/g, "***@$1")
		.replace(/\b(?:[A-Z]{2}\d{2} ?)?(?:\d[ -]?){7,}\d\b/g, "[number]");
}

const probability = (value: unknown) => (typeof value === "number" && value >= 0 && value <= 1 ? value : null);

export function createJevJudge(env: CloudflareEnv, hostname: string): ContentJudge | undefined {
	const vars = env as unknown as Record<string, string | undefined>;
	const key = vars.TYPESAFE_API_KEY?.trim();
	if (!key) return undefined;
	const allowed = vars.TYPESAFE_DOMAINS?.split(",").map((value) => value.trim().toLowerCase()).filter(Boolean) ?? [];
	if (allowed.length && !allowed.includes(hostname.toLowerCase())) return undefined;

	return async ({ message, headers, urlDomains, envelopeFrom }) => {
		const from = message.fromAddr ?? envelopeFrom;
		const address = getEmailAddress(from);
		const text = message.text?.trim() ? message.text : htmlToReadableText(message.html);
		const state = {
			sender_name: maskPersonalData(parseEmailAddressParts(from).name ?? ""),
			sender_domain: address.slice(address.lastIndexOf("@") + 1).toLowerCase(),
			subject: maskPersonalData(message.subject ?? ""),
			body: maskPersonalData(text.replace(/https?:\/\/\S+/g, "[link]").replace(/\s+/g, " ").trim().slice(0, BODY_CHARS)),
			link_domains: urlDomains.slice(0, 15),
			authentication: maskPersonalData((findHeader(headers, "authentication-results") ?? "").slice(0, 300)),
		};
		try {
			const response = await fetch(ENDPOINT, {
				method: "POST",
				headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
				body: JSON.stringify({ model: "jev-latest", state, questions: QUESTIONS }),
				signal: AbortSignal.timeout(TIMEOUT_MS),
			});
			if (!response.ok) {
				console.warn(`Jev answered ${response.status}`);
				return null;
			}
			const data = (await response.json()) as { answers?: Record<string, { noul?: unknown }> };
			const phishing = probability(data.answers?.phishing?.noul);
			const unsolicited = probability(data.answers?.unsolicited?.noul);
			return phishing === null || unsolicited === null ? null : { phishing, unsolicited };
		} catch (error) {
			console.warn("Jev request failed", error instanceof Error ? error.name : "unknown");
			return null;
		}
	};
}
