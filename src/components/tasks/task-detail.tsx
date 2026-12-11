"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useLanguage } from "@/components/language-provider";
import { contactLabel } from "@/lib/contacts/name-format";
import { TASK_PRIORITIES, TASK_STATUSES, type Task, type TaskEvent, type TaskProject } from "@/lib/tasks/model";
import { TaskCheck } from "./task-row";
import { fieldClass, send } from "./task-ui";

type Props = {
	task: Task;
	parent?: Task;
	subtasks: Task[];
	projects: TaskProject[];
	/** Sends a request and reloads the tasks. */
	run: (request: Promise<Response>) => Promise<void>;
	onOpen: (id: string) => void;
	onClose: () => void;
};

const label = "mb-1 block text-xs font-medium text-neutral-500";

/** Edited in place: every field saves as soon as it changes or loses focus. */
export function TaskDetail({ task, parent, subtasks, projects, run, onOpen, onClose }: Props) {
	const { t, locale } = useLanguage();
	const [title, setTitle] = useState(task.title);
	const [description, setDescription] = useState(task.description);
	const [tags, setTags] = useState(task.tags.join(", "));
	const [editing, setEditing] = useState(!task.description);
	const [subtask, setSubtask] = useState("");
	const [events, setEvents] = useState<TaskEvent[] | null>(null);
	const project = projects.find((item) => item.id === task.projectId);
	const save = (change: Record<string, unknown>) => run(send("PATCH", { id: task.id, ...change }));

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			// Leaving the field first lets it save.
			if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
			onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	async function history() {
		const response = await send("GET", undefined, `?${new URLSearchParams({ history: task.id })}`).catch(() => null);
		if (response?.ok) setEvents(((await response.json()) as { events: TaskEvent[] }).events);
	}

	const shown = (field: string, value: string | null) => {
		if (!value) return "—";
		if (field === "status" || field === "priority") return t(`tasks.${field}.${value}` as "tasks.status.todo");
		if (field === "projectId") return projects.find((item) => item.id === value)?.name ?? "—";
		if (field === "sectionId") return projects.flatMap((item) => item.sections).find((item) => item.id === value)?.name ?? "—";
		return value;
	};

	return (
		<aside className="fixed inset-y-0 right-0 z-50 flex w-full flex-col overflow-y-auto border-l border-neutral-200 bg-white shadow-xl sm:w-[26rem] xl:sticky xl:top-0 xl:z-auto xl:max-h-dvh xl:w-96 xl:shrink-0 xl:shadow-none">
			<div className="flex items-start gap-3 border-b border-neutral-100 p-4">
				<TaskCheck task={task} onToggle={(done) => void save({ done })} />
				<textarea
					value={title}
					rows={2}
					maxLength={500}
					aria-label={t("tasks.field.title")}
					onChange={(event) => setTitle(event.target.value)}
					onBlur={() => title.trim() && title !== task.title && void save({ title })}
					className="min-w-0 flex-1 resize-none border-0 bg-transparent p-0 text-base font-semibold text-neutral-900 outline-none"
				/>
				<button type="button" onClick={onClose} aria-label={t("tasks.close")} title={t("tasks.close")} className="px-1 text-neutral-400 hover:text-neutral-900">✕</button>
			</div>

			<div className="space-y-4 p-4">
				{parent && (
					<button type="button" onClick={() => onOpen(parent.id)} className="text-left text-xs text-blue-600 hover:underline">
						{t("tasks.parent")} {parent.title}
					</button>
				)}
				<div className="grid grid-cols-2 gap-3">
					<label><span className={label}>{t("tasks.field.status")}</span>
						<select value={task.status} onChange={(event) => void save({ status: event.target.value })} className={fieldClass}>
							{TASK_STATUSES.map((status) => <option key={status} value={status}>{t(`tasks.status.${status}`)}</option>)}
						</select>
					</label>
					<label><span className={label}>{t("tasks.field.priority")}</span>
						<select value={task.priority} onChange={(event) => void save({ priority: event.target.value })} className={fieldClass}>
							{TASK_PRIORITIES.map((priority) => <option key={priority} value={priority}>{t(`tasks.priority.${priority}`)}</option>)}
						</select>
					</label>
					<label><span className={label}>{t("tasks.field.dueDate")}</span>
						<input type="date" value={task.dueDate ?? ""} onChange={(event) => void save({ dueDate: event.target.value || null })} className={fieldClass} />
					</label>
					<label><span className={label}>{t("tasks.field.dueTime")}</span>
						<input type="time" value={task.dueTime ?? ""} disabled={!task.dueDate} onChange={(event) => void save({ dueTime: event.target.value || null })} className={`${fieldClass} disabled:opacity-50`} />
					</label>
					<label><span className={label}>{t("tasks.field.startDate")}</span>
						<input type="date" value={task.startDate ?? ""} onChange={(event) => void save({ startDate: event.target.value || null })} className={fieldClass} />
					</label>
					{!task.parentId && (
						<label><span className={label}>{t("tasks.field.projectId")}</span>
							<select value={task.projectId ?? ""} onChange={(event) => void save({ projectId: event.target.value || null, sectionId: null })} className={fieldClass}>
								<option value="">{t("tasks.noProject")}</option>
								{projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
							</select>
						</label>
					)}
					{!task.parentId && project && project.sections.length > 0 && (
						<label><span className={label}>{t("tasks.field.sectionId")}</span>
							<select value={task.sectionId ?? ""} onChange={(event) => void save({ sectionId: event.target.value || null })} className={fieldClass}>
								<option value="">{t("tasks.noSection")}</option>
								{project.sections.map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}
							</select>
						</label>
					)}
				</div>
				<label className="block"><span className={label}>{t("tasks.field.tags")}</span>
					<input value={tags} placeholder={t("tasks.tagsHint")} onChange={(event) => setTags(event.target.value)} onBlur={() => tags !== task.tags.join(", ") && void save({ tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean) })} className={fieldClass} />
				</label>

				<div>
					<div className="mb-1 flex items-center justify-between">
						<span className="text-xs font-medium text-neutral-500">{t("tasks.field.description")}</span>
						<button type="button" onClick={() => setEditing(!editing)} className="text-xs text-blue-600 hover:underline">{editing ? t("tasks.preview") : t("tasks.edit")}</button>
					</div>
					{editing ? (
						<textarea value={description} rows={5} maxLength={20000} placeholder={t("tasks.descriptionHint")} aria-label={t("tasks.field.description")} onChange={(event) => setDescription(event.target.value)} onBlur={() => description !== task.description && void save({ description })} className={fieldClass} />
					) : (
						<div className="space-y-2 break-words text-sm text-neutral-800 [&_a]:text-blue-600 [&_a]:underline [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_ul]:list-disc [&_ul]:pl-5">
							<ReactMarkdown components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>, img: () => null }}>{description}</ReactMarkdown>
						</div>
					)}
				</div>

				<div>
					<span className={label}>{t("tasks.field.subtasks")}{subtasks.length > 0 && ` · ${subtasks.filter((item) => item.done).length}/${subtasks.length}`}</span>
					{subtasks.length > 0 && (
						<>
							<div className="mb-2 h-1.5 overflow-hidden rounded-full bg-neutral-100">
								<div className="h-full bg-blue-600" style={{ width: `${(subtasks.filter((item) => item.done).length / subtasks.length) * 100}%` }} />
							</div>
							<ul className="mb-2 space-y-1">
								{subtasks.map((item) => (
									<li key={item.id} className="flex items-start gap-3 py-0.5">
										<TaskCheck task={item} onToggle={(done) => void run(send("PATCH", { id: item.id, done }))} />
										<button type="button" onClick={() => onOpen(item.id)} className={`min-w-0 flex-1 break-words text-left text-sm ${item.done ? "text-neutral-400 line-through" : "text-neutral-800"}`}>{item.title}</button>
									</li>
								))}
							</ul>
						</>
					)}
					<form onSubmit={(event) => { event.preventDefault(); if (!subtask.trim()) return; void run(send("POST", { title: subtask.trim(), parentId: task.id })); setSubtask(""); }}>
						<input value={subtask} maxLength={500} onChange={(event) => setSubtask(event.target.value)} placeholder={t("tasks.addSubtask")} aria-label={t("tasks.addSubtask")} className={fieldClass} />
					</form>
				</div>

				{(task.messageId || task.meetingId || task.opportunityId || task.email) && (
					<div>
						<span className={label}>{t("tasks.field.related")}</span>
						<ul className="space-y-1 text-sm">
							{task.opportunityId && <li><Link href={`/crm?o=${task.opportunityId}`} className="text-blue-600 hover:underline">{task.opportunityTitle}</Link></li>}
							{task.email && <li className="text-neutral-700">{contactLabel({ email: task.email, displayName: task.displayName })}</li>}
							{task.meetingId && <li><Link href={`/meetings/${task.meetingId}`} className="text-blue-600 hover:underline">{task.meetingTitle}</Link></li>}
							{task.messageId && <li><Link href={`/inbox/${task.messageId}`} className="text-blue-600 hover:underline">{t("crm.email.seeEmail")}</Link></li>}
						</ul>
					</div>
				)}

				<details onToggle={(event) => event.currentTarget.open && void history()}>
					<summary className="cursor-pointer text-xs font-medium text-neutral-500">{t("tasks.field.history")}</summary>
					<ul className="mt-2 space-y-1 text-xs text-neutral-500">
						{events?.map((item) => (
							<li key={item.id}>
								<span className="text-neutral-400">{new Date(item.createdAt).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>{" "}
								{item.field === "created" ? t("tasks.created") : t(`tasks.field.${item.field}` as "tasks.field.title")}
								{item.field !== "created" && item.field !== "description" && `: ${shown(item.field, item.oldValue)} → ${shown(item.field, item.newValue)}`}
							</li>
						))}
					</ul>
				</details>

				<button type="button" onClick={() => { if (!window.confirm(t("tasks.deleteConfirm"))) return; onClose(); void run(send("DELETE", undefined, `?${new URLSearchParams({ id: task.id })}`)); }} className="text-sm text-red-600 hover:underline">
					{t("tasks.delete")}
				</button>
			</div>
		</aside>
	);
}
