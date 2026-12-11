"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useCompose } from "@/components/compose/compose-context";
import { crmFetch, shortDate } from "@/components/crm/api";
import { useLanguage } from "@/components/language-provider";

type Suggestion = { id: string; kind: "reply" | "followup" | "company" | "stalled"; title: string; detail: string; ref: string; draftId: string | null; happenedAt: string };
type Settings = { mailboxId: string; enabled: boolean; drafts: boolean; waitDays: number; ignoredDomains: string; mailboxes: { id: string; address: string }[] };
type Data = { suggestions: Suggestion[]; tasks: { id: string; title: string; dueDate: string; opportunityId: string | null; opportunityTitle: string | null }[]; settings: Settings | null };

const SECTIONS = ["reply", "followup", "stalled", "company"] as const;
const small = "rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50";
const primary = "rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50";

/** What to do today to sell: answers owed, follow-ups, tasks, stalled deals and companies to add. */
export default function TodayPage() {
	const { t } = useLanguage();
	const { openDraftComposer } = useCompose();
	const [data, setData] = useState<Data | null>(null);
	const [form, setForm] = useState<Settings | null>(null);
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [busy, setBusy] = useState("");
	const [message, setMessage] = useState("");

	const load = useCallback(async () => {
		const loaded = await crmFetch<Data>(`/api/crm/today?day=${new Date().toLocaleDateString("sv-SE")}`);
		setData(loaded);
		setForm(loaded.settings);
	}, []);
	useEffect(() => { void load().catch(() => setMessage(t("crm.failed"))); }, [load, t]);

	async function act(key: string, body: Record<string, unknown>, after?: (result: { draftId?: string; skipped?: boolean }) => void) {
		setBusy(key);
		setMessage("");
		try {
			const result = await crmFetch<{ draftId?: string; skipped?: boolean }>("/api/crm/today", body);
			after?.(result);
			await load();
		} catch (error) {
			setMessage((error instanceof Error && error.message) || t("crm.failed"));
		} finally {
			setBusy("");
		}
	}

	const draft = (item: Suggestion) => {
		if (item.draftId) return openDraftComposer(item.draftId);
		void act(item.id, { action: "draft", id: item.id }, (result) => {
			if (result.draftId) openDraftComposer(result.draftId);
			else if (result.skipped) setMessage(t("today.nothingToSay"));
		});
	};

	return (
		<div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
			<header className="flex flex-wrap items-center gap-3">
				<div className="w-full min-w-0 sm:w-auto sm:flex-1">
					<h1 className="text-2xl font-semibold text-neutral-900">{t("today.title")}</h1>
					<p className="text-sm text-neutral-500">{t("today.subtitle")}</p>
				</div>
				<Link href="/crm" className={small}>CRM</Link>
				<button type="button" onClick={() => setSettingsOpen((open) => !open)} aria-expanded={settingsOpen} className={small}>{t("today.settings")}</button>
				<button type="button" disabled={!!busy} onClick={() => void act("run", { action: "run" })} className={primary}>{busy === "run" ? t("today.running") : t("today.run")}</button>
			</header>
			{message && <p role="status" className="rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800">{message}</p>}
			{settingsOpen && form && (
				<form onSubmit={(event) => { event.preventDefault(); void act("settings", { action: "settings", ...form, mailboxes: undefined }); setSettingsOpen(false); }} className="space-y-3 rounded-2xl bg-white p-4 text-sm text-neutral-700">
					<label className="flex items-center gap-2"><input type="checkbox" checked={form.enabled} onChange={(event) => setForm({ ...form, enabled: event.target.checked })} />{t("today.daily")}</label>
					<label className="flex items-center gap-2"><input type="checkbox" checked={form.drafts} onChange={(event) => setForm({ ...form, drafts: event.target.checked })} />{t("today.drafts")}</label>
					<label className="block">{t("today.mailbox")}
						<select value={form.mailboxId} onChange={(event) => setForm({ ...form, mailboxId: event.target.value })} className="mt-1 block w-full rounded-lg border border-neutral-200 px-3 py-2">
							{form.mailboxes.map((box) => <option key={box.id} value={box.id}>{box.address}</option>)}
						</select>
					</label>
					<label className="block">{t("today.waitDays")}<input type="number" min={1} max={30} value={form.waitDays} onChange={(event) => setForm({ ...form, waitDays: Number(event.target.value) || 1 })} className="mt-1 block w-28 rounded-lg border border-neutral-200 px-3 py-2" /></label>
					<label className="block">{t("today.ignored")}<input value={form.ignoredDomains} onChange={(event) => setForm({ ...form, ignoredDomains: event.target.value })} placeholder="example.com, otro.es" className="mt-1 block w-full rounded-lg border border-neutral-200 px-3 py-2" /></label>
					<button type="submit" className={primary}>{t("contacts.enrich.save")}</button>
				</form>
			)}
			{!data && !message && <p className="text-sm text-neutral-500">{t("crm.loading")}</p>}
			{data && !data.suggestions.length && !data.tasks.length && <p className="rounded-2xl bg-white p-8 text-center text-sm text-neutral-500">{t("today.empty")}</p>}
			{!!data?.tasks.length && (
				<section className="rounded-2xl bg-white p-4">
					<h2 className="mb-2 text-sm font-semibold text-neutral-900">{t("today.section.tasks")} · {data.tasks.length}</h2>
					<ul className="divide-y divide-neutral-100">
						{data.tasks.map((task) => (
							<li key={task.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
								<span className="min-w-0 flex-1 truncate text-neutral-900">{task.title}{task.opportunityTitle ? <span className="text-neutral-400"> · {task.opportunityTitle}</span> : null}</span>
								<span className="text-xs text-neutral-500">{shortDate(task.dueDate)}</span>
								<Link href="/tasks" className={small}>{t("crm.email.open")}</Link>
							</li>
						))}
					</ul>
				</section>
			)}
			{SECTIONS.map((kind) => {
				const items = data?.suggestions.filter((item) => item.kind === kind) ?? [];
				if (!items.length) return null;
				return (
					<section key={kind} className="rounded-2xl bg-white p-4">
						<h2 className="mb-2 text-sm font-semibold text-neutral-900">{t(`today.section.${kind}`)} · {items.length}</h2>
						<ul className="divide-y divide-neutral-100">
							{items.map((item) => (
								<li key={item.id} className="flex flex-wrap items-center gap-2 py-3">
									<div className="min-w-0 flex-1 basis-60">
										<p className="truncate text-sm font-medium text-neutral-900">{item.title}</p>
										<p data-private className="truncate text-xs text-neutral-500">{item.detail} · {shortDate(item.happenedAt)}</p>
									</div>
									{(kind === "reply" || kind === "followup") && (
										<>
											<Link href={`/inbox/${item.ref}`} className={small}>{t("crm.email.seeEmail")}</Link>
											<button type="button" disabled={!!busy} onClick={() => draft(item)} className={primary}>{busy === item.id ? t("compose.ai.writing") : item.draftId ? t("today.openDraft") : t("today.prepare")}</button>
										</>
									)}
									{kind === "stalled" && <Link href={`/crm?o=${encodeURIComponent(item.ref)}`} className={primary}>{t("crm.email.open")}</Link>}
									{kind === "company" && <button type="button" disabled={!!busy} onClick={() => void act(item.id, { action: "company", id: item.id })} className={primary}>{t("today.addCompany")}</button>}
									<button type="button" disabled={!!busy} onClick={() => void act(item.id, { action: "dismiss", id: item.id })} className={small}>{t("today.dismiss")}</button>
								</li>
							))}
						</ul>
					</section>
				);
			})}
		</div>
	);
}
