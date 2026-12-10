import { csvRows } from "./transcript-utils";

export type ChatLine = { at: string | null; speaker: string; text: string };

/** The export's columns are not documented, so they are found by name. */
const column = (header: string[], ...names: string[]) => {
	for (const name of names) {
		const index = header.findIndex((cell) => cell.toLowerCase().replace(/[^a-z]/g, "") === name);
		if (index >= 0) return index;
	}
	return -1;
};

/** A message may be plain text or a JSON payload holding the text, link or file name. */
function messageText(value: string): string {
	const text = value.trim();
	if (!text.startsWith("{")) return text;
	try {
		const data = JSON.parse(text) as Record<string, unknown>;
		const found = [data.message, data.text, data.link, data.url, data.name].find((item) => typeof item === "string" && item);
		return typeof found === "string" ? found.trim() : text;
	} catch {
		return text;
	}
}

function clockTime(value: string): string | null {
	const number = Number(value);
	// Seconds and milliseconds since 1970 are told apart by their size.
	const date = new Date(value.trim() && Number.isFinite(number) ? (number < 1e11 ? number * 1000 : number) : value);
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function parseChat(source: string | null): ChatLine[] {
	const rows = csvRows((source ?? "").trim());
	if (rows.length < 2) return [];
	const header = rows[0];
	const text = column(header, "message", "payload", "text", "content", "body");
	if (text < 0) return [];
	const speaker = column(header, "displayname", "name", "sendername", "sender", "username");
	const time = column(header, "createdat", "timestamp", "time", "sentat", "createdatms");
	return rows.slice(1)
		.map((row) => ({ at: time < 0 ? null : clockTime(row[time] ?? ""), speaker: speaker < 0 ? "" : (row[speaker] ?? "").trim(), text: messageText(row[text] ?? "").slice(0, 4000) }))
		.filter((line) => line.text)
		.slice(0, 2000);
}
