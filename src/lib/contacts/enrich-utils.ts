import type { ContactDetailsData } from "./details-types";

/** Where a reply starts quoting earlier mail, whose signatures are other people's. */
const QUOTE_START = /^\s*(>|-{2,}\s*(Original Message|Mensaje original|Forwarded message)|_{10,}|(De|From|Von):\s.+|(El|On)\s.{4,200}(escribió|wrote):?\s*$)/i;

/** The end of what the sender wrote themselves: where the signature is. */
export function signatureOf(text: string | null, html: string | null): string {
	const plain = text?.trim() ? text : (html ?? "")
		.replace(/<(style|script|blockquote)[\s\S]*?<\/\1>/gi, " ")
		.replace(/<(br|\/p|\/div|\/tr|\/li)[^>]*>/gi, "\n")
		.replace(/<[^>]+>/g, " ")
		.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
	const own: string[] = [];
	for (const line of plain.slice(0, 60_000).split(/\r?\n/)) {
		if (QUOTE_START.test(line) && own.some((item) => item.trim())) break;
		if (line.trim()) own.push(line.trim());
	}
	return own.slice(-30).join("\n").slice(-1500);
}

const squash = (value: string) => value.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

/**
 * The model's answer, keeping only what is written in the signatures: a value it made up, or reworded, is dropped.
 */
export function readSuggestion(answer: string, source: string): ContactDetailsData {
	const body = answer.replace(/<think>[\s\S]*?<\/think>/g, "");
	let data: Record<string, unknown>;
	try {
		data = JSON.parse(body.slice(body.indexOf("{"), body.lastIndexOf("}") + 1));
	} catch {
		return {};
	}
	const haystack = squash(source);
	const found = (value: unknown, min = 3) => (typeof value === "string" && squash(value).length >= min && haystack.includes(squash(value)) ? value.trim() : undefined);
	const out: ContactDetailsData = {};
	const title = found(data.title);
	const organization = found(data.organization, 2);
	const website = found(data.website, 4);
	const address = found(data.address, 8);
	const phones = (Array.isArray(data.phones) ? data.phones : []).flatMap((item) => found(item, 7) ?? []);
	if (title) out.title = title;
	if (organization) out.organization = organization;
	if (website) out.website = website;
	if (address) out.addresses = [{ type: "work", formatted: address }];
	if (phones.length) out.phones = [...new Set(phones)].slice(0, 5).map((value) => ({ type: "", value }));
	return out;
}
