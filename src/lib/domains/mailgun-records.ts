export type MailgunDnsRecord = { record_type: string; name: string; value: string; valid?: string };

/**
 * Only what sending needs: SPF and DKIM. Mailgun's MX records would take over the domain's incoming mail, and
 * its tracking CNAME is useless with tracking off.
 */
export function sendingDnsRecords(records: MailgunDnsRecord[] | undefined): MailgunDnsRecord[] {
	return (records ?? []).filter((record) => record.record_type === "TXT" || (record.record_type === "CNAME" && record.name.includes("._domainkey.")));
}

/** A TXT value as one string, without the quoting Cloudflare may keep around its chunks. */
export const unquoteTxt = (value: string) => value.trim().replace(/"\s+"/g, "").replace(/^"|"$/g, "");

export const isSpf = (value: string) => /^v=spf1(\s|$)/i.test(unquoteTxt(value));

/**
 * A domain may only have one SPF record, so Mailgun's `include` goes into the existing one, before its `all`.
 * Returns null when nothing needs to change.
 */
export function mergeSpf(existing: string, required: string): string | null {
	const terms = unquoteTxt(existing).split(/\s+/);
	const missing = unquoteTxt(required).split(/\s+/).filter((term) => term.startsWith("include:") && !terms.some((have) => have.replace(/^\+/, "").toLowerCase() === term.toLowerCase()));
	if (!missing.length) return null;
	const all = terms.findIndex((term) => /^[+~?-]?all$/i.test(term));
	terms.splice(all === -1 ? terms.length : all, 0, ...missing);
	return terms.join(" ");
}
