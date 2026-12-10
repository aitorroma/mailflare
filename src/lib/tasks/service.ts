import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { contacts, crmOpportunities, crmTasks, meetings } from "@/db/schema";
import { newId } from "@/lib/ids";

export type TaskInput = { title: string; dueDate?: string | null; contactId?: string | null; meetingId?: string | null; opportunityId?: string | null; priority?: "low" | "normal" | "high"; messageId?: string | null };

export async function listTasks(env: CloudflareEnv, userId: string, contactId?: string | null, opportunityId?: string | null) {
	const rows = await getDb(env)
		.select({ task: crmTasks, email: contacts.email, displayName: contacts.displayName, meetingTitle: meetings.title, opportunityTitle: crmOpportunities.title })
		.from(crmTasks)
		.leftJoin(contacts, eq(crmTasks.contactId, contacts.id))
		.leftJoin(meetings, eq(crmTasks.meetingId, meetings.id))
		.leftJoin(crmOpportunities, eq(crmTasks.opportunityId, crmOpportunities.id))
		.where(and(eq(crmTasks.userId, userId), contactId ? eq(crmTasks.contactId, contactId) : undefined, opportunityId ? eq(crmTasks.opportunityId, opportunityId) : undefined))
		.orderBy(asc(crmTasks.done), asc(crmTasks.dueDate), desc(crmTasks.createdAt))
		.limit(500);
	return rows.map(({ task, ...extra }) => ({ ...task, ...extra }));
}

/** A contact or meeting that is not the user's own is not linked. */
export async function createTask(env: CloudflareEnv, userId: string, input: TaskInput): Promise<string | null> {
	const title = input.title.trim().slice(0, 500);
	if (!title) return null;
	const db = getDb(env);
	const [contact] = input.contactId ? await db.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.id, input.contactId), eq(contacts.userId, userId))).limit(1) : [];
	const [meeting] = input.meetingId ? await db.select({ id: meetings.id }).from(meetings).where(and(eq(meetings.id, input.meetingId), eq(meetings.userId, userId))).limit(1) : [];
	const [deal] = input.opportunityId ? await db.select({ id: crmOpportunities.id }).from(crmOpportunities).where(and(eq(crmOpportunities.id, input.opportunityId), eq(crmOpportunities.userId, userId))).limit(1) : [];
	// Sending the same action of a meeting twice does not repeat it.
	if (meeting) {
		const [existing] = await db.select({ id: crmTasks.id }).from(crmTasks).where(and(eq(crmTasks.userId, userId), eq(crmTasks.meetingId, meeting.id), eq(crmTasks.title, title))).limit(1);
		if (existing) return existing.id;
	}
	const id = newId("tsk");
	await db.insert(crmTasks).values({ id, userId, title, dueDate: input.dueDate || null, contactId: contact?.id ?? null, meetingId: meeting?.id ?? null, opportunityId: deal?.id ?? null, priority: input.priority ?? "normal", messageId: input.messageId ?? null });
	return id;
}

export async function updateTask(env: CloudflareEnv, userId: string, id: string, change: { done?: boolean; dueDate?: string | null }): Promise<void> {
	if (change.done === undefined && change.dueDate === undefined) return;
	await getDb(env).update(crmTasks).set(change).where(and(eq(crmTasks.id, id), eq(crmTasks.userId, userId)));
}

export async function deleteTask(env: CloudflareEnv, userId: string, id: string): Promise<void> {
	await getDb(env).delete(crmTasks).where(and(eq(crmTasks.id, id), eq(crmTasks.userId, userId)));
}
