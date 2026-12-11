import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { contacts, crmOpportunities, crmTaskEvents, crmTaskProjects, crmTasks, meetings } from "@/db/schema";
import { newId } from "@/lib/ids";
import { isClosed, normalizePriority, type PriorityInput, type TaskProject, type TaskSection, type TaskStatus } from "./model";

export type TaskInput = {
	title: string;
	description?: string;
	status?: TaskStatus;
	priority?: PriorityInput;
	startDate?: string | null;
	dueDate?: string | null;
	dueTime?: string | null;
	projectId?: string | null;
	sectionId?: string | null;
	parentId?: string | null;
	tags?: string[];
	contactId?: string | null;
	meetingId?: string | null;
	opportunityId?: string | null;
	messageId?: string | null;
};
export type TaskChange = Partial<Pick<TaskInput, "title" | "description" | "status" | "priority" | "startDate" | "dueDate" | "dueTime" | "projectId" | "sectionId" | "tags">> & { done?: boolean };

const parseList = <T>(value: string): T[] => {
	try {
		const list = JSON.parse(value);
		return Array.isArray(list) ? (list as T[]) : [];
	} catch {
		return [];
	}
};
const cleanTags = (tags: string[]) => [...new Set(tags.map((tag) => tag.trim().replace(/^#/, "").slice(0, 40)).filter(Boolean))].slice(0, 20);

export async function listTasks(env: CloudflareEnv, userId: string, contactId?: string | null, opportunityId?: string | null) {
	const rows = await getDb(env)
		.select({ task: crmTasks, email: contacts.email, displayName: contacts.displayName, meetingTitle: meetings.title, opportunityTitle: crmOpportunities.title })
		.from(crmTasks)
		.leftJoin(contacts, eq(crmTasks.contactId, contacts.id))
		.leftJoin(meetings, eq(crmTasks.meetingId, meetings.id))
		.leftJoin(crmOpportunities, eq(crmTasks.opportunityId, crmOpportunities.id))
		.where(and(eq(crmTasks.userId, userId), contactId ? eq(crmTasks.contactId, contactId) : undefined, opportunityId ? eq(crmTasks.opportunityId, opportunityId) : undefined))
		.orderBy(asc(crmTasks.done), asc(crmTasks.dueDate), desc(crmTasks.createdAt))
		.limit(1000);
	return rows.map(({ task, ...extra }) => ({ ...task, status: task.status as TaskStatus, priority: normalizePriority(task.priority), tags: parseList<string>(task.tags), ...extra }));
}

export async function listProjects(env: CloudflareEnv, userId: string): Promise<TaskProject[]> {
	const rows = await getDb(env).select().from(crmTaskProjects).where(eq(crmTaskProjects.userId, userId)).orderBy(asc(crmTaskProjects.name));
	return rows.map((row) => ({ id: row.id, name: row.name, color: row.color, sections: parseList<TaskSection>(row.sections) }));
}

/** With an id it changes that project; sections that disappear leave their tasks in the project. */
export async function saveProject(env: CloudflareEnv, userId: string, input: { id?: string; name: string; color: string; sections?: { id?: string; name: string }[] }): Promise<string | null> {
	const name = input.name.trim().slice(0, 100);
	if (!name) return null;
	const db = getDb(env);
	const sections = (input.sections ?? []).map((section) => ({ id: section.id || newId("sec"), name: section.name.trim().slice(0, 100) })).filter((section) => section.name).slice(0, 30);
	const values = { name, color: input.color, ...(input.sections ? { sections: JSON.stringify(sections) } : {}) };
	if (!input.id) {
		const id = newId("prj");
		await db.insert(crmTaskProjects).values({ id, userId, ...values });
		return id;
	}
	const [existing] = await db.select().from(crmTaskProjects).where(and(eq(crmTaskProjects.id, input.id), eq(crmTaskProjects.userId, userId))).limit(1);
	if (!existing) return null;
	await db.update(crmTaskProjects).set(values).where(eq(crmTaskProjects.id, existing.id));
	if (input.sections) {
		const kept = new Set(sections.map((section) => section.id));
		const gone = parseList<TaskSection>(existing.sections).map((section) => section.id).filter((id) => !kept.has(id));
		if (gone.length) await db.update(crmTasks).set({ sectionId: null }).where(and(eq(crmTasks.userId, userId), inArray(crmTasks.sectionId, gone)));
	}
	return existing.id;
}

/** Its tasks are kept and go back to the inbox. */
export async function deleteProject(env: CloudflareEnv, userId: string, id: string): Promise<void> {
	const db = getDb(env);
	await db.update(crmTasks).set({ projectId: null, sectionId: null }).where(and(eq(crmTasks.userId, userId), eq(crmTasks.projectId, id)));
	await db.delete(crmTaskProjects).where(and(eq(crmTaskProjects.id, id), eq(crmTaskProjects.userId, userId)));
}

/** The project and the section of it, only if they are the user's. */
async function placeFor(env: CloudflareEnv, userId: string, projectId?: string | null, sectionId?: string | null) {
	if (!projectId) return { projectId: null, sectionId: null };
	const project = (await listProjects(env, userId)).find((item) => item.id === projectId);
	if (!project) return { projectId: null, sectionId: null };
	return { projectId: project.id, sectionId: project.sections.some((section) => section.id === sectionId) ? sectionId! : null };
}

/** A contact, meeting or project that is not the user's own is not linked. */
export async function createTask(env: CloudflareEnv, userId: string, input: TaskInput): Promise<string | null> {
	const title = input.title.trim().slice(0, 500);
	if (!title) return null;
	const db = getDb(env);
	const [parent] = input.parentId ? await db.select().from(crmTasks).where(and(eq(crmTasks.id, input.parentId), eq(crmTasks.userId, userId))).limit(1) : [];
	const [contact] = input.contactId ? await db.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.id, input.contactId), eq(contacts.userId, userId))).limit(1) : [];
	const [meeting] = input.meetingId ? await db.select({ id: meetings.id }).from(meetings).where(and(eq(meetings.id, input.meetingId), eq(meetings.userId, userId))).limit(1) : [];
	const [deal] = input.opportunityId ? await db.select({ id: crmOpportunities.id }).from(crmOpportunities).where(and(eq(crmOpportunities.id, input.opportunityId), eq(crmOpportunities.userId, userId))).limit(1) : [];
	// Sending the same action of a meeting twice does not repeat it.
	if (meeting) {
		const [existing] = await db.select({ id: crmTasks.id }).from(crmTasks).where(and(eq(crmTasks.userId, userId), eq(crmTasks.meetingId, meeting.id), eq(crmTasks.title, title))).limit(1);
		if (existing) return existing.id;
	}
	// A subtask lives where its parent lives.
	const place = parent ? { projectId: parent.projectId, sectionId: parent.sectionId } : await placeFor(env, userId, input.projectId, input.sectionId);
	const status = input.status ?? "todo";
	const id = newId("tsk");
	await db.insert(crmTasks).values({
		id, userId, title, status, done: isClosed(status), priority: normalizePriority(input.priority),
		description: (input.description ?? "").slice(0, 20000), tags: JSON.stringify(cleanTags(input.tags ?? [])),
		startDate: input.startDate || null, dueDate: input.dueDate || null, dueTime: (input.dueDate && input.dueTime) || null,
		parentId: parent?.id ?? null, ...place,
		contactId: contact?.id ?? null, meetingId: meeting?.id ?? null, opportunityId: deal?.id ?? null, messageId: input.messageId ?? null, updatedAt: new Date(),
	});
	await db.insert(crmTaskEvents).values({ id: newId("tev"), userId, taskId: id, field: "created" });
	return id;
}

export async function updateTask(env: CloudflareEnv, userId: string, id: string, change: TaskChange): Promise<void> {
	const db = getDb(env);
	const [task] = await db.select().from(crmTasks).where(and(eq(crmTasks.id, id), eq(crmTasks.userId, userId))).limit(1);
	if (!task) return;

	const next: Partial<typeof crmTasks.$inferInsert> = {};
	if (change.title?.trim()) next.title = change.title.trim().slice(0, 500);
	if (change.description !== undefined) next.description = change.description.slice(0, 20000);
	if (change.priority !== undefined) next.priority = normalizePriority(change.priority);
	if (change.tags !== undefined) next.tags = JSON.stringify(cleanTags(change.tags));
	if (change.startDate !== undefined) next.startDate = change.startDate || null;
	if (change.dueDate !== undefined) next.dueDate = change.dueDate || null;
	if (change.dueTime !== undefined) next.dueTime = change.dueTime || null;
	// A time without a day means nothing.
	if (next.dueDate === null) next.dueTime = null;
	if (change.projectId !== undefined || change.sectionId !== undefined) {
		Object.assign(next, await placeFor(env, userId, change.projectId !== undefined ? change.projectId : task.projectId, change.sectionId !== undefined ? change.sectionId : task.sectionId));
	}
	// Ticking a task that is already closed keeps how it was closed.
	const status = change.status ?? (change.done === undefined || change.done === task.done ? undefined : change.done ? "done" : "todo");
	if (status) {
		next.status = status;
		next.done = isClosed(status);
	}

	const changed = Object.entries(next).filter(([field, value]) => field !== "done" && value !== task[field as keyof typeof task]);
	if (!changed.length) return;
	await db.update(crmTasks).set({ ...next, updatedAt: new Date() }).where(eq(crmTasks.id, id));
	const short = (value: unknown) => (value == null ? null : String(value).slice(0, 200));
	for (const [field, value] of changed) {
		// The history says that a description changed, not what it said.
		const quiet = field === "description";
		await db.insert(crmTaskEvents).values({ id: newId("tev"), userId, taskId: id, field, oldValue: quiet ? null : short(task[field as keyof typeof task]), newValue: quiet ? null : short(value) });
	}
}

export async function taskHistory(env: CloudflareEnv, userId: string, taskId: string) {
	return getDb(env).select({ id: crmTaskEvents.id, field: crmTaskEvents.field, oldValue: crmTaskEvents.oldValue, newValue: crmTaskEvents.newValue, createdAt: crmTaskEvents.createdAt })
		.from(crmTaskEvents).where(and(eq(crmTaskEvents.taskId, taskId), eq(crmTaskEvents.userId, userId))).orderBy(desc(crmTaskEvents.createdAt)).limit(50);
}

/** Deletes the task and everything under it. */
export async function deleteTask(env: CloudflareEnv, userId: string, id: string): Promise<void> {
	const db = getDb(env);
	let level = [id];
	const all = new Set(level);
	while (level.length) {
		const children = await db.select({ id: crmTasks.id }).from(crmTasks).where(and(eq(crmTasks.userId, userId), inArray(crmTasks.parentId, level.slice(0, 90))));
		level = children.map((child) => child.id).filter((child) => !all.has(child));
		level.forEach((child) => all.add(child));
	}
	const ids = [...all];
	for (let start = 0; start < ids.length; start += 90) await db.delete(crmTasks).where(and(eq(crmTasks.userId, userId), inArray(crmTasks.id, ids.slice(start, start + 90))));
}
