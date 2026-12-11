"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useCompose } from "@/components/compose/compose-context";
import { useLanguage } from "@/components/language-provider";
import { TaskList } from "@/components/tasks/task-list";
import { contactLabel } from "@/lib/contacts/name-format";
import { dealValue, type OpportunityDetail, type Stage } from "@/lib/crm/types";
import { formatEmailAddress } from "@/lib/email/address";
import { crmFetch, money, shortDate } from "./api";
import { Field, inputClass } from "./field";
import { ProposalRooms } from "./rooms";

const TABS = ["details", "proposal", "activity", "emails", "meetings", "tasks", "notes"] as const;
const small = "rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40";

/** The side panel of one opportunity. It sits beside the board, which stays usable. */
export function OpportunityPanel({ id, stages, onClose, onChanged }: { id: string; stages: Stage[]; onClose: () => void; onChanged: () => void }) {
	const { t } = useLanguage();
	const { openComposer } = useCompose();
	const [detail, setDetail] = useState<OpportunityDetail | null>(null);
	const [tab, setTab] = useState<(typeof TABS)[number]>("details");
	const [state, setState] = useState<"" | "saving" | "saved" | "failed">("");
	const [message, setMessage] = useState("");
	const [wide, setWide] = useState(false);
	const [note, setNote] = useState("");
	const [email, setEmail] = useState("");
	const [tag, setTag] = useState("");
	const [filter, setFilter] = useState("");
	const path = `/api/crm/opportunities/${encodeURIComponent(id)}`;

	const load = useCallback(async () => {
		try {
			setDetail(await crmFetch<OpportunityDetail>(path));
		} catch {
			setState("failed");
		}
	}, [path]);
	useEffect(() => { setDetail(null); setState(""); void load(); }, [load]);

	async function send(body: unknown, method: "PATCH" | "POST") {
		setState("saving");
		setMessage("");
		try {
			const result = await crmFetch<{ ok?: boolean; meetingId?: string }>(path, body, method);
			setState("saved");
			await load();
			onChanged();
			return result;
		} catch (error) {
			setState("failed");
			setMessage(error instanceof Error ? error.message : "");
			return null;
		}
	}
	const save = (change: Record<string, unknown>) => void send(change, "PATCH");

	async function remove() {
		if (!window.confirm(t("crm.deleteConfirm"))) return;
		await crmFetch(path, undefined, "DELETE").catch(() => setState("failed"));
		onChanged();
		onClose();
	}

	const deal = detail?.opportunity;
	const stage = stages.find((item) => item.id === deal?.stageId);
	const cents = (value: string) => Math.max(0, Math.round(Number(value.replace(/\./g, "").replace(",", ".")) * 100) || 0);
	const euros = (value: number) => (value ? String(value / 100).replace(".", ",") : "");
	const write = (address: string, name: string | null) => openComposer({ to: [formatEmailAddress(address, name)] });

	const timeline = detail ? [
		...detail.activities.map((item) => ({ key: item.id, type: (item.kind === "stage" || item.kind === "amount" || item.kind === "created" ? "change" : item.kind === "meeting" ? "meeting" : "note") as "change" | "meeting" | "note" | "email", at: item.createdAt, text: item.kind === "created" ? `${t("crm.created")} · ${item.body}` : item.body, href: "" })),
		...detail.emails.map((item) => ({ key: item.id, type: "email" as const, at: item.createdAt, text: `${item.direction === "outbound" ? "↗" : "↙"} ${item.subject || t("crm.noSubject")}`, href: "" })),
		...detail.meetings.map((item) => ({ key: `m${item.id}`, type: "meeting" as const, at: item.createdAt, text: item.title, href: `/meetings/${item.id}` })),
	].sort((a, b) => b.at.localeCompare(a.at)) : [];

	return (
		<aside aria-label={deal?.title ?? "CRM"} className={`fixed inset-0 z-40 flex flex-col overflow-hidden bg-white lg:static lg:z-auto lg:shrink-0 lg:rounded-2xl lg:border lg:border-neutral-200 ${wide ? "lg:w-[40rem]" : "lg:w-[26rem]"}`}>
			<header className="flex items-start gap-3 p-4 pb-2">
				<div className="min-w-0 flex-1">
					<h2 className="line-clamp-2 break-words text-lg font-semibold text-neutral-900">{deal?.title ?? "…"}</h2>
					<p className="truncate text-sm text-neutral-500">{detail?.company?.name ?? t("crm.noCompany")}</p>
					<p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-500">
						{stage && <span className="rounded-full px-2 py-0.5 font-semibold text-neutral-800" style={{ backgroundColor: `${stage.color}30` }}>{stage.name} · {stage.probability}%</span>}
						<span role="status">{state === "saving" ? t("crm.saving") : state === "saved" ? t("crm.saved") : state === "failed" ? (message || t("crm.failed")) : ""}</span>
					</p>
				</div>
				<button type="button" className={`${small} hidden lg:block`} onClick={() => setWide(!wide)} aria-pressed={wide} aria-label={t("crm.expand")} title={t("crm.expand")}>⇔</button>
				<button type="button" className={small} onClick={onClose} aria-label={t("crm.close")}>✕</button>
			</header>
			<div role="tablist" className="flex overflow-x-auto border-b border-neutral-200 px-2">
				{TABS.map((name) => (
					<button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)} className={`-mb-px whitespace-nowrap border-b-2 px-2.5 py-2 text-sm font-medium ${tab === name ? "border-blue-600 text-blue-600" : "border-transparent text-neutral-600"}`}>{t(`crm.tab.${name}`)}</button>
				))}
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto p-4">
				{deal && detail && tab === "details" && (
					<div className="space-y-3">
						<Field label={t("crm.dealName")} value={deal.title} onSave={(title) => save({ title })} />
						<div className="grid grid-cols-2 gap-3">
							<label className="text-xs font-medium text-neutral-500">{t("crm.stage")}
								<select className={inputClass} value={deal.stageId} onChange={(event) => save({ stageId: event.target.value })}>
									{stages.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
								</select>
							</label>
							<Field label={t("crm.company")} value={detail.company?.name ?? ""} onSave={(companyName) => save({ companyName })} />
							<Field label={t("crm.amount")} value={euros(deal.amount)} onSave={(value) => save({ amount: cents(value) })} placeholder="0" inputMode="decimal" />
							<Field label={t("crm.monthly")} value={euros(deal.monthly)} onSave={(value) => save({ monthly: cents(value) })} placeholder="0" inputMode="decimal" />
						</div>
						<p className="rounded-xl bg-neutral-50 px-3 py-2 text-xs text-neutral-600">MRR {money(deal.monthly, deal.currency)} · ARR {money(deal.monthly * 12, deal.currency)} · {t("crm.firstYear")} <strong>{money(dealValue(deal), deal.currency)}</strong></p>
						<div className="grid grid-cols-2 gap-3">
							<Field label={t("crm.closeDate")} type="date" value={deal.closeDate ?? ""} onSave={(value) => save({ closeDate: value || null })} />
							<Field label={t("crm.source")} value={deal.source} onSave={(source) => save({ source })} maxLength={80} />
							<Field label={t("crm.nextStep")} value={deal.nextStep} onSave={(nextStep) => save({ nextStep })} maxLength={300} />
							<Field label={t("crm.nextDate")} type="date" value={deal.nextDate ?? ""} onSave={(value) => save({ nextDate: value || null })} />
						</div>
						{stage?.kind === "lost" && <Field label={t("crm.lostReason")} value={deal.lostReason} onSave={(lostReason) => save({ lostReason })} maxLength={300} />}
						<div>
							<p className="text-xs font-medium text-neutral-500">{t("crm.tags")}</p>
							<div className="mt-1 flex flex-wrap items-center gap-1.5">
								{deal.tags.map((item) => <button key={item} type="button" onClick={() => save({ tags: deal.tags.filter((other) => other !== item) })} className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs text-blue-700" aria-label={`${t("crm.removeTag")} ${item}`}>{item} ✕</button>)}
								<form onSubmit={(event) => { event.preventDefault(); if (tag.trim()) save({ tags: [...deal.tags, tag.trim()] }); setTag(""); }}>
									<input value={tag} onChange={(event) => setTag(event.target.value)} placeholder="+" aria-label={t("crm.addTag")} maxLength={40} className="w-24 rounded-full border border-neutral-200 px-3 py-1 text-xs" />
								</form>
							</div>
						</div>
						<div>
							<p className="text-xs font-medium text-neutral-500">{t("crm.contacts")}</p>
							<ul className="mt-1 space-y-1.5">
								{detail.contacts.map((person) => (
									<li key={person.id} className="flex items-center gap-2 text-sm">
										<span className="min-w-0 flex-1"><span className="block truncate font-medium text-neutral-800">{contactLabel(person)}</span><span className="block truncate text-xs text-neutral-500">{person.email}</span></span>
										<button type="button" className={small} onClick={() => write(person.email, person.displayName)}>{t("crm.write")}</button>
										<button type="button" className={small} onClick={() => void send({ action: "removeContact", contactId: person.id }, "POST")} aria-label={`${t("crm.removeContact")} ${person.email}`}>✕</button>
									</li>
								))}
							</ul>
							<form className="mt-2 flex gap-2" onSubmit={(event) => { event.preventDefault(); void send({ action: "contact", email }, "POST").then((done) => done && setEmail("")); }}>
								<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder={t("crm.addContact")} aria-label={t("crm.addContact")} className="min-w-0 flex-1 rounded-xl border border-neutral-200 px-3 py-1.5 text-sm" />
								<button type="submit" className={small}>+</button>
							</form>
						</div>
						<Field label={t("crm.summary")} value={deal.description} onSave={(description) => save({ description })} multiline maxLength={5000} />
						<button type="button" onClick={() => void remove()} className="text-xs text-red-600 hover:underline">{t("crm.delete")}</button>
					</div>
				)}
				{detail && tab === "activity" && (
					<div className="space-y-3">
						<input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={t("crm.searchHistory")} aria-label={t("crm.searchHistory")} className={inputClass} />
						<ol className="space-y-3 border-l border-neutral-200 pl-4">
							{timeline.filter((item) => item.text.toLowerCase().includes(filter.toLowerCase())).map((item) => (
								<li key={item.key} className="text-sm">
									<p className="text-xs text-neutral-400">{t(`crm.type.${item.type}`)} · {shortDate(item.at)}</p>
									{item.href ? <Link href={item.href} className="text-blue-600 hover:underline">{item.text}</Link> : <p className="whitespace-pre-wrap break-words text-neutral-800">{item.text}</p>}
								</li>
							))}
						</ol>
					</div>
				)}
				{detail && tab === "emails" && (
					<div className="space-y-2">
						{detail.contacts[0] && <button type="button" className={small} onClick={() => write(detail.contacts[0].email, detail.contacts[0].displayName)}>{t("crm.write")}</button>}
						{!detail.emails.length && <p className="text-sm text-neutral-500">{t(detail.contacts.length ? "crm.noHistory" : "crm.needContact")}</p>}
						<ul className="space-y-2">
							{detail.emails.map((mail) => (
								<li key={mail.id} className="rounded-xl border border-neutral-100 p-2.5 text-sm">
									<p data-private className="truncate font-medium text-neutral-800">{mail.direction === "outbound" ? "↗" : "↙"} {mail.subject || t("crm.noSubject")}</p>
									<p className="truncate text-xs text-neutral-500">{mail.with} · {shortDate(mail.createdAt)}</p>
								</li>
							))}
						</ul>
					</div>
				)}
				{detail && tab === "meetings" && (
					<div className="space-y-3">
						<button type="button" className={small} disabled={state === "saving"} onClick={() => void send({ action: "meeting" }, "POST")}>{t("crm.newMeeting")}</button>
						{!detail.meetings.length && <p className="text-sm text-neutral-500">{t("crm.noMeetings")}</p>}
						{detail.meetings.map((meeting) => (
							<Link key={meeting.id} href={`/meetings/${meeting.id}`} className="block rounded-xl border border-neutral-200 p-3 hover:bg-neutral-50">
								<p className="truncate text-sm font-semibold text-neutral-900">{meeting.title}</p>
								<p className="text-xs text-neutral-500">{shortDate(meeting.createdAt)}</p>
								{meeting.summary && <p className="mt-1 line-clamp-3 text-xs text-neutral-600">{meeting.summary.replace(/[#*]/g, "")}</p>}
							</Link>
						))}
					</div>
				)}
				{detail && tab === "proposal" && <ProposalRooms opportunityId={id} title={detail.opportunity.title} stages={stages} onChanged={onChanged} />}
				{tab === "tasks" && <TaskList opportunityId={id} />}
				{detail && tab === "notes" && (
					<div className="space-y-3">
						<textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} maxLength={5000} placeholder={t("crm.writeNote")} aria-label={t("crm.writeNote")} className={inputClass} />
						<div className="flex gap-2">
							{(["note", "call"] as const).map((action) => (
								<button key={action} type="button" className={small} disabled={!note.trim()} onClick={() => void send({ action, body: note.trim() }, "POST").then((done) => done && setNote(""))}>{t(action === "note" ? "crm.saveNote" : "crm.logCall")}</button>
							))}
						</div>
						{detail.activities.filter((item) => item.kind === "note" || item.kind === "call").map((item) => (
							<div key={item.id} className="rounded-xl bg-neutral-50 p-3 text-sm">
								<p className="text-xs text-neutral-400">{item.kind === "call" ? `${t("crm.call")} · ` : ""}{shortDate(item.createdAt)}</p>
								<p className="whitespace-pre-wrap break-words text-neutral-800">{item.body}</p>
							</div>
						))}
					</div>
				)}
			</div>
		</aside>
	);
}
