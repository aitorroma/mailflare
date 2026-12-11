"use client";

import { useCallback, useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	DATE_GROUPS, GROUPINGS, TASK_PRIORITIES, TASK_STATUSES, TASK_VIEWS, compareTasks, dateGroup, inView,
	type Grouping, type Task, type TaskProject, type TaskStatus, type TaskView,
} from "@/lib/tasks/model";
import { ProjectForm } from "./project-form";
import { TaskDetail } from "./task-detail";
import { TaskCheck, TaskMeta, TaskRow } from "./task-row";
import { send, today } from "./task-ui";

type Group = { key: string; title: string; tasks: Task[]; danger?: boolean };

const selectClass = "rounded-lg border border-neutral-200 bg-white px-2 py-1.5 text-sm text-neutral-700";

export function TaskManager() {
	const { t } = useLanguage();
	const [tasks, setTasks] = useState<Task[] | null>(null);
	const [projects, setProjects] = useState<TaskProject[]>([]);
	const [view, setView] = useState<TaskView>("today");
	const [layout, setLayout] = useState<"list" | "board">("list");
	const [grouping, setGrouping] = useState<Grouping>("date");
	const [search, setSearch] = useState("");
	const [selected, setSelected] = useState<string | null>(null);
	const [title, setTitle] = useState("");
	const [dueDate, setDueDate] = useState("");
	const [projectForm, setProjectForm] = useState<"new" | "edit" | null>(null);
	const [failed, setFailed] = useState(false);

	const load = useCallback(async () => {
		const response = await send("GET").catch(() => null);
		if (!response?.ok) return setFailed(true);
		const data = (await response.json()) as { tasks: Task[]; projects: TaskProject[] };
		setTasks(data.tasks);
		setProjects(data.projects);
		setFailed(false);
	}, []);
	useEffect(() => { void load(); }, [load]);

	const run = useCallback(async (request: Promise<Response>) => {
		const response = await request.catch(() => null);
		await load();
		if (!response?.ok) setFailed(true);
	}, [load]);
	const close = useCallback(() => setSelected(null), []);

	const day = today();
	const all = tasks ?? [];
	const project = view.startsWith("project:") ? projects.find((item) => item.id === view.slice(8)) : undefined;
	const open = (id: string) => setSelected(id);
	const toggle = (task: Task) => (done: boolean) => void run(send("PATCH", { id: task.id, done }));
	const projectOf = (task: Task) => (project ? undefined : projects.find((item) => item.id === task.projectId));
	const progressOf = (task: Task): [number, number] | undefined => {
		const children = all.filter((item) => item.parentId === task.id);
		return children.length ? [children.filter((item) => item.done).length, children.length] : undefined;
	};
	const count = (item: TaskView) => all.filter((task) => inView(task, item, day)).length;

	const term = search.trim().toLocaleLowerCase();
	// Searching looks everywhere, subtasks and finished tasks included.
	const visible = (term
		? all.filter((task) => [task.title, task.description, task.opportunityTitle, task.displayName, task.email, ...task.tags].some((value) => value?.toLocaleLowerCase().includes(term)))
		: all.filter((task) => inView(task, view, day))
	).sort(compareTasks);

	function groups(): Group[] {
		let made: Group[];
		if (project && !term && grouping === "date") {
			// Inside a project the sections are the natural grouping.
			made = [{ id: null as string | null, name: t("tasks.noSection") }, ...project.sections].map((section) => ({ key: section.id ?? "none", title: section.name, tasks: visible.filter((task) => task.sectionId === section.id) }));
		} else if (grouping === "project") {
			made = [{ id: null as string | null, name: t("tasks.noProject") }, ...projects].map((item) => ({ key: item.id ?? "none", title: item.name, tasks: visible.filter((task) => task.projectId === item.id) }));
		} else if (grouping === "priority") {
			made = TASK_PRIORITIES.map((priority) => ({ key: priority, title: t(`tasks.priority.${priority}`), tasks: visible.filter((task) => task.priority === priority) }));
		} else if (grouping === "status") {
			made = TASK_STATUSES.map((status) => ({ key: status, title: t(`tasks.status.${status}`), tasks: visible.filter((task) => task.status === status) }));
		} else {
			made = DATE_GROUPS.map((group) => ({ key: group, title: t(`tasks.group.${group}`), tasks: visible.filter((task) => dateGroup(task, day) === group), danger: group === "overdue" }));
		}
		return made.filter((group) => group.tasks.length);
	}

	// "All" and projects also show their finished tasks on the board.
	const board = view === "all" && !term ? all.filter((task) => !task.parentId).sort(compareTasks) : visible;

	async function add(event: React.FormEvent) {
		event.preventDefault();
		if (!title.trim()) return;
		// A task added from a dated view gets a date that keeps it there.
		const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString("sv-SE");
		const due = dueDate || (view === "today" ? day : view === "upcoming" ? tomorrow : null);
		setTitle("");
		setDueDate("");
		await run(send("POST", { title: title.trim(), dueDate: due, projectId: project?.id ?? null }));
	}

	const move = (id: string, status: TaskStatus) => void run(send("PATCH", { id, status }));

	function go(next: TaskView) {
		setView(next);
		setSearch("");
		setProjectForm(null);
	}

	const navClass = (active: boolean) => `flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-sm lg:w-full ${active ? "bg-blue-50 font-semibold text-blue-700" : "text-neutral-700 hover:bg-neutral-100"}`;
	const current = all.find((task) => task.id === selected);
	const viewTitle = project?.name ?? t(`tasks.view.${view.startsWith("project:") ? "all" : (view as "all")}`);

	return (
		<div className="flex min-h-full flex-col lg:flex-row">
			<nav className="flex gap-1 overflow-x-auto px-3 pt-3 lg:w-52 lg:shrink-0 lg:flex-col lg:overflow-visible lg:border-r lg:border-neutral-100 lg:px-2 lg:py-6">
				{TASK_VIEWS.map((item) => (
					<button key={item} type="button" onClick={() => go(item)} className={navClass(view === item && !term)}>
						<span className="flex-1 text-left">{t(`tasks.view.${item}`)}</span>
						{item !== "done" && count(item) > 0 && <span className={`text-xs ${item === "overdue" ? "font-semibold text-red-600" : "text-neutral-400"}`}>{count(item)}</span>}
					</button>
				))}
				<p className="hidden px-2.5 pb-1 pt-4 text-xs font-semibold text-neutral-400 lg:block">{t("tasks.projects")}</p>
				{projects.map((item) => (
					<button key={item.id} type="button" onClick={() => go(`project:${item.id}`)} className={navClass(view === `project:${item.id}` && !term)}>
						<span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: item.color }} />
						<span className="max-w-40 flex-1 truncate text-left">{item.name}</span>
						<span className="text-xs text-neutral-400">{all.filter((task) => !task.done && inView(task, `project:${item.id}`, day)).length || ""}</span>
					</button>
				))}
				<button type="button" onClick={() => setProjectForm("new")} className={`${navClass(false)} text-neutral-500`}>+ {t("tasks.newProject")}</button>
			</nav>

			<section className="min-w-0 flex-1 space-y-3 px-3 py-4 lg:px-6 lg:py-6">
				<header className="flex flex-wrap items-center gap-x-4 gap-y-2">
					<h1 className="text-xl font-medium md:text-2xl">{term ? t("tasks.title") : viewTitle}</h1>
					{project && <button type="button" onClick={() => setProjectForm("edit")} className="text-sm text-blue-600 hover:underline">{t("tasks.editProject")}</button>}
					<p className="flex gap-3 text-xs text-neutral-500">
						<span><b className="text-neutral-800">{count("all")}</b> {t("tasks.stat.open")}</span>
						<span><b className="text-neutral-800">{count("today")}</b> {t("tasks.view.today")}</span>
						<span><b className={count("overdue") ? "text-red-600" : "text-neutral-800"}>{count("overdue")}</b> {t("tasks.view.overdue")}</span>
					</p>
				</header>

				{projectForm && (
					<ProjectForm
						key={projectForm === "edit" ? project?.id : "new"}
						project={projectForm === "edit" ? project : undefined}
						onCancel={() => setProjectForm(null)}
						onSaved={(id) => { go(`project:${id}`); void load(); }}
						onDeleted={() => { go("inbox"); void load(); }}
					/>
				)}

				<div className="flex flex-wrap items-center gap-2">
					<Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("tasks.search")} aria-label={t("tasks.search")} className="min-w-40 flex-1" />
					<div className="flex rounded-lg bg-neutral-100 p-0.5">
						{(["list", "board"] as const).map((item) => (
							<button key={item} type="button" aria-pressed={layout === item} onClick={() => setLayout(item)} className={`rounded-md px-3 py-1 text-sm ${layout === item ? "bg-white font-semibold text-neutral-900 shadow-sm" : "text-neutral-500"}`}>{t(`tasks.${item}`)}</button>
						))}
					</div>
					{layout === "list" && (
						<select value={grouping} onChange={(event) => setGrouping(event.target.value as Grouping)} aria-label={t("tasks.groupBy")} className={selectClass}>
							{GROUPINGS.map((item) => <option key={item} value={item}>{t("tasks.groupBy")}: {t(`tasks.by.${item}`)}</option>)}
						</select>
					)}
				</div>

				{view !== "done" && view !== "overdue" && (
					<form onSubmit={add} className="flex flex-wrap gap-2">
						<Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("tasks.new")} aria-label={t("tasks.new")} maxLength={500} className="min-w-48 flex-1" />
						<Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} aria-label={t("tasks.due")} className="w-40" />
						<Button type="submit" size="sm" disabled={!title.trim()}>{t("tasks.add")}</Button>
					</form>
				)}

				{failed && <p role="alert" className="text-sm text-red-600">{t("tasks.failed")}</p>}

				{layout === "list" ? (
					<>
						{tasks && visible.length === 0 && <p className="text-sm text-neutral-500">{t("tasks.empty")}</p>}
						{groups().map((group) => (
							<details key={`${view}:${group.key}`} open={group.key !== "done" || view === "done" || Boolean(term)}>
								<summary className={`cursor-pointer text-sm font-semibold ${group.danger ? "text-red-600" : "text-neutral-800"}`}>{group.title} <span className="font-normal text-neutral-400">• {group.tasks.length}</span></summary>
								<ul className="mt-1.5 divide-y divide-neutral-100 overflow-hidden rounded-xl bg-white">
									{group.tasks.map((task) => (
										<TaskRow key={task.id} task={task} project={projectOf(task)} progress={progressOf(task)} selected={selected === task.id} onOpen={() => open(task.id)} onToggle={toggle(task)} />
									))}
								</ul>
							</details>
						))}
					</>
				) : (
					<div className="flex gap-3 overflow-x-auto pb-3">
						{TASK_STATUSES.map((status) => {
							const cards = board.filter((task) => task.status === status);
							return (
								<div
									key={status}
									onDragOver={(event) => event.preventDefault()}
									onDrop={(event) => { event.preventDefault(); const id = event.dataTransfer.getData("text/task"); if (id) move(id, status); }}
									className="flex w-60 shrink-0 flex-col gap-2 rounded-xl bg-neutral-100 p-2"
								>
									<p className="px-1 text-xs font-semibold text-neutral-600">{t(`tasks.status.${status}`)} <span className="font-normal text-neutral-400">• {cards.length}</span></p>
									{cards.map((task) => (
										<article key={task.id} draggable onDragStart={(event) => event.dataTransfer.setData("text/task", task.id)} className={`cursor-grab space-y-2 rounded-lg bg-white p-2.5 ${selected === task.id ? "ring-2 ring-blue-500" : ""}`}>
											<div className="flex items-start gap-2.5">
												<TaskCheck task={task} onToggle={toggle(task)} />
												<button type="button" onClick={() => open(task.id)} className="min-w-0 flex-1 text-left">
													<span className={`block break-words text-sm ${task.done ? "text-neutral-400 line-through" : "text-neutral-800"}`}>{task.title}</span>
													<TaskMeta task={task} project={projectOf(task)} progress={progressOf(task)} />
												</button>
											</div>
											{/* Dragging does not exist on touch screens. */}
											<select value={task.status} onChange={(event) => move(task.id, event.target.value as TaskStatus)} aria-label={t("tasks.field.status")} className={`${selectClass} w-full text-xs lg:hidden`}>
												{TASK_STATUSES.map((item) => <option key={item} value={item}>{t(`tasks.status.${item}`)}</option>)}
											</select>
										</article>
									))}
								</div>
							);
						})}
					</div>
				)}
			</section>

			{current && (
				<TaskDetail key={current.id} task={current} parent={all.find((task) => task.id === current.parentId)} subtasks={all.filter((task) => task.parentId === current.id)} projects={projects} run={run} onOpen={open} onClose={close} />
			)}
		</div>
	);
}
