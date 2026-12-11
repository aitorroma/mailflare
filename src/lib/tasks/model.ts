/** Shared by the server and the screens: states, priorities and which view a task belongs to. */
export const TASK_STATUSES = ["todo", "in_progress", "waiting", "blocked", "done", "cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ["p1", "p2", "p3", "p4"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
/** The older words are still sent by the CRM, email and sequences. */
export type PriorityInput = TaskPriority | "low" | "normal" | "high";

export function normalizePriority(value: string | null | undefined): TaskPriority {
	if (value === "high") return "p2";
	if (value === "low") return "p4";
	return TASK_PRIORITIES.includes(value as TaskPriority) ? (value as TaskPriority) : "p3";
}

export const isClosed = (status: TaskStatus) => status === "done" || status === "cancelled";

export type TaskSection = { id: string; name: string };
export type TaskProject = { id: string; name: string; color: string; sections: TaskSection[] };
export const PROJECT_COLORS = ["#2563eb", "#16a34a", "#d97706", "#dc2626", "#7c3aed", "#0891b2", "#db2777", "#525252"] as const;

export type Task = {
	id: string;
	title: string;
	description: string;
	status: TaskStatus;
	priority: TaskPriority;
	done: boolean;
	startDate: string | null;
	dueDate: string | null;
	dueTime: string | null;
	projectId: string | null;
	sectionId: string | null;
	parentId: string | null;
	tags: string[];
	contactId: string | null;
	email: string | null;
	displayName: string | null;
	meetingId: string | null;
	meetingTitle: string | null;
	opportunityId: string | null;
	opportunityTitle: string | null;
	messageId: string | null;
};

export type TaskEvent = { id: string; field: string; oldValue: string | null; newValue: string | null; createdAt: string };

export const TASK_VIEWS = ["inbox", "today", "overdue", "upcoming", "all", "done"] as const;
export type TaskView = (typeof TASK_VIEWS)[number] | `project:${string}`;

/**
 * Dated views also show subtasks; the others show only top-level tasks.
 * "today" is the day's work: due or started by today, or already in progress.
 */
export function inView(task: Task, view: TaskView, today: string): boolean {
	if (view === "done") return task.done;
	if (view.startsWith("project:")) return task.projectId === view.slice(8) && !task.parentId;
	if (task.done) return false;
	if (view === "today") return Boolean((task.dueDate && task.dueDate <= today) || (task.startDate && task.startDate <= today) || task.status === "in_progress");
	if (view === "overdue") return Boolean(task.dueDate && task.dueDate < today);
	if (view === "upcoming") return Boolean(task.dueDate && task.dueDate > today);
	if (view === "inbox") return !task.projectId && !task.parentId;
	return !task.parentId;
}

export const GROUPINGS = ["date", "project", "priority", "status"] as const;
export type Grouping = (typeof GROUPINGS)[number];
export const DATE_GROUPS = ["overdue", "today", "upcoming", "undated", "done"] as const;

export function dateGroup(task: Task, today: string): (typeof DATE_GROUPS)[number] {
	if (task.done) return "done";
	if (!task.dueDate) return "undated";
	return task.dueDate < today ? "overdue" : task.dueDate === today ? "today" : "upcoming";
}

/** Earliest due first (a time sorts before the same day without one), then priority. */
export function compareTasks(a: Task, b: Task): number {
	return Number(a.done) - Number(b.done)
		|| (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")
		|| (a.dueTime ?? "99").localeCompare(b.dueTime ?? "99")
		|| a.priority.localeCompare(b.priority);
}
