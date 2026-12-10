"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { crmFetch } from "./api";

export type EmailCrmMode = "deal" | "task";
type Context = { email: string; name: string | null; subject: string; company: string; opportunities: { id: string; title: string; theirs: boolean }[] };

const input = "mt-1 block w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900";
const label = "block text-xs font-medium text-neutral-500";

/** Turn the open email into an opportunity or a follow-up task. */
export function EmailCrmDialog({ messageId, mode, onModeChange }: { messageId: string; mode: EmailCrmMode | null; onModeChange: (mode: EmailCrmMode | null) => void }) {
	const { t } = useLanguage();
	const [context, setContext] = useState<Context | null>(null);
	const [form, setForm] = useState({ title: "", company: "", amount: "", task: "", dueDate: "", priority: "normal", deal: "" });
	const [done, setDone] = useState<{ href: string; text: string } | null>(null);
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const open = mode !== null;
	const set = (change: Partial<typeof form>) => setForm((current) => ({ ...current, ...change }));

	useEffect(() => {
		if (!open) return;
		let current = true;
		setContext(null);
		setDone(null);
		setFailed(false);
		void crmFetch<Context>(`/api/crm/message?${new URLSearchParams({ messageId })}`).then((loaded) => {
			if (!current) return;
			setContext(loaded);
			setForm({
				title: loaded.company || loaded.name || loaded.email, company: loaded.company, amount: "", task: `${t("crm.email.followUp")}: ${loaded.subject || loaded.email}`,
				dueDate: "", priority: "normal", deal: loaded.opportunities.find((deal) => deal.theirs)?.id ?? "",
			});
		}).catch(() => current && setFailed(true));
		return () => { current = false; };
	}, [open, messageId, t]);

	async function send(body: Record<string, unknown>) {
		setBusy(true);
		setFailed(false);
		try {
			const result = await crmFetch<{ opportunityId?: string }>("/api/crm/message", { messageId, ...body });
			setDone(result.opportunityId
				? { href: `/crm?o=${encodeURIComponent(result.opportunityId)}`, text: t("crm.email.dealDone") }
				: { href: "/tasks", text: t("crm.email.taskDone") });
		} catch {
			setFailed(true);
		} finally {
			setBusy(false);
		}
	}

	const submit = (event: React.FormEvent) => {
		event.preventDefault();
		if (mode === "deal") void send({ action: "deal", title: form.title, company: form.company, amount: Math.round((Number(form.amount.replace(",", ".")) || 0) * 100) });
		else void send({ action: "task", title: form.task, dueDate: form.dueDate || null, priority: form.priority, opportunityId: form.deal || null });
	};

	return (
		<Dialog open={open} onOpenChange={(next) => { if (!next) onModeChange(null); }}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{t("crm.email.title")}</DialogTitle>
					<DialogDescription>{context ? `${context.name ? `${context.name} · ` : ""}${context.email}` : t("crm.loading")}</DialogDescription>
				</DialogHeader>
				{failed && <p role="alert" className="text-sm text-red-600">{t("crm.failed")}</p>}
				{done ? (
					<p className="text-sm text-neutral-700">{done.text} <Link href={done.href} onClick={() => onModeChange(null)} className="font-semibold text-blue-600 hover:underline">{t("crm.email.open")}</Link></p>
				) : context && (
					<div className="space-y-4">
						<div className="flex gap-2">
							{(["deal", "task"] as const).map((name) => <button key={name} type="button" aria-pressed={mode === name} onClick={() => onModeChange(name)} className={`rounded-full border px-4 py-1.5 text-sm font-medium ${mode === name ? "border-blue-600 bg-blue-600 text-white" : "border-neutral-200 text-neutral-700"}`}>{t(`crm.email.${name}`)}</button>)}
						</div>
						<form onSubmit={submit} className="space-y-3">
							{mode === "deal" ? (
								<>
									<label className={label}>{t("crm.email.dealName")}<input required maxLength={200} value={form.title} onChange={(event) => set({ title: event.target.value })} className={input} /></label>
									<div className="grid grid-cols-2 gap-3">
										<label className={label}>{t("contacts.enrich.organization")}<input maxLength={200} value={form.company} onChange={(event) => set({ company: event.target.value })} className={input} /></label>
										<label className={label}>{t("crm.email.amount")}<input inputMode="decimal" value={form.amount} onChange={(event) => set({ amount: event.target.value })} className={input} /></label>
									</div>
								</>
							) : (
								<>
									<label className={label}>{t("crm.email.task")}<input required maxLength={500} value={form.task} onChange={(event) => set({ task: event.target.value })} className={input} /></label>
									<div className="grid grid-cols-2 gap-3">
										<label className={label}>{t("crm.email.due")}<input type="date" value={form.dueDate} onChange={(event) => set({ dueDate: event.target.value })} className={input} /></label>
										<label className={label}>{t("crm.email.priority")}
											<select value={form.priority} onChange={(event) => set({ priority: event.target.value })} className={input}>
												{(["low", "normal", "high"] as const).map((name) => <option key={name} value={name}>{t(`crm.email.priority.${name}`)}</option>)}
											</select>
										</label>
									</div>
								</>
							)}
							{context.opportunities.length > 0 && (
								<label className={label}>{t(mode === "deal" ? "crm.email.existing" : "crm.email.forDeal")}
									<select value={form.deal} onChange={(event) => set({ deal: event.target.value })} className={input}>
										<option value="">—</option>
										{context.opportunities.map((deal) => <option key={deal.id} value={deal.id}>{deal.theirs ? "★ " : ""}{deal.title}</option>)}
									</select>
								</label>
							)}
							<div className="flex flex-wrap justify-end gap-2">
								{mode === "deal" && form.deal && <button type="button" disabled={busy} onClick={() => void send({ action: "link", opportunityId: form.deal })} className="rounded-xl border border-neutral-200 px-4 py-2 text-sm font-medium disabled:opacity-50">{t("crm.email.link")}</button>}
								<button type="submit" disabled={busy} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{t(mode === "deal" ? "crm.email.createDeal" : "crm.email.createTask")}</button>
							</div>
						</form>
					</div>
				)}
			</DialogContent>
		</Dialog>
	);
}
