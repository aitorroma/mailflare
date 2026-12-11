"use client";

import { useLanguage } from "@/components/language-provider";
import type { Task, TaskProject } from "@/lib/tasks/model";
import { PRIORITY_COLOR, dueLabel, today } from "./task-ui";

type Props = { task: Task; project?: TaskProject; progress?: [number, number]; selected: boolean; onOpen: () => void; onToggle: (done: boolean) => void };

export function TaskCheck({ task, onToggle }: { task: Task; onToggle: (done: boolean) => void }) {
	return (
		<input
			type="checkbox"
			className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer appearance-none rounded-full border-2 checked:shadow-[inset_0_0_0_2px_white]"
			style={{ borderColor: PRIORITY_COLOR[task.priority], backgroundColor: task.done ? PRIORITY_COLOR[task.priority] : "transparent" }}
			checked={task.done}
			aria-label={task.title}
			onChange={(event) => onToggle(event.target.checked)}
		/>
	);
}

/** The line under a title: when, where, tags and how far its subtasks are. */
export function TaskMeta({ task, project, progress }: { task: Task; project?: TaskProject; progress?: [number, number] }) {
	const { t, locale } = useLanguage();
	const late = !task.done && task.dueDate !== null && task.dueDate < today();
	const about = task.opportunityTitle || task.displayName || task.email || task.meetingTitle;
	if (!task.dueDate && !project && !task.tags.length && !progress && !about && task.status === "todo") return null;
	return (
		<span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500">
			{task.dueDate && <span className={late ? "font-semibold text-red-600" : ""}>{dueLabel(task, locale)}</span>}
			{task.status !== "todo" && task.status !== "done" && <span className="rounded bg-neutral-100 px-1.5 text-neutral-600">{t(`tasks.status.${task.status}`)}</span>}
			{project && (
				<span className="inline-flex items-center gap-1">
					<span className="h-2 w-2 rounded-full" style={{ background: project.color }} />
					{project.name}
				</span>
			)}
			{progress && (
				<span className="inline-flex items-center gap-1">
					<span className="h-1.5 w-10 overflow-hidden rounded-full bg-neutral-200">
						<span className="block h-full bg-blue-600" style={{ width: `${(progress[0] / progress[1]) * 100}%` }} />
					</span>
					{progress[0]}/{progress[1]}
				</span>
			)}
			{task.tags.map((tag) => <span key={tag} className="text-blue-600">#{tag}</span>)}
			{about && <span className="max-w-48 truncate">{about}</span>}
		</span>
	);
}

export function TaskRow({ task, project, progress, selected, onOpen, onToggle }: Props) {
	return (
		<li className={`flex items-start gap-3 px-3 py-2 ${selected ? "bg-blue-50" : ""}`}>
			<TaskCheck task={task} onToggle={onToggle} />
			<button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
				<span className={`block break-words text-sm ${task.done ? "text-neutral-400 line-through" : "text-neutral-800"}`}>{task.title}</span>
				<TaskMeta task={task} project={project} progress={progress} />
			</button>
		</li>
	);
}
