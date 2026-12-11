import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { crmOpportunities, crmRoomEvents, crmRooms, crmStages, driveItems, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { createTask } from "@/lib/tasks/service";
import { addActivity, updateOpportunity } from "./service";
import { roomScore, type RoomEvent } from "./score";

type Room = typeof crmRooms.$inferSelect;
export type RoomInput = { title: string; message?: string; files: string[]; callOnOpen?: boolean; stageOnOpen?: string | null; stageOnAccept?: string | null; days?: number | null };

const fileIds = (room: { files: string }): string[] => {
	try { return (JSON.parse(room.files) as unknown[]).filter((item): item is string => typeof item === "string"); } catch { return []; }
};

/** The user's own Drive files that can go into a room. */
export async function ownFiles(env: CloudflareEnv, userId: string, ids?: string[]) {
	if (ids && !ids.length) return [];
	return getDb(env).select().from(driveItems)
		.where(and(eq(driveItems.ownerId, userId), eq(driveItems.kind, "file"), isNull(driveItems.trashedAt), isNull(driveItems.uploadId), ids ? inArray(driveItems.id, ids.slice(0, 20)) : undefined))
		.orderBy(desc(driveItems.updatedAt)).limit(200);
}

async function stagesOf(env: CloudflareEnv, userId: string, opportunityId: string) {
	const db = getDb(env);
	const [deal] = await db.select({ pipelineId: crmOpportunities.pipelineId }).from(crmOpportunities).where(and(eq(crmOpportunities.id, opportunityId), eq(crmOpportunities.userId, userId))).limit(1);
	return deal ? db.select({ id: crmStages.id, name: crmStages.name }).from(crmStages).where(eq(crmStages.pipelineId, deal.pipelineId)).orderBy(crmStages.position) : null;
}

export async function createRoom(env: CloudflareEnv, userId: string, opportunityId: string, input: RoomInput): Promise<string | null> {
	const stages = await stagesOf(env, userId, opportunityId);
	if (!stages || !input.title.trim()) return null;
	const files = (await ownFiles(env, userId, input.files)).map((file) => file.id);
	const stage = (value: string | null | undefined) => (stages.some((item) => item.id === value) ? value! : null);
	const token = `${newId()}${newId()}`.replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
	await getDb(env).insert(crmRooms).values({
		id: newId("room"), userId, opportunityId, token, title: input.title.trim().slice(0, 200), message: (input.message ?? "").slice(0, 4000),
		files: JSON.stringify(input.files.filter((id) => files.includes(id))), callOnOpen: input.callOnOpen ?? true, stageOnOpen: stage(input.stageOnOpen), stageOnAccept: stage(input.stageOnAccept),
		expiresAt: input.days ? new Date(Date.now() + input.days * 86_400_000) : null,
	});
	await addActivity(env, userId, opportunityId, "note", `Propuesta publicada: ${input.title.trim()}`);
	return token;
}

export async function closeRoom(env: CloudflareEnv, userId: string, roomId: string): Promise<void> {
	await getDb(env).update(crmRooms).set({ status: "closed" }).where(and(eq(crmRooms.id, roomId), eq(crmRooms.userId, userId)));
}

export async function listRooms(env: CloudflareEnv, userId: string, opportunityId: string) {
	const db = getDb(env);
	const rooms = await db.select().from(crmRooms).where(and(eq(crmRooms.userId, userId), eq(crmRooms.opportunityId, opportunityId))).orderBy(desc(crmRooms.createdAt)).limit(20);
	const events = rooms.length ? await db.select().from(crmRoomEvents).where(inArray(crmRoomEvents.roomId, rooms.map((room) => room.id))).orderBy(desc(crmRoomEvents.createdAt)).limit(500) : [];
	const names = new Map((await ownFiles(env, userId, [...new Set(rooms.flatMap(fileIds))])).map((file) => [file.id, file.name]));
	return rooms.map((room) => {
		const mine = events.filter((event) => event.roomId === room.id);
		return {
			id: room.id, title: room.title, token: room.token, status: room.status, acceptedBy: room.acceptedBy, expiresAt: room.expiresAt?.toISOString() ?? null, createdAt: room.createdAt.toISOString(),
			score: roomScore(mine), views: mine.filter((event) => event.kind === "view").length,
			events: mine.slice(0, 15).map((event) => ({ id: event.id, kind: event.kind, file: names.get(event.fileId) ?? null, at: event.createdAt.toISOString() })),
		};
	});
}

/** A room anyone holding the link may see: not closed, not expired. */
async function liveRoom(env: CloudflareEnv, token: string): Promise<Room | null> {
	if (!/^[A-Za-z0-9]{16,64}$/.test(token)) return null;
	const [room] = await getDb(env).select().from(crmRooms).where(eq(crmRooms.token, token)).limit(1);
	if (!room || room.status === "closed" || (room.expiresAt && room.expiresAt < new Date())) return null;
	const [owner] = await getDb(env).select({ disabled: users.disabled }).from(users).where(eq(users.id, room.userId)).limit(1);
	return owner && !owner.disabled ? room : null;
}

export async function publicRoom(env: CloudflareEnv, token: string) {
	const room = await liveRoom(env, token);
	if (!room) return null;
	const [owner] = await getDb(env).select({ name: users.name, email: users.email, booking: users.bookingUsername }).from(users).where(eq(users.id, room.userId)).limit(1);
	const found = await ownFiles(env, room.userId, fileIds(room));
	const files = fileIds(room).flatMap((id) => found.filter((file) => file.id === id)).map((file) => ({ id: file.id, name: file.name, size: file.size, contentType: file.contentType }));
	return { title: room.title, message: room.message, accepted: room.status === "accepted", sender: owner.name, email: owner.email, booking: owner.booking, files };
}

/** One file of a live room, and only of that room. */
export async function roomFile(env: CloudflareEnv, token: string, fileId: string) {
	const room = await liveRoom(env, token);
	if (!room || !fileIds(room).includes(fileId)) return null;
	return (await ownFiles(env, room.userId, [fileId]))[0] ?? null;
}

const REPEAT_MS = 30 * 60_000;

/**
 * What a visitor did. The first visit of the day is noted on the opportunity, and the first ever creates the call
 * task and moves the stage, as the room was set up. Accepting happens once.
 */
export async function recordRoomEvent(env: CloudflareEnv, token: string, input: { kind: RoomEvent["kind"]; fileId?: string; visitor: string; name?: string }): Promise<boolean> {
	const room = await liveRoom(env, token);
	if (!room) return false;
	const db = getDb(env);
	const fileId = input.fileId && fileIds(room).includes(input.fileId) ? input.fileId : "";
	const events = await db.select().from(crmRoomEvents).where(eq(crmRoomEvents.roomId, room.id)).orderBy(desc(crmRoomEvents.createdAt)).limit(500);
	// A link left open or reloaded does not inflate the score, and a stranger cannot fill the table.
	if (events.length >= 500 || events.some((event) => event.kind === input.kind && event.fileId === fileId && event.visitor === input.visitor && Date.now() - event.createdAt.getTime() < REPEAT_MS)) return true;
	if (input.kind === "accept") {
		const name = (input.name ?? "").trim().slice(0, 120);
		if (!name || room.status !== "open") return false;
		await db.update(crmRooms).set({ status: "accepted", acceptedBy: name }).where(and(eq(crmRooms.id, room.id), eq(crmRooms.status, "open")));
	}
	await db.insert(crmRoomEvents).values({ id: newId("rev"), roomId: room.id, userId: room.userId, kind: input.kind, fileId, visitor: input.visitor });
	const today = new Date().toISOString().slice(0, 10);
	if (input.kind === "accept") {
		await addActivity(env, room.userId, room.opportunityId, "note", `✅ ${input.name!.trim().slice(0, 120)} ha aceptado la propuesta «${room.title}»`);
		await createTask(env, room.userId, { title: `Propuesta aceptada: cerrar «${room.title}»`, dueDate: today, opportunityId: room.opportunityId, priority: "high" });
		if (room.stageOnAccept) await updateOpportunity(env, room.userId, room.opportunityId, { stageId: room.stageOnAccept });
		return true;
	}
	if (input.kind === "view" && !events.some((event) => event.createdAt.toISOString().slice(0, 10) === today)) {
		await addActivity(env, room.userId, room.opportunityId, "note", `👀 Han abierto la propuesta «${room.title}»`);
	}
	if (input.kind === "view" && !events.length) {
		if (room.callOnOpen) await createTask(env, room.userId, { title: `Llamar: han abierto «${room.title}»`, dueDate: today, opportunityId: room.opportunityId, priority: "high" });
		if (room.stageOnOpen) await updateOpportunity(env, room.userId, room.opportunityId, { stageId: room.stageOnOpen });
	}
	return true;
}
