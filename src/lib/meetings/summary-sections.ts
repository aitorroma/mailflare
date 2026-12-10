export type Task = { key: string; text: string; when: string | null };
export type SummaryView = { overview: string; sections: { title: string; body: string }[]; tasks: Task[] };

const TASK_TITLE = /tarea|task|acci[oó]n|action|pendiente|tasques/i;
const OVERVIEW_TITLE = /resumen|summary|resum/i;
/** Words that make the last part of "what — who — when" a date rather than more description. */
const WHEN = /\d{1,2}([\/-]\d{1,2}|\s+de\s+\p{L}+)|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|hoy|ma[ñn]ana|semana|mes\b|monday|tuesday|wednesday|thursday|friday|today|tomorrow|week/iu;

const plain = (value: string) => value.replace(/\*\*|__|`/g, "").trim();

function task(line: string): Task {
	const text = plain(line);
	const parts = text.split(/\s+[—–]\s+|\s+-\s+/);
	const last = parts[parts.length - 1];
	const dated = parts.length > 1 && last.length <= 40 && WHEN.test(last);
	return { key: text.slice(0, 500), text: dated ? parts.slice(0, -1).join(" — ") : text, when: dated ? last.replace(/\.$/, "") : null };
}

/** Splits the Markdown minutes into the opening summary, the tasks and the other sections. */
export function readSummary(summary: string): SummaryView {
	// With real headings present, a line in bold is a topic inside one of them.
	const heading = /^\s*#{1,6}\s/m.test(summary) ? /^\s*#{1,6}\s+(.*?)\s*$/ : /^\s*\*\*([^*]+?)\*\*:?\s*$/;
	const parts: { title: string; lines: string[] }[] = [{ title: "", lines: [] }];
	for (const line of summary.split("\n")) {
		const found = heading.exec(line);
		if (found) parts.push({ title: plain(found[1]).replace(/:$/, ""), lines: [] });
		else parts[parts.length - 1].lines.push(line);
	}
	const view: SummaryView = { overview: "", sections: [], tasks: [] };
	for (const part of parts) {
		const body = part.lines.join("\n").trim();
		if (!body) continue;
		if (TASK_TITLE.test(part.title)) {
			for (const line of part.lines) {
				const item = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s*)?(.*)$/.exec(line);
				if (item?.[1].trim()) view.tasks.push(task(item[1]));
			}
		} else if (!view.overview && (!part.title || OVERVIEW_TITLE.test(part.title))) view.overview = body;
		else view.sections.push({ title: part.title, body });
	}
	return view;
}
