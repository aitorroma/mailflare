const PARTICLES = new Set(["de", "del", "la", "las", "los", "y", "i", "da", "van", "von"]);

const capital = (part: string) => part.charAt(0).toLocaleUpperCase("es") + part.slice(1);

/**
 * "ana lópez" and "ANA LÓPEZ" read "Ana López". A word already written with capitals among lower case ones
 * ("McKenzie", "NimboxSRE") is the person's own spelling and stays.
 */
export function formatPersonName(name: string): string {
	const text = name.trim().replace(/^["']+|["']+$/g, "").trim();
	if (!text || text.includes("@")) return text;
	const shouting = text === text.toLocaleUpperCase("es") && (text.includes(" ") || text.length > 4);
	return (shouting ? text.toLocaleLowerCase("es") : text)
		.split(/\s+/)
		.map((word, index) => {
			if (word !== word.toLocaleLowerCase("es")) return word;
			if (index > 0 && PARTICLES.has(word)) return word;
			return word.split("-").map(capital).join("-");
		})
		.join(" ");
}

/** What to call a contact: their name, else "name.surname@" read as a name, else the address. */
export function contactLabel(contact: { displayName: string | null; email: string }): string {
	if (contact.displayName?.trim()) return formatPersonName(contact.displayName);
	const local = contact.email.split("@")[0];
	return /^\p{L}{2,}(\.\p{L}{2,})+$/u.test(local) ? formatPersonName(local.replace(/\./g, " ")) : contact.email;
}
