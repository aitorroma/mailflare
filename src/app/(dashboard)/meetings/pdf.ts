import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import { formatOffset, groupTranscript } from "@/lib/meetings/transcript-utils";
import { formatUserDate } from "@/lib/time/utils";
import type { MeetingCall } from "./utils";

export type PdfLabels = { minutes: string; date: string; duration: string; participants: string; transcript: string };

const WIDTH = 595.28;
const HEIGHT = 841.89;
const MARGIN = 52;
const BODY = WIDTH - MARGIN * 2;
const NIGHT = rgb(0.059, 0.09, 0.165);
const INK = rgb(0.15, 0.18, 0.24);
const MUTED = rgb(0.43, 0.47, 0.55);
const LINE = rgb(0.89, 0.91, 0.94);
const TINT = rgb(0.953, 0.965, 0.99);
const WHITE = rgb(1, 1, 1);
const ACCENT = rgb(0.145, 0.388, 0.922);
const SPEAKERS = [ACCENT, rgb(0.05, 0.55, 0.45), rgb(0.72, 0.3, 0.05), rgb(0.5, 0.23, 0.75), rgb(0.75, 0.1, 0.35)];

/** The built-in PDF fonts cover Western European text only; anything else is dropped rather than failing. */
const clean = (font: PDFFont, text: string) => Array.from(text.replace(/\t/g, " ")).map((char) => {
	try { font.encodeText(char); return char; } catch { return ""; }
}).join("").replace(/ +([.,;:!?])/g, "$1");

function wrap(font: PDFFont, text: string, size: number, width: number): string[] {
	const lines: string[] = [];
	let line = "";
	for (const word of clean(font, text).split(/\s+/).filter(Boolean)) {
		const next = line ? `${line} ${word}` : word;
		if (line && font.widthOfTextAtSize(next, size) > width) { lines.push(line); line = word; }
		else line = next;
		while (font.widthOfTextAtSize(line, size) > width && line.length > 1) {
			let cut = line.length - 1;
			while (cut > 1 && font.widthOfTextAtSize(line.slice(0, cut), size) > width) cut--;
			lines.push(line.slice(0, cut));
			line = line.slice(cut);
		}
	}
	if (line) lines.push(line);
	return lines;
}

function minutesBetween(start: string | null, end: string | null): string {
	if (!start || !end) return "";
	const total = Math.max(1, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60_000));
	return total < 60 ? `${total} min` : `${Math.floor(total / 60)} h ${total % 60} min`;
}

/** A rectangle with rounded corners; `y` is its bottom edge, as everywhere in PDF. */
function card(page: PDFPage, x: number, y: number, width: number, height: number, color: RGB, radius = 8) {
	const r = Math.min(radius, width / 2, height / 2);
	// SVG paths grow downwards, so the path starts at the top edge.
	page.drawSvgPath(`M ${r} 0 H ${width - r} Q ${width} 0 ${width} ${r} V ${height - r} Q ${width} ${height} ${width - r} ${height} H ${r} Q 0 ${height} 0 ${height - r} V ${r} Q 0 0 ${r} 0 Z`, { x, y: y + height, color, borderWidth: 0 });
}

/** The minutes of one call as a document. */
export async function buildMinutesPdf(input: { title: string; date: string; brand: string; logo?: Uint8Array | null; call: MeetingCall; withTranscript: boolean; labels: PdfLabels }): Promise<Uint8Array> {
	const pdf = await PDFDocument.create();
	pdf.setTitle(input.title);
	pdf.setAuthor(input.brand);
	const regular = await pdf.embedFont(StandardFonts.Helvetica);
	const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
	let logo: PDFImage | null = null;
	// A logo in another format is left out.
	if (input.logo) logo = await pdf.embedPng(input.logo).catch(() => null);

	let page = pdf.addPage([WIDTH, HEIGHT]);
	let y = 0;

	const text = (value: string, x: number, baseline: number, size: number, font: PDFFont = regular, color: RGB = INK) =>
		page.drawText(clean(font, value), { x, y: baseline, size, font, color });

	// Cover band, as tall as the title needs.
	const titleLines = wrap(bold, input.title, 23, BODY).slice(0, 3);
	const band = 118 + titleLines.length * 28;
	page.drawRectangle({ x: 0, y: HEIGHT - band, width: WIDTH, height: band, color: NIGHT });
	page.drawRectangle({ x: 0, y: HEIGHT - band, width: WIDTH, height: 4, color: ACCENT });
	let brandX = MARGIN;
	if (logo) {
		card(page, MARGIN, HEIGHT - 62, 30, 30, WHITE, 7);
		page.drawImage(logo, { x: MARGIN + 4, y: HEIGHT - 58, width: 22, height: 22 });
		brandX += 40;
	}
	text(input.brand, brandX, HEIGHT - 51, 11.5, bold, WHITE);
	text(input.labels.minutes.toUpperCase(), MARGIN, HEIGHT - 96, 8.5, bold, rgb(0.55, 0.7, 1));
	titleLines.forEach((line, index) => text(line, MARGIN, HEIGHT - 124 - index * 28, 23, bold, WHITE));
	y = HEIGHT - band - 22;

	// Facts about the call, one card each.
	const facts = [
		{ label: input.labels.date, value: input.date, width: 0.46 },
		{ label: input.labels.duration, value: minutesBetween(input.call.startedAt, input.call.endedAt), width: 0.18 },
		{ label: input.labels.participants, value: input.call.participants.join(", "), width: 0.36 },
	].filter((fact) => fact.value);
	if (facts.length) {
		const gap = 10;
		const share = facts.reduce((sum, fact) => sum + fact.width, 0);
		const widths = facts.map((fact) => (BODY - gap * (facts.length - 1)) * (fact.width / share));
		const values = facts.map((fact, index) => wrap(regular, fact.value, 10, widths[index] - 24).slice(0, 4));
		const height = 36 + Math.max(...values.map((lines) => lines.length)) * 13;
		let x = MARGIN;
		facts.forEach((fact, index) => {
			card(page, x, y - height, widths[index], height, TINT);
			text(fact.label.toUpperCase(), x + 12, y - 18, 7.5, bold, MUTED);
			values[index].forEach((line, row) => text(line, x + 12, y - 34 - row * 13, 10));
			x += widths[index] + gap;
		});
		y -= height + 14;
	}

	const room = (needed: number) => {
		if (y - needed >= MARGIN + 18) return;
		page = pdf.addPage([WIDTH, HEIGHT]);
		page.drawRectangle({ x: 0, y: HEIGHT - 4, width: WIDTH, height: 4, color: ACCENT });
		y = HEIGHT - MARGIN;
	};
	const heading = (value: string) => {
		room(62);
		y -= 28;
		card(page, MARGIN, y - 3, 4, 15, ACCENT, 2);
		text(value, MARGIN + 13, y, 13.5, bold, NIGHT);
		y -= 10;
		page.drawLine({ start: { x: MARGIN, y }, end: { x: WIDTH - MARGIN, y }, thickness: 0.8, color: LINE });
		y -= 4;
	};
	const paragraph = (value: string, options: { indent?: number; marker?: "dot" | "box"; font?: PDFFont } = {}) => {
		const { indent = 0, marker, font = regular } = options;
		wrap(font, value, 10.5, BODY - indent).forEach((line, index) => {
			room(16);
			y -= 16;
			if (marker && index === 0) {
				if (marker === "dot") page.drawCircle({ x: MARGIN + indent - 10, y: y + 3.4, size: 2.2, color: ACCENT });
				else page.drawRectangle({ x: MARGIN + indent - 14, y: y - 0.5, width: 8.5, height: 8.5, borderColor: ACCENT, borderWidth: 1 });
			}
			text(line, MARGIN + indent, y, 10.5, font);
		});
		y -= 5;
	};

	// The summary is simple Markdown: headings (or a line in bold), lists and paragraphs.
	let inTasks = false;
	// With real headings present, a line in bold is a topic inside one of them.
	const hasHeadings = /^\s*#{1,6}\s/m.test(input.call.summary ?? "");
	for (const raw of (input.call.summary ?? "").split("\n")) {
		if (!raw.trim()) continue;
		const title = /^\s*(?:#{1,6}\s+(.*?)|\*\*([^*]+?)\*\*:?)\s*$/.exec(raw);
		const item = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/.exec(raw);
		const plain = (value: string) => value.replace(/\*\*|__|`/g, "").trim();
		if (title && hasHeadings && title[2] !== undefined) {
			room(48);
			y -= 8;
			paragraph(plain(title[2]).replace(/:$/, ""), { font: bold });
			y += 3;
		} else if (title) {
			const name = plain(title[1] ?? title[2]).replace(/:$/, "");
			inTasks = /tarea|task|acci[oó]n|action|pendiente|tasques/i.test(name);
			heading(name);
		} else if (item) paragraph(plain(item[2]), { indent: 20 + Math.min(item[1].length, 8) * 4, marker: inTasks ? "box" : "dot" });
		else paragraph(plain(raw));
	}

	if (input.withTranscript && input.call.chat?.length) {
		heading("Chat");
		for (const line of input.call.chat) {
			const time = line.at ? new Date(line.at).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "";
			paragraph([time, `${line.speaker}:`, line.text].filter(Boolean).join(" "));
		}
	}

	if (input.withTranscript && input.call.transcript?.length) {
		heading(input.labels.transcript);
		const colours = new Map<string, RGB>();
		let previous = "";
		for (const line of groupTranscript(input.call.transcript)) {
			if (!colours.has(line.speaker)) colours.set(line.speaker, SPEAKERS[colours.size % SPEAKERS.length]);
			const rows = wrap(regular, line.text, 9.8, BODY - 62);
			const changed = line.speaker !== previous;
			room(changed ? 38 : 18);
			if (changed || y > HEIGHT - MARGIN - 1) {
				y -= 19;
				text(line.speaker, MARGIN + 62, y, 9.5, bold, colours.get(line.speaker));
				previous = line.speaker;
			}
			rows.forEach((row, index) => {
				room(15);
				y -= 14;
				if (index === 0) text(line.at ? formatUserDate(new Date(line.at), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : formatOffset(line.ms), MARGIN, y, 8, regular, MUTED);
				text(row, MARGIN + 62, y, 9.8);
			});
			y -= 3;
		}
	}

	const pages = pdf.getPages();
	pages.forEach((sheet, index) => {
		sheet.drawLine({ start: { x: MARGIN, y: 42 }, end: { x: WIDTH - MARGIN, y: 42 }, thickness: 0.6, color: LINE });
		sheet.drawText(clean(regular, input.brand), { x: MARGIN, y: 28, size: 8, font: regular, color: MUTED });
		const number = `${index + 1} / ${pages.length}`;
		sheet.drawText(number, { x: WIDTH - MARGIN - regular.widthOfTextAtSize(number, 8), y: 28, size: 8, font: regular, color: MUTED });
	});
	return pdf.save();
}

export function downloadPdf(bytes: Uint8Array, name: string) {
	const url = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: "application/pdf" }));
	const link = document.createElement("a");
	link.href = url;
	link.download = `${name.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "reunion"}.pdf`;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
