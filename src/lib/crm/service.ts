import { and, asc, desc, eq, inArray, like, or } from "drizzle-orm";
import { getDb } from "@/db";
import {
	contacts, crmActivities, crmCompanies, crmOpportunities, crmOpportunityContacts, crmPipelines, crmRecords, crmStages, crmTasks,
	meetingSessions, meetings, messages,
} from "@/db/schema";
import { normalizeEmailAddress, splitEmailAddressList } from "@/lib/email/address";
import { newId } from "@/lib/ids";
import { createMeeting } from "@/lib/meetings/service";
import type { Activity, Board, Company, Opportunity, OpportunityCard, OpportunityDetail, Person, Stage } from "./types";

const DEFAULT_STAGES: [string, string, number, Stage["kind"], Stage["role"]][] = [
	["Lead", "#0ea5e9", 10, "open", "lead"],
	["Contactado", "#8b5cf6", 20, "open", "contacted"],
	["Cualificado", "#6366f1", 35, "open", "qualified"],
	["Propuesta", "#f59e0b", 55, "open", "proposal"],
	["Negociación", "#a855f7", 75, "open", "negotiation"],
	["Ganado", "#10b981", 100, "won", null],
	["Perdido", "#94a3b8", 0, "lost", null],
];
/** Where each phase of the first, per-contact CRM lands. */
const OLD_STAGES: Record<string, string> = { lead: "Lead", contacted: "Contactado", proposal: "Propuesta", client: "Ganado", lost: "Perdido" };

const own = <T extends { userId: unknown; id: unknown }>(table: T, userId: string, id: string) => and(eq(table.id as never, id as never), eq(table.userId as never, userId as never));

const parseTags = (value: string): string[] => {
	try { return JSON.parse(value) as string[]; } catch { return []; }
};

const toOpportunity = (row: typeof crmOpportunities.$inferSelect): Opportunity => ({
	id: row.id, pipelineId: row.pipelineId, stageId: row.stageId, companyId: row.companyId, title: row.title,
	amount: row.amount, monthly: row.monthly, currency: row.currency, closeDate: row.closeDate, source: row.source,
	nextStep: row.nextStep, nextDate: row.nextDate, tags: parseTags(row.tags), lostReason: row.lostReason, description: row.description,
	stageChangedAt: row.stageChangedAt.toISOString(), lastActivityAt: row.lastActivityAt.toISOString(), createdAt: row.createdAt.toISOString(),
});

async function record(env: CloudflareEnv, userId: string, opportunityId: string, kind: Activity["kind"], body: string) {
	await getDb(env).insert(crmActivities).values({ id: newId("act"), userId, opportunityId, kind, body: body.slice(0, 5000), createdAt: new Date() });
}

export async function createPipeline(env: CloudflareEnv, userId: string, name: string, id = newId("pip")): Promise<string> {
	const db = getDb(env);
	const existing = await db.select({ id: crmPipelines.id }).from(crmPipelines).where(eq(crmPipelines.userId, userId));
	await db.insert(crmPipelines).values({ id, userId, name: name.trim().slice(0, 120) || "Pipeline", position: existing.length, createdAt: new Date() }).onConflictDoNothing();
	for (const [position, [stage, color, probability, kind, role]] of DEFAULT_STAGES.entries()) {
		await db.insert(crmStages).values({ id: `${id}_${position}`, userId, pipelineId: id, name: stage, color, probability, position, kind, role }).onConflictDoNothing();
	}
	return id;
}

/** The first visit gets a pipeline, and the follow-ups of the earlier CRM become opportunities. The old rows stay. */
async function ensurePipeline(env: CloudflareEnv, userId: string) {
	const db = getDb(env);
	const [found] = await db.select({ id: crmPipelines.id }).from(crmPipelines).where(eq(crmPipelines.userId, userId)).limit(1);
	if (found) return;
	// A fixed id keeps two simultaneous first visits from creating two.
	const pipelineId = await createPipeline(env, userId, "Ventas", `pip_${userId}`);
	const stages = await db.select().from(crmStages).where(eq(crmStages.pipelineId, pipelineId));
	const old = await db.select({ record: crmRecords, email: contacts.email, displayName: contacts.displayName })
		.from(crmRecords).innerJoin(contacts, eq(crmRecords.contactId, contacts.id)).where(eq(crmRecords.userId, userId));
	for (const { record: entry, email, displayName } of old) {
		const stage = stages.find((item) => item.name === OLD_STAGES[entry.stage]) ?? stages[0];
		const id = `opp_${entry.contactId}`;
		const companyId = entry.company ? await findOrCreateCompany(env, userId, entry.company) : null;
		await db.insert(crmOpportunities).values({
			id, userId, pipelineId, stageId: stage.id, companyId, title: (entry.company || displayName || email).slice(0, 200),
			nextStep: entry.nextStep, nextDate: entry.nextDate, tags: "[]", description: entry.notes,
			stageChangedAt: entry.updatedAt, lastActivityAt: entry.updatedAt, createdAt: entry.updatedAt, updatedAt: entry.updatedAt,
		}).onConflictDoNothing();
		await db.insert(crmOpportunityContacts).values({ id: `${id}_c`, userId, opportunityId: id, contactId: entry.contactId }).onConflictDoNothing();
	}
}

export async function findOrCreateCompany(env: CloudflareEnv, userId: string, name: string): Promise<string | null> {
	const clean = name.trim().slice(0, 200);
	if (!clean) return null;
	const db = getDb(env);
	const rows = await db.select({ id: crmCompanies.id, name: crmCompanies.name }).from(crmCompanies).where(eq(crmCompanies.userId, userId));
	const found = rows.find((row) => row.name.toLowerCase() === clean.toLowerCase());
	if (found) return found.id;
	const id = newId("com");
	await db.insert(crmCompanies).values({ id, userId, name: clean, notes: "", createdAt: new Date(), updatedAt: new Date() });
	return id;
}

export async function saveCompany(env: CloudflareEnv, userId: string, id: string, change: Partial<Omit<Company, "id">>): Promise<boolean> {
	const db = getDb(env);
	const [found] = await db.select({ id: crmCompanies.id }).from(crmCompanies).where(own(crmCompanies, userId, id)).limit(1);
	if (!found) return false;
	await db.update(crmCompanies).set({ ...change, updatedAt: new Date() }).where(own(crmCompanies, userId, id));
	return true;
}

/** Everything the board shows. Opportunities carry their company, first contact and pending tasks. */
export async function getBoard(env: CloudflareEnv, userId: string, wanted?: string | null, today = new Date().toISOString().slice(0, 10)): Promise<Board> {
	await ensurePipeline(env, userId);
	const db = getDb(env);
	const pipelines = await db.select({ id: crmPipelines.id, name: crmPipelines.name, position: crmPipelines.position }).from(crmPipelines).where(eq(crmPipelines.userId, userId)).orderBy(asc(crmPipelines.position));
	const pipelineId = pipelines.find((item) => item.id === wanted)?.id ?? pipelines[0].id;
	const stages = await db.select().from(crmStages).where(and(eq(crmStages.userId, userId), eq(crmStages.pipelineId, pipelineId))).orderBy(asc(crmStages.position));
	const rows = await db.select().from(crmOpportunities).where(and(eq(crmOpportunities.userId, userId), eq(crmOpportunities.pipelineId, pipelineId))).orderBy(desc(crmOpportunities.lastActivityAt)).limit(1000);
	const companies = await db.select().from(crmCompanies).where(eq(crmCompanies.userId, userId)).orderBy(asc(crmCompanies.name)).limit(1000);
	const links = await db.select({ opportunityId: crmOpportunityContacts.opportunityId, id: contacts.id, email: contacts.email, displayName: contacts.displayName, lastSeenAt: contacts.lastSeenAt })
		.from(crmOpportunityContacts).innerJoin(contacts, eq(crmOpportunityContacts.contactId, contacts.id)).where(eq(crmOpportunityContacts.userId, userId));
	const open = await db.select({ opportunityId: crmTasks.opportunityId, dueDate: crmTasks.dueDate }).from(crmTasks).where(and(eq(crmTasks.userId, userId), eq(crmTasks.done, false)));
	const opportunities: OpportunityCard[] = rows.map((row) => {
		const people = links.filter((link) => link.opportunityId === row.id);
		const tasks = open.filter((task) => task.opportunityId === row.id);
		// Mail with a linked contact counts as activity too.
		const lastMail = Math.max(0, ...people.map((person) => person.lastSeenAt?.getTime() ?? 0));
		const first = people[0];
		return {
			...toOpportunity(row),
			lastActivityAt: new Date(Math.max(row.lastActivityAt.getTime(), lastMail)).toISOString(),
			companyName: companies.find((company) => company.id === row.companyId)?.name ?? null,
			contact: first ? { id: first.id, email: first.email, displayName: first.displayName } : null,
			openTasks: tasks.length,
			overdueTasks: tasks.filter((task) => task.dueDate && task.dueDate < today).length,
		};
	});
	return { pipelines, stages: stages as Stage[], pipelineId, opportunities, companies };
}

export type OpportunityChange = Partial<{
	title: string; stageId: string; amount: number; monthly: number; currency: string; closeDate: string | null; source: string;
	nextStep: string; nextDate: string | null; tags: string[]; lostReason: string; description: string; companyName: string;
}>;

async function ownStage(env: CloudflareEnv, userId: string, stageId: string) {
	const [stage] = await getDb(env).select().from(crmStages).where(own(crmStages, userId, stageId)).limit(1);
	return stage ?? null;
}

export async function createOpportunity(env: CloudflareEnv, userId: string, input: { title: string; pipelineId?: string | null; stageId?: string | null; companyName?: string; contactId?: string | null; amount?: number }): Promise<string | null> {
	await ensurePipeline(env, userId);
	const db = getDb(env);
	const title = input.title.trim().slice(0, 200);
	if (!title) return null;
	let stage = input.stageId ? await ownStage(env, userId, input.stageId) : null;
	if (!stage) {
		const [first] = await db.select().from(crmStages)
			.where(and(eq(crmStages.userId, userId), input.pipelineId ? eq(crmStages.pipelineId, input.pipelineId) : undefined))
			.orderBy(asc(crmStages.position)).limit(1);
		stage = first ?? null;
	}
	if (!stage) return null;
	const id = newId("opp");
	const now = new Date();
	await db.insert(crmOpportunities).values({
		id, userId, pipelineId: stage.pipelineId, stageId: stage.id, title, amount: input.amount ?? 0, tags: "[]", description: "",
		companyId: await findOrCreateCompany(env, userId, input.companyName ?? ""),
		stageChangedAt: now, lastActivityAt: now, createdAt: now, updatedAt: now,
	});
	if (input.contactId) await linkContact(env, userId, id, input.contactId);
	await record(env, userId, id, "created", stage.name);
	return id;
}

async function ownOpportunity(env: CloudflareEnv, userId: string, id: string) {
	const [row] = await getDb(env).select().from(crmOpportunities).where(own(crmOpportunities, userId, id)).limit(1);
	return row ?? null;
}

export async function updateOpportunity(env: CloudflareEnv, userId: string, id: string, change: OpportunityChange): Promise<boolean> {
	const row = await ownOpportunity(env, userId, id);
	if (!row) return false;
	const { stageId, tags, companyName, ...fields } = change;
	const now = new Date();
	const values: Partial<typeof crmOpportunities.$inferInsert> = { ...fields, updatedAt: now, lastActivityAt: now };
	if (fields.title !== undefined && !fields.title.trim()) delete values.title;
	if (tags) values.tags = JSON.stringify([...new Set(tags.map((tag) => tag.trim()).filter(Boolean))].slice(0, 20));
	if (companyName !== undefined) values.companyId = await findOrCreateCompany(env, userId, companyName);
	let moved: string | null = null;
	if (stageId && stageId !== row.stageId) {
		const stage = await ownStage(env, userId, stageId);
		if (!stage || stage.pipelineId !== row.pipelineId) return false;
		const before = await ownStage(env, userId, row.stageId);
		values.stageId = stage.id;
		values.stageChangedAt = now;
		moved = `${before?.name ?? "—"} → ${stage.name}`;
	}
	await getDb(env).update(crmOpportunities).set(values).where(own(crmOpportunities, userId, id));
	if (moved) await record(env, userId, id, "stage", moved);
	const money = (cents: number) => (cents / 100).toLocaleString("es-ES");
	if (fields.amount !== undefined && fields.amount !== row.amount) await record(env, userId, id, "amount", `Importe: ${money(row.amount)} → ${money(fields.amount)}`);
	if (fields.monthly !== undefined && fields.monthly !== row.monthly) await record(env, userId, id, "amount", `Cuota mensual: ${money(row.monthly)} → ${money(fields.monthly)}`);
	return true;
}

export async function deleteOpportunity(env: CloudflareEnv, userId: string, id: string): Promise<void> {
	await getDb(env).delete(crmOpportunities).where(own(crmOpportunities, userId, id));
}

export async function linkContact(env: CloudflareEnv, userId: string, opportunityId: string, contactId: string): Promise<boolean> {
	const db = getDb(env);
	const [contact] = await db.select({ id: contacts.id }).from(contacts).where(own(contacts, userId, contactId)).limit(1);
	if (!contact || !(await ownOpportunity(env, userId, opportunityId))) return false;
	await db.insert(crmOpportunityContacts).values({ id: newId("ocn"), userId, opportunityId, contactId }).onConflictDoNothing();
	return true;
}

/** Adds the contact with this address, creating it when it is new. */
export async function linkContactByEmail(env: CloudflareEnv, userId: string, opportunityId: string, address: string): Promise<boolean> {
	const email = normalizeEmailAddress(address);
	if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return false;
	const db = getDb(env);
	let [contact] = await db.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.userId, userId), eq(contacts.email, email))).limit(1);
	if (!contact) {
		const id = `${userId}:${email}`;
		await db.insert(contacts).values({ id, userId, email, source: "manual" }).onConflictDoNothing();
		contact = { id };
	}
	return linkContact(env, userId, opportunityId, contact.id);
}

export async function unlinkContact(env: CloudflareEnv, userId: string, opportunityId: string, contactId: string): Promise<void> {
	await getDb(env).delete(crmOpportunityContacts).where(and(eq(crmOpportunityContacts.userId, userId), eq(crmOpportunityContacts.opportunityId, opportunityId), eq(crmOpportunityContacts.contactId, contactId)));
}

export async function addActivity(env: CloudflareEnv, userId: string, opportunityId: string, kind: "note" | "call", body: string): Promise<boolean> {
	if (!body.trim() || !(await ownOpportunity(env, userId, opportunityId))) return false;
	await record(env, userId, opportunityId, kind, body.trim());
	await getDb(env).update(crmOpportunities).set({ lastActivityAt: new Date() }).where(own(crmOpportunities, userId, opportunityId));
	return true;
}

/** A video room that belongs to the opportunity. */
export async function createOpportunityMeeting(env: CloudflareEnv, userId: string, opportunityId: string): Promise<string | null> {
	const row = await ownOpportunity(env, userId, opportunityId);
	if (!row) return null;
	const meeting = await createMeeting(env, userId, { title: row.title.slice(0, 150), language: "es" });
	await getDb(env).update(meetings).set({ opportunityId }).where(own(meetings, userId, meeting.id));
	await record(env, userId, opportunityId, "meeting", meeting.title);
	return meeting.id;
}

/** The latest mail with any of these people, from the user's own messages only. */
async function mailWith(env: CloudflareEnv, userId: string, people: Person[]): Promise<OpportunityDetail["emails"]> {
	if (!people.length) return [];
	const db = getDb(env);
	// D1 refuses LIKE patterns over 50 bytes, so a long address is searched by its start and checked here.
	const matches = people.slice(0, 10).flatMap((person) => {
		const pattern = `%${person.email.slice(0, 40)}%`;
		return [like(messages.fromAddr, pattern), like(messages.toAddr, pattern)];
	});
	const found = await db.select({ id: messages.id, subject: messages.subject, direction: messages.direction, fromAddr: messages.fromAddr, toAddr: messages.toAddr, createdAt: messages.createdAt })
		.from(messages).where(and(eq(messages.userId, userId), or(...matches))).orderBy(desc(messages.createdAt)).limit(150);
	return found.flatMap((row) => {
		const addresses = [row.fromAddr, ...splitEmailAddressList(row.toAddr)].map(normalizeEmailAddress);
		const person = people.find((item) => addresses.includes(item.email));
		return person ? [{ id: row.id, subject: row.subject, direction: row.direction, createdAt: row.createdAt.toISOString(), with: person.email }] : [];
	}).slice(0, 50);
}

export async function getOpportunity(env: CloudflareEnv, userId: string, id: string): Promise<OpportunityDetail | null> {
	const row = await ownOpportunity(env, userId, id);
	if (!row) return null;
	const db = getDb(env);
	const people = await db.select({ id: contacts.id, email: contacts.email, displayName: contacts.displayName })
		.from(crmOpportunityContacts).innerJoin(contacts, eq(crmOpportunityContacts.contactId, contacts.id))
		.where(and(eq(crmOpportunityContacts.userId, userId), eq(crmOpportunityContacts.opportunityId, id)));
	const [company] = row.companyId ? await db.select().from(crmCompanies).where(own(crmCompanies, userId, row.companyId)).limit(1) : [];
	const activities = await db.select().from(crmActivities).where(and(eq(crmActivities.userId, userId), eq(crmActivities.opportunityId, id))).orderBy(desc(crmActivities.createdAt)).limit(100);
	const rooms = await db.select().from(meetings).where(and(eq(meetings.userId, userId), eq(meetings.opportunityId, id))).orderBy(desc(meetings.createdAt)).limit(30);
	const calls = rooms.length
		? await db.select({ meetingId: meetingSessions.meetingId, summary: meetingSessions.summary }).from(meetingSessions).where(inArray(meetingSessions.meetingId, rooms.map((room) => room.id))).orderBy(desc(meetingSessions.startedAt))
		: [];
	return {
		opportunity: toOpportunity(row),
		contacts: people,
		company: company ?? null,
		activities: activities.map((item) => ({ id: item.id, kind: item.kind as Activity["kind"], body: item.body, createdAt: item.createdAt.toISOString() })),
		emails: await mailWith(env, userId, people),
		meetings: rooms.map((room) => ({ id: room.id, title: room.title, createdAt: room.createdAt.toISOString(), summary: calls.find((call) => call.meetingId === room.id && call.summary)?.summary?.slice(0, 600) ?? null })),
	};
}

export type StageInput = { id?: string; name: string; color: string; probability: number; kind: Stage["kind"] };

/** Renames the pipeline and saves its stages in the order given. A stage with opportunities cannot be removed. */
export async function savePipeline(env: CloudflareEnv, userId: string, id: string, input: { name: string; stages: StageInput[] }): Promise<"ok" | "missing" | "in_use"> {
	const db = getDb(env);
	const [pipeline] = await db.select({ id: crmPipelines.id }).from(crmPipelines).where(own(crmPipelines, userId, id)).limit(1);
	if (!pipeline || !input.stages.length) return "missing";
	const current = await db.select().from(crmStages).where(and(eq(crmStages.userId, userId), eq(crmStages.pipelineId, id)));
	const removed = current.filter((stage) => !input.stages.some((item) => item.id === stage.id)).map((stage) => stage.id);
	if (removed.length) {
		const used = await db.select({ stageId: crmOpportunities.stageId }).from(crmOpportunities).where(and(eq(crmOpportunities.userId, userId), eq(crmOpportunities.pipelineId, id)));
		if (used.some((row) => removed.includes(row.stageId))) return "in_use";
	}
	await db.update(crmPipelines).set({ name: input.name.trim().slice(0, 120) || "Pipeline" }).where(own(crmPipelines, userId, id));
	for (const stageId of removed) await db.delete(crmStages).where(own(crmStages, userId, stageId));
	for (const [position, stage] of input.stages.entries()) {
		const values = { name: stage.name.trim().slice(0, 120) || "Etapa", color: stage.color, probability: stage.probability, kind: stage.kind, position };
		if (stage.id && current.some((item) => item.id === stage.id)) await db.update(crmStages).set(values).where(own(crmStages, userId, stage.id));
		else await db.insert(crmStages).values({ id: newId("stg"), userId, pipelineId: id, ...values });
	}
	return "ok";
}

export async function getContactActivity(env: CloudflareEnv, userId: string, contactId: string) {
	const [person] = await getDb(env).select({ id: contacts.id, email: contacts.email, displayName: contacts.displayName }).from(contacts).where(own(contacts, userId, contactId)).limit(1);
	if (!person) return null;
	return { opportunities: await listOpportunities(env, userId, person.id), emails: (await mailWith(env, userId, [person])).slice(0, 20) };
}

/** Short list to link things to an opportunity. */
export async function listOpportunities(env: CloudflareEnv, userId: string, contactId?: string | null) {
	await ensurePipeline(env, userId);
	const db = getDb(env);
	const mine = contactId
		? inArray(crmOpportunities.id, db.select({ id: crmOpportunityContacts.opportunityId }).from(crmOpportunityContacts).where(and(eq(crmOpportunityContacts.userId, userId), eq(crmOpportunityContacts.contactId, contactId))))
		: undefined;
	return db.select({ id: crmOpportunities.id, title: crmOpportunities.title, stage: crmStages.name, color: crmStages.color, amount: crmOpportunities.amount, monthly: crmOpportunities.monthly })
		.from(crmOpportunities).innerJoin(crmStages, eq(crmOpportunities.stageId, crmStages.id))
		.where(and(eq(crmOpportunities.userId, userId), mine)).orderBy(desc(crmOpportunities.lastActivityAt)).limit(300);
}
