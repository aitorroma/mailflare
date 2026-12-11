"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Board } from "@/components/crm/board";
import { Companies } from "@/components/crm/companies";
import { OpportunityPanel } from "@/components/crm/opportunity-panel";
import { PipelineEditor } from "@/components/crm/pipeline-editor";
import { crmFetch, isStale, money, shortDate, STALE_DAYS } from "@/components/crm/api";
import { Plus, Settings } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { contactLabel } from "@/lib/contacts/name-format";
import { dealValue, type Board as BoardData, type OpportunityCard } from "@/lib/crm/types";

type View = "pipeline" | "list" | "companies";
type Indicator = "open" | "weighted" | "proposal" | "negotiation" | "won" | "conversion" | "tasks" | "stale";
type Key = Parameters<ReturnType<typeof useLanguage>["t"]>[0];
const control = "h-10 rounded-xl border border-neutral-200 bg-white px-3 text-sm";

export default function CrmPage() {
	const { t } = useLanguage();
	const [board, setBoard] = useState<BoardData | null>(null);
	const [pipeline, setPipeline] = useState("");
	const [view, setView] = useState<View>("pipeline");
	const [indicator, setIndicator] = useState<Indicator | "">("");
	const [search, setSearch] = useState("");
	const [tag, setTag] = useState("");
	const [closed, setClosed] = useState(true);
	const [selected, setSelected] = useState<string | null>(null);
	const [adding, setAdding] = useState<string | null>(null);
	const [draft, setDraft] = useState({ title: "", company: "" });
	const [editing, setEditing] = useState(false);
	const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: "last", dir: -1 });
	const [failed, setFailed] = useState(false);
	const titleInput = useRef<HTMLInputElement>(null);

	const load = useCallback(async () => {
		try {
			setBoard(await crmFetch<BoardData>(`/api/crm/board${pipeline ? `?pipeline=${encodeURIComponent(pipeline)}` : ""}`));
			setFailed(false);
		} catch {
			setFailed(true);
		}
	}, [pipeline]);
	useEffect(() => { void load(); }, [load]);

	// The chosen view and filters are remembered in this browser.
	useEffect(() => {
		try {
			const saved = JSON.parse(localStorage.getItem("crm-view") ?? "{}") as { view?: View; closed?: boolean; pipeline?: string };
			if (saved.view) setView(saved.view);
			if (saved.closed !== undefined) setClosed(saved.closed);
			if (saved.pipeline) setPipeline(saved.pipeline);
		} catch { /* A broken preference is ignored. */ }
		const wanted = new URLSearchParams(window.location.search).get("o");
		if (wanted) setSelected(wanted);
	}, []);
	const remember = (change: Record<string, unknown>) => localStorage.setItem("crm-view", JSON.stringify({ view, closed, pipeline, ...change }));

	// N: new opportunity. Escape: close the panel.
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const typing = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
			if (event.key === "Escape") { setSelected(null); setAdding(null); }
			else if (!typing && event.key.toLowerCase() === "n" && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); setAdding(""); }
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);
	useEffect(() => { if (adding !== null) titleInput.current?.focus(); }, [adding]);

	const stages = board?.stages ?? [];
	const all = board?.opportunities ?? [];
	const stageOf = (item: OpportunityCard) => stages.find((stage) => stage.id === item.stageId);
	const open = all.filter((item) => stageOf(item)?.kind === "open");
	const won = all.filter((item) => stageOf(item)?.kind === "won");
	const lost = all.filter((item) => stageOf(item)?.kind === "lost");
	const matches: Record<Indicator, (item: OpportunityCard) => boolean> = {
		open: (item) => stageOf(item)?.kind === "open",
		weighted: (item) => stageOf(item)?.kind === "open" && dealValue(item) > 0,
		proposal: (item) => stageOf(item)?.role === "proposal",
		negotiation: (item) => stageOf(item)?.role === "negotiation",
		won: (item) => stageOf(item)?.kind === "won",
		conversion: (item) => stageOf(item)?.kind !== "open",
		tasks: (item) => item.openTasks > 0,
		stale: (item) => stageOf(item)?.kind === "open" && isStale(item.lastActivityAt),
	};
	const total = (items: OpportunityCard[]) => money(items.reduce((sum, item) => sum + dealValue(item), 0));
	const proposal = all.filter(matches.proposal);
	const negotiation = all.filter(matches.negotiation);
	const clients = new Set(won.map((item) => item.companyId ?? item.contact?.id ?? item.id)).size;
	const indicators: { key: Indicator; value: string; extra?: string }[] = [
		{ key: "open", value: String(open.length), extra: total(open) },
		{ key: "weighted", value: money(open.reduce((sum, item) => sum + (dealValue(item) * (stageOf(item)?.probability ?? 0)) / 100, 0)) },
		{ key: "proposal", value: String(proposal.length), extra: total(proposal) },
		{ key: "negotiation", value: String(negotiation.length), extra: total(negotiation) },
		{ key: "won", value: String(clients), extra: total(won) },
		{ key: "conversion", value: won.length + lost.length ? `${Math.round((won.length / (won.length + lost.length)) * 100)}%` : "—" },
		{ key: "tasks", value: String(all.reduce((sum, item) => sum + item.openTasks, 0)) },
		{ key: "stale", value: String(all.filter(matches.stale).length), extra: t("crm.days", { count: STALE_DAYS }) },
	];

	const wanted = search.trim().toLowerCase();
	const shown = all.filter((item) =>
		(!wanted || `${item.title} ${item.companyName ?? ""} ${item.contact ? `${contactLabel(item.contact)} ${item.contact.email}` : ""}`.toLowerCase().includes(wanted))
		&& (!tag || item.tags.includes(tag))
		&& (!indicator || matches[indicator](item)));
	const visibleStages = stages.filter((stage) => closed || stage.kind === "open");
	const tags = [...new Set(all.flatMap((item) => item.tags))].sort();

	async function move(id: string, stageId: string) {
		// Shown at once; the reload puts it back if the server refuses.
		setBoard((current) => current && { ...current, opportunities: current.opportunities.map((item) => (item.id === id ? { ...item, stageId } : item)) });
		await crmFetch(`/api/crm/opportunities/${encodeURIComponent(id)}`, { stageId }, "PATCH").catch(() => setFailed(true));
		await load();
	}

	async function create(event: React.FormEvent) {
		event.preventDefault();
		if (!draft.title.trim()) return;
		try {
			const { id } = await crmFetch<{ id: string }>("/api/crm/opportunities", { title: draft.title.trim(), companyName: draft.company, pipelineId: board?.pipelineId, stageId: adding || null });
			setDraft({ title: "", company: "" });
			setAdding(null);
			await load();
			setSelected(id);
		} catch {
			setFailed(true);
		}
	}

	const columns: [string, Key, (item: OpportunityCard) => string | number, (item: OpportunityCard) => React.ReactNode][] = [
		["title", "crm.dealName", (item) => item.title.toLowerCase(), (item) => <span className="font-semibold text-neutral-900">{item.title}</span>],
		["company", "crm.company", (item) => (item.companyName ?? "").toLowerCase(), (item) => item.companyName ?? "—"],
		["contact", "crm.contact", (item) => (item.contact ? contactLabel(item.contact) : "").toLowerCase(), (item) => (item.contact ? contactLabel(item.contact) : "—")],
		["stage", "crm.stage", (item) => stageOf(item)?.position ?? 0, (item) => stageOf(item)?.name],
		["value", "crm.amount", dealValue, (item) => (dealValue(item) ? money(dealValue(item), item.currency) : "—")],
		["close", "crm.closeDate", (item) => item.closeDate ?? "9999", (item) => (item.closeDate ? shortDate(item.closeDate) : "—")],
		["next", "crm.nextStep", (item) => item.nextDate ?? "9999", (item) => [item.nextDate && shortDate(item.nextDate), item.nextStep].filter(Boolean).join(" · ") || "—"],
		["last", "crm.lastActivity", (item) => item.lastActivityAt, (item) => shortDate(item.lastActivityAt)],
	];
	const order = columns.find(([key]) => key === sort.key)?.[2] ?? columns[0][2];
	const rows = [...shown].sort((a, b) => (order(a) < order(b) ? -sort.dir : order(a) > order(b) ? sort.dir : 0));

	return (
		<div className="flex gap-3 p-2 lg:h-[calc(100dvh-5rem)] lg:p-3">
			<div className="flex min-w-0 flex-1 flex-col gap-3">
				<div className="flex items-center justify-between gap-3 px-1 sm:items-end">
					<div>
						<h1 className="text-2xl font-semibold text-neutral-900">CRM</h1>
						<p className="hidden text-sm text-neutral-500 sm:block">{t("crm.subtitle")}</p>
					</div>
					<button type="button" onClick={() => setAdding("")} className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-500" title="N"><Plus size={16} />{t("crm.newDeal")}</button>
				</div>

				<div className="flex shrink-0 snap-x gap-2 overflow-x-auto [scrollbar-width:none] sm:grid sm:grid-cols-4 sm:overflow-visible 2xl:grid-cols-8">
					{indicators.map((item) => (
						<button key={item.key} type="button" aria-pressed={indicator === item.key} onClick={() => setIndicator(indicator === item.key ? "" : item.key)} className={`w-36 shrink-0 snap-start rounded-xl border bg-white px-3 py-2 text-left sm:w-auto ${indicator === item.key ? "border-blue-500 bg-blue-50" : "border-neutral-200 hover:bg-neutral-50"}`}>
							<span className="block truncate text-xs text-neutral-500">{t(`crm.indicator.${item.key}`)}</span>
							<span className="block truncate text-lg font-semibold text-neutral-900">{item.value}</span>
							<span className="block truncate text-[11px] text-neutral-400">{item.extra ?? " "}</span>
						</button>
					))}
				</div>

				<div className="flex shrink-0 items-center overflow-x-auto whitespace-nowrap border-b border-neutral-200 [scrollbar-width:none] sm:gap-2">
					{(["pipeline", "list", "companies"] as const).map((name) => (
						<button key={name} type="button" onClick={() => { setView(name); remember({ view: name }); }} aria-pressed={view === name} className={`-mb-px border-b-2 px-2.5 py-2 text-sm font-medium sm:px-3 ${view === name ? "border-blue-600 text-blue-600" : "border-transparent text-neutral-600"}`}>{t(`crm.view.${name}`)}</button>
					))}
					<Link href="/contacts" className="px-2.5 py-2 text-sm font-medium text-neutral-600 hover:text-neutral-900 sm:px-3">{t("crm.contacts")}</Link>
					<Link href="/tasks" className="px-2.5 py-2 text-sm font-medium text-neutral-600 hover:text-neutral-900 sm:px-3">{t("tasks.title")}</Link>
				</div>

				<div className="flex flex-wrap items-center gap-2">
					<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("crm.search")} aria-label={t("crm.search")} className={`${control} w-full sm:w-64`} />
					{view !== "companies" && (
						<>
							{board && <select className={control} value={board.pipelineId} aria-label="Pipeline" onChange={(event) => { setPipeline(event.target.value); setSelected(null); remember({ pipeline: event.target.value }); }}>{board.pipelines.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}
							{tags.length > 0 && <select className={control} value={tag} aria-label={t("crm.tags")} onChange={(event) => setTag(event.target.value)}><option value="">{t("crm.allTags")}</option>{tags.map((item) => <option key={item}>{item}</option>)}</select>}
							<label className="flex items-center gap-2 text-sm text-neutral-600"><input type="checkbox" className="accent-blue-600" checked={closed} onChange={(event) => { setClosed(event.target.checked); remember({ closed: event.target.checked }); }} />{t("crm.showClosed")}</label>
							<button type="button" className={`${control} ml-auto inline-flex items-center gap-2`} aria-expanded={editing} aria-label={t("crm.editStages")} onClick={() => setEditing(!editing)}><Settings size={15} /><span className="hidden sm:inline">{t("crm.editStages")}</span></button>
						</>
					)}
				</div>

				{failed && <p role="alert" className="text-sm text-red-600">{t("crm.failed")}</p>}
				{!board && !failed && <p className="text-sm text-neutral-500">{t("crm.loading")}</p>}
				{editing && board && view !== "companies" && (
					<PipelineEditor key={board.pipelineId} pipeline={board.pipelines.find((item) => item.id === board.pipelineId)!} stages={stages} onClose={() => setEditing(false)}
						onSaved={(id) => { setEditing(false); if (id === board.pipelineId) void load(); else { setPipeline(id); remember({ pipeline: id }); } }} />
				)}
				{adding !== null && (
					<form onSubmit={create} className="flex flex-wrap gap-2 rounded-2xl border border-blue-200 bg-blue-50/60 p-3">
						<input ref={titleInput} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder={t("crm.dealName")} aria-label={t("crm.dealName")} maxLength={200} className={`${control} min-w-48 flex-1`} />
						<input value={draft.company} onChange={(event) => setDraft({ ...draft, company: event.target.value })} placeholder={t("crm.company")} aria-label={t("crm.company")} maxLength={200} list="crm-companies" className={`${control} w-48`} />
						<datalist id="crm-companies">{board?.companies.map((company) => <option key={company.id} value={company.name} />)}</datalist>
						<button type="submit" disabled={!draft.title.trim()} className="h-10 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-40">{t("crm.create")}</button>
						<button type="button" onClick={() => setAdding(null)} className={control}>{t("crm.close")}</button>
					</form>
				)}

				{board && view === "pipeline" && <Board stages={visibleStages} items={shown} selected={selected} onOpen={setSelected} onMove={(id, stage) => void move(id, stage)} onAdd={setAdding} />}
				{board && view === "list" && (
					<div className="min-h-0 flex-1 overflow-auto rounded-2xl bg-white">
						<table className="w-full text-left text-sm">
							<thead className="sticky top-0 bg-white text-xs uppercase text-neutral-500">
								<tr>{columns.map(([key, label]) => <th key={key} aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className="whitespace-nowrap px-3 py-2"><button type="button" onClick={() => setSort({ key, dir: sort.key === key && sort.dir === 1 ? -1 : 1 })}>{t(label)}{sort.key === key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}</button></th>)}</tr>
							</thead>
							<tbody>
								{rows.filter((item) => closed || stageOf(item)?.kind === "open").map((item) => (
									<tr key={item.id} onClick={() => setSelected(item.id)} tabIndex={0} onKeyDown={(event) => event.key === "Enter" && setSelected(item.id)} className={`cursor-pointer border-t border-neutral-100 ${selected === item.id ? "bg-blue-50" : "hover:bg-neutral-50"}`}>
										{columns.map(([key, , , cell]) => <td key={key} className="max-w-56 truncate px-3 py-2 text-neutral-700">{cell(item)}</td>)}
									</tr>
								))}
							</tbody>
						</table>
						{!rows.length && <p className="p-4 text-sm text-neutral-500">{t("crm.noDeals")}</p>}
					</div>
				)}
				{board && view === "companies" && <Companies companies={board.companies} items={all} stages={stages} search={wanted} onOpen={setSelected} onChanged={() => void load()} />}
			</div>
			{selected && <OpportunityPanel id={selected} stages={stages} onClose={() => setSelected(null)} onChanged={() => void load()} />}
		</div>
	);
}
