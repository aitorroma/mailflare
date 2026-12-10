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

/**
 * Whether an SPF record already authorizes everything `required` includes, directly or through includes of
 * records we can read (`lookup` returns the TXT values at a name, or none for a name outside the zone).
 */
export async function spfCovers(existing: string, required: string, lookup: (name: string) => Promise<string[]>, depth = 3): Promise<boolean> {
	const missing = mergeSpf(existing, required);
	if (missing === null) return true;
	if (depth === 0) return false;
	for (const term of unquoteTxt(existing).split(/\s+/)) {
		const name = term.match(/^\+?(?:include:|redirect=)(.+)$/i)?.[1];
		if (!name) continue;
		for (const value of await lookup(name)) {
			if (isSpf(value) && await spfCovers(value, required, lookup, depth - 1)) return true;
		}
	}
	return false;
}
