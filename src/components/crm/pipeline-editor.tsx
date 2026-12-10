"use client";

import { useState } from "react";
import { useLanguage } from "@/components/language-provider";
import type { Pipeline, Stage } from "@/lib/crm/types";
import { crmFetch } from "./api";

type Row = { id?: string; name: string; color: string; probability: number; kind: Stage["kind"] };

/** Names, colours, order and probability of a pipeline's stages. */
export function PipelineEditor({ pipeline, stages, onClose, onSaved }: { pipeline: Pipeline; stages: Stage[]; onClose: () => void; onSaved: (id: string) => void }) {
	const { t } = useLanguage();
	const [name, setName] = useState(pipeline.name);
	const [rows, setRows] = useState<Row[]>(stages.map(({ id, name, color, probability, kind }) => ({ id, name, color, probability, kind })));
	const [other, setOther] = useState("");
	const [error, setError] = useState("");
	const set = (index: number, change: Partial<Row>) => setRows(rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
	const move = (index: number, by: number) => {
		const next = [...rows];
		const [row] = next.splice(index, 1);
		next.splice(index + by, 0, row);
		setRows(next);
	};
	async function submit(body: unknown) {
		try {
			const { id } = await crmFetch<{ id: string }>("/api/crm/pipelines", body);
			onSaved(id);
		} catch (cause) {
			setError((cause instanceof Error && cause.message) || t("crm.failed"));
		}
	}
	const button = "rounded-lg border border-neutral-200 px-2 py-1 text-xs hover:bg-neutral-50 disabled:opacity-30";
	return (
		<section className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4">
			<div className="flex items-center gap-2">
				<input value={name} onChange={(event) => setName(event.target.value)} aria-label={t("crm.pipelineName")} maxLength={120} className="w-64 rounded-xl border border-neutral-200 px-3 py-1.5 text-sm font-semibold" />
				<button type="button" className={`${button} ml-auto`} onClick={onClose}>{t("crm.close")}</button>
			</div>
			<ul className="max-h-72 space-y-2 overflow-y-auto">
				{rows.map((row, index) => (
					<li key={row.id ?? index} className="flex flex-wrap items-center gap-2">
						<input type="color" value={row.color} onChange={(event) => set(index, { color: event.target.value })} aria-label={t("crm.color")} className="h-8 w-8" />
						<input value={row.name} onChange={(event) => set(index, { name: event.target.value })} aria-label={t("crm.stage")} maxLength={120} className="min-w-32 flex-1 rounded-lg border border-neutral-200 px-2 py-1 text-sm" />
						<input type="number" min={0} max={100} value={row.probability} onChange={(event) => set(index, { probability: Math.min(100, Math.max(0, Math.round(Number(event.target.value) || 0))) })} aria-label={t("crm.probability")} className="w-20 rounded-lg border border-neutral-200 px-2 py-1 text-sm" />
						<select value={row.kind} onChange={(event) => set(index, { kind: event.target.value as Stage["kind"] })} aria-label={t("crm.kind")} className="rounded-lg border border-neutral-200 px-2 py-1 text-sm">
							{(["open", "won", "lost"] as const).map((kind) => <option key={kind} value={kind}>{t(`crm.kind.${kind}`)}</option>)}
						</select>
						<button type="button" className={button} disabled={index === 0} onClick={() => move(index, -1)} aria-label={t("crm.up")}>↑</button>
						<button type="button" className={button} disabled={index === rows.length - 1} onClick={() => move(index, 1)} aria-label={t("crm.down")}>↓</button>
						<button type="button" className={button} disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, i) => i !== index))} aria-label={t("crm.removeStage")}>✕</button>
					</li>
				))}
			</ul>
			<div className="flex flex-wrap gap-2">
				<button type="button" className={button} onClick={() => setRows([...rows, { name: "", color: "#64748b", probability: 50, kind: "open" }])}>{t("crm.addStage")}</button>
				<button type="button" className="rounded-lg bg-blue-600 px-4 py-1 text-xs font-semibold text-white" onClick={() => void submit({ id: pipeline.id, name, stages: rows })}>{t("crm.save")}</button>
				<form className="ml-auto flex gap-2" onSubmit={(event) => { event.preventDefault(); if (other.trim()) void submit({ name: other.trim() }); }}>
					<input value={other} onChange={(event) => setOther(event.target.value)} placeholder={t("crm.newPipeline")} aria-label={t("crm.newPipeline")} maxLength={120} className="rounded-lg border border-neutral-200 px-2 py-1 text-sm" />
					<button type="submit" className={button} disabled={!other.trim()}>{t("crm.create")}</button>
				</form>
			</div>
			{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
		</section>
	);
}
