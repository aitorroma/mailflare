/** `at` is the time of day (epoch ms), kept only when the provider sends clock times. */
export type TranscriptLine = { ms: number; speaker: string; text: string; at?: number };

/** Room for a long call while staying under D1's row limit. */
const MAX_STORED_CHARS = 900_000;

export function csvRows(source: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = "";
	let quoted = false;
	for (let i = 0; i < source.length; i++) {
		const char = source[i];
		if (quoted) {
			if (char !== '"') field += char;
			else if (source[i + 1] === '"') { field += '"'; i++; }
			else quoted = false;
		} else if (char === '"') quoted = true;
		else if (char === ",") { row.push(field); field = ""; }
		else if (char === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
		else if (char !== "\r") field += char;
	}
	if (field || row.length) { row.push(field); rows.push(row); }
	return rows;
}

/**
 * RealtimeKit publishes the transcript as CSV (start ms, peer, user, custom id, name, text)
 * or JSON ({ startTime, sentence, peerData: { displayName } }). Times become offsets from the first line.
 */
export function parseTranscript(source: string): TranscriptLine[] {
	const trimmed = source.trim();
	let lines: TranscriptLine[] = [];
	if (trimmed.startsWith("[")) {
		try {
			lines = (JSON.parse(trimmed) as { startTime?: number; sentence?: string; peerData?: { displayName?: string } }[])
				.map((item) => ({ ms: Number(item.startTime) || 0, speaker: item.peerData?.displayName ?? "", text: item.sentence?.trim() ?? "" }));
		} catch {
			return [];
		}
	} else {
		lines = csvRows(trimmed)
			.filter((row) => row.length >= 6 && Number.isFinite(Number(row[0])))
			.map((row) => ({ ms: Number(row[0]), speaker: row[4].trim(), text: row.slice(5).join(",").trim() }));
	}
	lines = lines.filter((line) => line.text).sort((a, b) => a.ms - b.ms);
	// The documented offsets in milliseconds start near zero, but real calls carry clock times in seconds
	// with decimals. Either kind of clock time would print as days, so it is measured from the first line.
	const first = lines[0]?.ms ?? 0;
	const scale = first > 1e8 && first < 1e11 ? 1000 : 1;
	const base = first > 1e8 ? first : 0;
	let size = 0;
	const kept: TranscriptLine[] = [];
	for (const line of lines) {
		size += line.text.length + line.speaker.length + 32;
		if (size > MAX_STORED_CHARS) break;
		kept.push({ ...line, ms: Math.round((line.ms - base) * scale), ...(base ? { at: Math.round(line.ms * scale) } : {}) });
	}
	return kept;
}

/** Joins what one person says in a row; a minute of silence starts a new paragraph. */
export function groupTranscript(lines: TranscriptLine[]): TranscriptLine[] {
	const groups: TranscriptLine[] = [];
	let last = 0;
	for (const line of lines) {
		const group = groups[groups.length - 1];
		if (group && group.speaker === line.speaker && line.ms - last < 60_000) group.text += ` ${line.text}`;
		else groups.push({ ...line });
		last = line.ms;
	}
	return groups;
}

export function formatOffset(ms: number): string {
	const total = Math.max(0, Math.floor(ms / 1000));
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
}
