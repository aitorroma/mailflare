"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authFetch } from "@/lib/auth/client";
import { contactLabel } from "@/lib/contacts/name-format";

type Task = { id: string; title: string; dueDate: string | null; done: boolean; contactId: string | null; email: string | null; displayName: string | null; meetingId: string | null; meetingTitle: string | null; opportunityTitle: string | null; messageId: string | null };
type Option = { id: string; title: string };

const GROUPS = ["overdue", "today", "upcoming", "undated", "done"] as const;

function groupOf(task: Task, today: string): (typeof GROUPS)[number] {
	if (task.done) return "done";
	if (!task.dueDate) return "undated";
	return task.dueDate < today ? "overdue" : task.dueDate === today ? "today" : "upcoming";
}

const send = (method: string, body?: unknown, query = "") => authFetch(`/api/tasks${query}`, body ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { method });

/** The user's tasks, or those of one opportunity when `opportunityId` is given. */
export function TaskList({ opportunityId }: { opportunityId?: string }) {
	const { t } = useLanguage();
	const [tasks, setTasks] = useState<Task[] | null>(null);
	const [options, setOptions] = useState<Option[]>([]);
	const [title, setTitle] = useState("");
	const [dueDate, setDueDate] = useState("");
	const [about, setAbout] = useState("");
	const [failed, setFailed] = useState(false);

	const load = useCallback(async () => {
		const response = await send("GET", undefined, opportunityId ? `?${new URLSearchParams({ opportunityId })}` : "").catch(() => null);
		if (!response?.ok) return setFailed(true);
		setFailed(false);
		setTasks(((await response.json()) as { tasks: Task[] }).tasks);
	}, [opportunityId]);
	useEffect(() => { void load(); }, [load]);
	// A new task can be about any opportunity.
	useEffect(() => {
		if (opportunityId) return;
		void authFetch("/api/crm/opportunities").then(async (response) => response.ok && setOptions(((await response.json()) as { opportunities: Option[] }).opportunities)).catch(() => undefined);
	}, [opportunityId]);

	async function run(request: Promise<Response>) {
		const response = await request.catch(() => null);
		if (!response?.ok) setFailed(true);
		await load();
	}

	async function add(event: React.FormEvent) {
		event.preventDefault();
		if (!title.trim()) return;
		await run(send("POST", { title: title.trim(), dueDate: dueDate || null, opportunityId: opportunityId ?? (about || null) }));
		setTitle("");
		setDueDate("");
	}

	const today = new Date().toLocaleDateString("sv-SE");

	return (
		<div className="space-y-4">
			<form onSubmit={add} className="flex flex-wrap gap-2">
				<Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("tasks.new")} aria-label={t("tasks.new")} maxLength={500} className="min-w-48 flex-1" />
				<Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} aria-label={t("tasks.due")} className="w-40" />
				{!opportunityId && options.length > 0 && (
					<select value={about} onChange={(e) => setAbout(e.target.value)} aria-label={t("tasks.opportunity")} className="h-10 max-w-48 rounded-xl border border-neutral-200 bg-white px-3 text-sm">
						<option value="">{t("tasks.noOpportunity")}</option>
						{options.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
					</select>
				)}
				<Button type="submit" size="sm" disabled={!title.trim()}>{t("tasks.add")}</Button>
			</form>
			{failed && <p role="alert" className="text-sm text-red-600">{t("tasks.failed")}</p>}
			{tasks?.length === 0 && <p className="text-sm text-neutral-500">{t("tasks.empty")}</p>}
			{GROUPS.map((group) => {
				const items = (tasks ?? []).filter((task) => groupOf(task, today) === group);
				if (!items.length) return null;
				return (
					<details key={group} open={group !== "done"}>
						<summary className={`cursor-pointer text-sm font-semibold ${group === "overdue" ? "text-red-600" : "text-neutral-800"}`}>{t(`tasks.group.${group}`)} <span className="font-normal text-neutral-400">• {items.length}</span></summary>
						<ul className="mt-2 divide-y divide-neutral-100 rounded-2xl bg-white">
							{items.map((task) => (
								<li key={task.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
									<input type="checkbox" className="h-4 w-4 accent-blue-600" checked={task.done} aria-label={task.title} onChange={(e) => void run(send("PATCH", { id: task.id, done: e.target.checked }))} />
									<div className="min-w-40 flex-1">
										<p className={`text-sm ${task.done ? "text-neutral-400 line-through" : "text-neutral-800"}`}>{task.title}</p>
										{task.email || (!opportunityId && task.opportunityTitle) || task.meetingId || task.messageId ? (
											<p className="truncate text-xs text-neutral-500">
												{[!opportunityId && task.opportunityTitle, task.email && contactLabel({ email: task.email, displayName: task.displayName })].filter(Boolean).join(" · ")}
												{task.messageId && <Link href={`/inbox/${task.messageId}`} className="ml-1 text-blue-600 hover:underline">{t("crm.email.seeEmail")}</Link>}
												{task.meetingId && <Link href={`/meetings/${task.meetingId}`} className="ml-1 text-blue-600 hover:underline">{task.meetingTitle}</Link>}
											</p>
										) : null}
									</div>
									<input type="date" value={task.dueDate ?? ""} aria-label={t("tasks.due")} onChange={(e) => void run(send("PATCH", { id: task.id, dueDate: e.target.value || null }))} className="rounded-lg border border-neutral-200 px-2 py-1 text-xs text-neutral-600" />
									<button type="button" aria-label={t("tasks.delete")} title={t("tasks.delete")} onClick={() => void run(send("DELETE", undefined, `?${new URLSearchParams({ id: task.id })}`))} className="px-1 text-neutral-400 hover:text-red-600">✕</button>
								</li>
							))}
						</ul>
					</details>
				);
			})}
		</div>
	);
}
