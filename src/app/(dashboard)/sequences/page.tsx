"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { crmFetch } from "@/components/crm/api";
import { useLanguage } from "@/components/language-provider";
import { confirmDestructive } from "@/design-system";
import type { SegmentRules, Step } from "@/lib/sales/sequences";

type Segment = { id: string; name: string; rules: SegmentRules };
type Sequence = { id: string; name: string; mailboxId: string; status: "draft" | "active" | "paused"; dailyLimit: number; steps: Step[]; counts: Record<string, number> };
type Data = { segments: Segment[]; sequences: Sequence[]; mailboxes: { id: string; address: string }[] };
type Editing = { id?: string; name: string; mailboxId: string; dailyLimit: number; steps: Step[] };

const input = "mt-1 block w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900";
const label = "block text-xs font-medium text-neutral-500";
const small = "rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50";
const primary = "rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50";
const COUNTS = ["active", "done", "replied", "unsubscribed", "failed"] as const;

/** Segments of contacts and the mail sequences sent to them. */
export default function SequencesPage() {
	const { t } = useLanguage();
	const [data, setData] = useState<Data | null>(null);
	const [rules, setRules] = useState<SegmentRules>({ writtenOnly: true });
	const [segmentName, setSegmentName] = useState("");
	const [preview, setPreview] = useState<{ total: number; sample: { email: string; name: string }[] } | null>(null);
	const [editing, setEditing] = useState<Editing | null>(null);
	const [chosen, setChosen] = useState<Record<string, string>>({});
	const [message, setMessage] = useState("");

	const load = useCallback(() => crmFetch<Data>("/api/crm/sequences").then(setData).catch(() => setMessage(t("crm.failed"))), [t]);
	useEffect(() => { void load(); }, [load]);

	async function post<T>(body: Record<string, unknown>): Promise<T | null> {
		setMessage("");
		try {
			const result = await crmFetch<T>("/api/crm/sequences", body);
			await load();
			return result;
		} catch (error) {
			setMessage((error instanceof Error && error.message) || t("crm.failed"));
			return null;
		}
	}

	const set = (change: Partial<SegmentRules>) => { setRules({ ...rules, ...change }); setPreview(null); };
	const step = (index: number, change: Partial<Step>) => editing && setEditing({ ...editing, steps: editing.steps.map((item, i) => (i === index ? { ...item, ...change } : item)) });

	async function activate(sequence: Sequence) {
		const total = sequence.counts.active ?? 0;
		if (!await confirmDestructive(t("seq.confirm", { total, limit: sequence.dailyLimit }))) return;
		await post({ action: "status", id: sequence.id, status: "active" });
	}

	return (
		<div className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
			<header className="flex flex-wrap items-center gap-3">
				<div className="w-full min-w-0 sm:w-auto sm:flex-1">
					<h1 className="text-2xl font-semibold text-neutral-900">{t("seq.title")}</h1>
					<p className="text-sm text-neutral-500">{t("seq.subtitle")}</p>
				</div>
				<Link href="/today" className={small}>{t("today.title")}</Link>
				<Link href="/crm" className={small}>CRM</Link>
			</header>
			<p className="rounded-xl bg-amber-50 px-4 py-2 text-xs text-amber-800">{t("seq.legal")}</p>
			{message && <p role="status" className="rounded-xl bg-blue-50 px-4 py-2 text-sm text-blue-800">{message}</p>}

			<section className="space-y-3 rounded-2xl bg-white p-4">
				<h2 className="text-sm font-semibold text-neutral-900">{t("seq.segments")}</h2>
				{data?.segments.map((segment) => (
					<div key={segment.id} className="flex items-center gap-2 text-sm">
						<span className="min-w-0 flex-1 truncate">{segment.name}</span>
						<button type="button" onClick={() => { setRules(segment.rules); setSegmentName(segment.name); void post<typeof preview>({ action: "preview", rules: segment.rules }).then(setPreview); }} className={small}>{t("seq.see")}</button>
						<button type="button" onClick={() => void confirmDestructive(t("seq.deleteSegment", { name: segment.name })).then((ok) => ok && post({ action: "deleteSegment", id: segment.id }))} className={`${small} text-red-600`}>✕</button>
					</div>
				))}
				<div className="grid gap-3 border-t border-neutral-100 pt-3 sm:grid-cols-3">
					<label className={label}>{t("seq.search")}<input value={rules.search ?? ""} onChange={(event) => set({ search: event.target.value || undefined })} className={input} /></label>
					<label className={label}>{t("seq.domains")}<input value={rules.domains ?? ""} onChange={(event) => set({ domains: event.target.value || undefined })} placeholder="empresa.com" className={input} /></label>
					<label className={label}>{t("seq.exclude")}<input value={rules.excludeDomains ?? ""} onChange={(event) => set({ excludeDomains: event.target.value || undefined })} className={input} /></label>
					<label className={label}>{t("seq.inactive")}<input type="number" min={1} value={rules.inactiveDays ?? ""} onChange={(event) => set({ inactiveDays: Number(event.target.value) || undefined })} className={input} /></label>
					<label className={label}>{t("seq.activeDays")}<input type="number" min={1} value={rules.activeDays ?? ""} onChange={(event) => set({ activeDays: Number(event.target.value) || undefined })} className={input} /></label>
					<label className={label}>{t("seq.opportunity")}
						<select value={rules.opportunity ?? "any"} onChange={(event) => set({ opportunity: event.target.value as SegmentRules["opportunity"] })} className={input}>
							{(["any", "none", "with"] as const).map((value) => <option key={value} value={value}>{t(`seq.opportunity.${value}`)}</option>)}
						</select>
					</label>
				</div>
				<label className="flex items-center gap-2 text-sm text-neutral-700"><input type="checkbox" checked={!!rules.writtenOnly} onChange={(event) => set({ writtenOnly: event.target.checked })} />{t("seq.writtenOnly")}</label>
				<div className="flex flex-wrap items-center gap-2">
					<button type="button" onClick={() => void post<typeof preview>({ action: "preview", rules }).then(setPreview)} className={small}>{t("seq.preview")}</button>
					<input value={segmentName} onChange={(event) => setSegmentName(event.target.value)} placeholder={t("seq.segmentName")} aria-label={t("seq.segmentName")} className="rounded-lg border border-neutral-200 px-3 py-1.5 text-sm" />
					<button type="button" disabled={!segmentName.trim()} onClick={() => void post({ action: "saveSegment", name: segmentName, rules }).then((done) => done && setSegmentName(""))} className={primary}>{t("seq.saveSegment")}</button>
				</div>
				{preview && <p className="text-xs text-neutral-600"><strong>{preview.total}</strong> {t("seq.people")}{preview.sample.length ? `: ${preview.sample.map((person) => person.name || person.email).join(", ")}${preview.total > preview.sample.length ? "…" : ""}` : ""}</p>}
			</section>

			<section className="space-y-3 rounded-2xl bg-white p-4">
				<div className="flex items-center gap-2">
					<h2 className="flex-1 text-sm font-semibold text-neutral-900">{t("seq.sequences")}</h2>
					{!editing && data?.mailboxes.length ? <button type="button" onClick={() => setEditing({ name: "", mailboxId: data.mailboxes[0].id, dailyLimit: 20, steps: [{ waitDays: 0, subject: "", body: "Hola {{nombre}},\n\n" }] })} className={primary}>{t("seq.new")}</button> : null}
				</div>
				{editing && data && (
					<form onSubmit={(event) => { event.preventDefault(); void post({ action: "saveSequence", ...editing }).then((done) => done && setEditing(null)); }} className="space-y-3 rounded-2xl border border-neutral-200 p-3">
						<div className="grid gap-3 sm:grid-cols-3">
							<label className={label}>{t("seq.name")}<input required value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} className={input} /></label>
							<label className={label}>{t("seq.from")}<select value={editing.mailboxId} onChange={(event) => setEditing({ ...editing, mailboxId: event.target.value })} className={input}>{data.mailboxes.map((box) => <option key={box.id} value={box.id}>{box.address}</option>)}</select></label>
							<label className={label}>{t("seq.limit")}<input type="number" min={1} max={100} value={editing.dailyLimit} onChange={(event) => setEditing({ ...editing, dailyLimit: Number(event.target.value) || 1 })} className={input} /></label>
						</div>
						<p className="text-xs text-neutral-500">{t("seq.variables")}</p>
						{editing.steps.map((item, index) => (
							<div key={index} className="space-y-2 rounded-xl bg-neutral-50 p-3">
								<div className="flex items-center gap-2 text-xs font-semibold text-neutral-700">
									<span className="flex-1">{t("seq.step")} {index + 1}</span>
									{index > 0 && <label className="font-normal">{t("seq.wait")} <input type="number" min={1} max={60} value={item.waitDays} onChange={(event) => step(index, { waitDays: Number(event.target.value) || 1 })} className="w-16 rounded border border-neutral-200 px-1" /> {t("seq.daysAfter")}</label>}
									{index > 0 && <button type="button" onClick={() => setEditing({ ...editing, steps: editing.steps.filter((_, i) => i !== index) })} className="text-red-600">✕</button>}
								</div>
								<input required={index === 0} value={item.subject} maxLength={200} onChange={(event) => step(index, { subject: event.target.value })} placeholder={index ? t("seq.sameThread") : t("seq.subject")} aria-label={t("seq.subject")} className={input} />
								<textarea required rows={5} maxLength={2000} value={item.body} onChange={(event) => step(index, { body: event.target.value })} aria-label={t("seq.step")} className={input} />
							</div>
						))}
						<div className="flex flex-wrap gap-2">
							{editing.steps.length < 6 && <button type="button" onClick={() => setEditing({ ...editing, steps: [...editing.steps, { waitDays: 4, subject: "", body: "" }] })} className={small}>+ {t("seq.step")}</button>}
							<button type="submit" className={primary}>{t("contacts.enrich.save")}</button>
							<button type="button" onClick={() => setEditing(null)} className={small}>{t("contacts.enrich.cancel")}</button>
						</div>
					</form>
				)}
				{data?.sequences.map((sequence) => (
					<article key={sequence.id} className="space-y-2 rounded-2xl border border-neutral-200 p-3">
						<div className="flex flex-wrap items-center gap-2">
							<p className="min-w-0 flex-1 truncate text-sm font-semibold text-neutral-900">{sequence.name}</p>
							<span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${sequence.status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-neutral-100 text-neutral-600"}`}>{t(`seq.status.${sequence.status}`)}</span>
						</div>
						<p className="text-xs text-neutral-500">{sequence.steps.length} {t("seq.emails")} · {COUNTS.map((name) => `${t(`seq.count.${name}`)}: ${sequence.counts[name] ?? 0}`).join(" · ")}</p>
						<div className="flex flex-wrap items-center gap-2">
							<select value={chosen[sequence.id] ?? ""} onChange={(event) => setChosen({ ...chosen, [sequence.id]: event.target.value })} aria-label={t("seq.segments")} className="rounded-lg border border-neutral-200 px-2 py-1.5 text-xs">
								<option value="">{t("seq.chooseSegment")}</option>
								{data.segments.map((segment) => <option key={segment.id} value={segment.id}>{segment.name}</option>)}
							</select>
							<button type="button" disabled={!chosen[sequence.id]} onClick={() => void post<{ added: number }>({ action: "enroll", id: sequence.id, segmentId: chosen[sequence.id] }).then((result) => result && setMessage(t("seq.added", { total: result.added })))} className={small}>{t("seq.enroll")}</button>
							{sequence.status === "active"
								? <button type="button" onClick={() => void post({ action: "status", id: sequence.id, status: "paused" })} className={small}>{t("seq.pause")}</button>
								: <button type="button" disabled={!sequence.counts.active} onClick={() => void activate(sequence)} className={primary}>{t("seq.activate")}</button>}
							<button type="button" onClick={() => setEditing({ id: sequence.id, name: sequence.name, mailboxId: sequence.mailboxId, dailyLimit: sequence.dailyLimit, steps: sequence.steps })} className={small}>{t("contacts.edit")}</button>
							<button type="button" onClick={() => void confirmDestructive(t("seq.deleteSequence", { name: sequence.name })).then((ok) => ok && post({ action: "deleteSequence", id: sequence.id }))} className={`${small} text-red-600`}>{t("contacts.delete")}</button>
						</div>
					</article>
				))}
			</section>
		</div>
	);
}
