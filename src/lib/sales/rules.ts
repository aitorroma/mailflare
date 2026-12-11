/** Fork: who the sales agent considers a person worth following up. Pure, so it can be tested on its own. */
const PUBLIC_MAIL = /^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|mac|aol|gmx|proton|protonmail|pm|zoho|telefonica|movistar|orange|terra|wanadoo|ono)\./;
const MACHINE = /^(no-?reply|do-?not-?reply|notifications?|notificaciones|mailer-daemon|postmaster|bounces?|billing|invoices?|facturacion|facturas|newsletter|news|alerts?|alertas|automated|robot|system|root|cron)([.+_-][^@]*)?@/i;

export const domainOf = (email: string) => email.split("@")[1]?.toLowerCase() ?? "";
export const isPublicDomain = (domain: string) => PUBLIC_MAIL.test(domain);
export const parseDomains = (value: string) => [...new Set(value.toLowerCase().split(/[\s,;]+/).map((item) => item.replace(/^.*@/, "")).filter((item) => item.includes(".")))];

export const isIgnored = (domain: string, ignored: string[]) => ignored.some((item) => domain === item || domain.endsWith(`.${item}`));

/** An outside person: not a machine, not one of our domains, not a domain the user asked to leave out. */
export function isProspect(email: string, ownDomains: Set<string>, ignored: string[]): boolean {
	const domain = domainOf(email);
	return !!domain && !MACHINE.test(email) && !ownDomains.has(domain) && !isIgnored(domain, ignored);
}

export type ThreadMessage = { id: string; threadId: string | null; direction: "inbound" | "outbound"; status: string; fromAddr: string; toAddr: string; subject: string | null; createdAt: Date };

/** The latest real message of each conversation; `rows` come newest first. */
export function latestPerThread(rows: ThreadMessage[]): ThreadMessage[] {
	const seen = new Map<string, ThreadMessage>();
	for (const row of rows) {
		if (["draft", "spam", "trash"].includes(row.status) || (row.direction === "outbound" && row.status !== "sent")) continue;
		const key = row.threadId ?? row.id;
		if (!seen.has(key)) seen.set(key, row);
	}
	return [...seen.values()];
}
