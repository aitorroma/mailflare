import { parseChat } from "./chat-utils";
import { and, desc, eq, inArray, or, sql, gt } from "drizzle-orm";
import { customAlphabet } from "nanoid";
import { getDb } from "@/db";
import { meetings, meetingSessions, meetingSettings } from "@/db/schema";
import { newId } from "@/lib/ids";
import {
	addProviderParticipant, closeProviderMeeting, createProviderMeeting, fetchProviderSummary, fetchProviderChat, fetchProviderTranscript,
	listProviderParticipantNames, listProviderSessions, meetingsConfigured, renameProviderMeeting,
} from "./realtimekit";
import { canSummarize, summarizeTranscript } from "./summary";
import { parseTranscript, type TranscriptLine } from "./transcript-utils";

type MeetingRow = typeof meetings.$inferSelect;

/** Unambiguous lowercase code: it is typed and read aloud, and it is the only secret in the invite link. */
const newCode = customAlphabet("abcdefghijkmnpqrstuvwxyz23456789", 20);
export const MEETING_CODE_PATTERN = /^[a-z2-9]{20}$/;
export const MAX_MEETING_JOINS = 300;
/** How long after the last person joined the cron keeps asking for the transcript. */
const SYNC_WINDOW_MS = 24 * 60 * 60 * 1000;

export const meetingPath = (code: string) => `/meet/${code}`;

function view(row: MeetingRow) {
	return { id: row.id, title: row.title, language: row.language, closed: row.closed, path: meetingPath(row.code), createdAt: row.createdAt, lastJoinedAt: row.lastJoinedAt };
}

export async function createMeeting(env: CloudflareEnv, userId: string, input: { title: string; language?: string | null }) {
	const title = input.title.trim().slice(0, 150);
	if (!title) throw new Error("A meeting needs a title");
	const language = input.language || null;
	const provider = await createProviderMeeting(env, title, language, !(await canSummarize(env)));
	const [row] = await getDb(env).insert(meetings)
		.values({ id: newId("mtg"), userId, title, code: newCode(), providerMeetingId: provider.id, language, createdAt: new Date() })
		.returning();
	return view(row);
}

export async function listMeetings(env: CloudflareEnv, userId: string, options: { query?: string; limit?: number } = {}) {
	const db = getDb(env);
	const query = options.query?.trim().toLowerCase();
	const like = query ? `%${query.replace(/[\\%_]/g, "\\$&")}%` : null;
	// A search looks in titles and in what was said or summarised.
	const matches = like
		? or(
			sql`lower(${meetings.title}) like ${like} escape '\\'`,
			inArray(meetings.id, db.select({ id: meetingSessions.meetingId }).from(meetingSessions)
				.where(or(sql`lower(${meetingSessions.transcript}) like ${like} escape '\\'`, sql`lower(${meetingSessions.summary}) like ${like} escape '\\'`))),
		)
		: undefined;
	const rows = await db.select().from(meetings).where(and(eq(meetings.userId, userId), matches))
		.orderBy(desc(meetings.createdAt)).limit(Math.min(Math.max(options.limit ?? 50, 1), 100));
	// Each room is shown with its latest call. D1 binds at most 100 values per statement.
	const latest = new Map<string, { startedAt: Date | null; endedAt: Date | null; participants: string }>();
	for (let from = 0; from < rows.length; from += 90) {
		const calls = await db.select({ meetingId: meetingSessions.meetingId, startedAt: meetingSessions.startedAt, endedAt: meetingSessions.endedAt, participants: meetingSessions.participants })
			.from(meetingSessions).where(inArray(meetingSessions.meetingId, rows.slice(from, from + 90).map((row) => row.id))).orderBy(desc(meetingSessions.startedAt));
		for (const call of calls) if (!latest.has(call.meetingId)) latest.set(call.meetingId, call);
	}
	return rows.map((row) => {
		const call = latest.get(row.id);
		return {
			...view(row),
			status: row.closed ? "archived" as const : !call ? "idle" as const : call.endedAt ? "ended" as const : "live" as const,
			startedAt: call?.startedAt ?? null,
			endedAt: call?.endedAt ?? null,
			participants: call ? parseList<string>(call.participants).length : 0,
		};
	}).sort((a, b) => (b.startedAt ?? b.createdAt).getTime() - (a.startedAt ?? a.createdAt).getTime());
}

async function ownMeeting(env: CloudflareEnv, userId: string, id: string) {
	const [row] = await getDb(env).select().from(meetings).where(and(eq(meetings.id, id), eq(meetings.userId, userId))).limit(1);
	return row ?? null;
}

const parseList = <T>(value: string | null): T[] => {
	try { return value ? (JSON.parse(value) as T[]) : []; } catch { return []; }
};

export async function getMeeting(env: CloudflareEnv, userId: string, id: string, options: { refresh?: boolean } = {}) {
	const row = await ownMeeting(env, userId, id);
	if (!row) return null;
	// A failed refresh still shows what is already stored.
	if (options.refresh && meetingsConfigured(env)) await syncMeeting(env, row).catch((error) => console.warn("Meeting refresh failed", error));
	const sessions = await getDb(env).select().from(meetingSessions).where(eq(meetingSessions.meetingId, row.id)).orderBy(desc(meetingSessions.startedAt)).limit(30);
	return {
		...view(row),
		sessions: sessions.map((session) => ({
			id: session.id,
			startedAt: session.startedAt,
			endedAt: session.endedAt,
			participants: parseList<string>(session.participants),
			transcript: session.transcript === null ? null : parseList<TranscriptLine>(session.transcript),
			summary: session.summary,
			chat: parseChat(session.chat),
			tasksDone: parseList<string>(session.tasksDone),
		})),
	};
}

export async function renameMeeting(env: CloudflareEnv, userId: string, id: string, title: string): Promise<boolean> {
	const row = await ownMeeting(env, userId, id);
	if (!row) return false;
	const name = title.trim().slice(0, 150);
	if (!name) throw new Error("A meeting needs a title");
	await getDb(env).update(meetings).set({ title: name }).where(eq(meetings.id, row.id));
	// The call screen shows RealtimeKit's copy; the room keeps working if updating it fails.
	await renameProviderMeeting(env, row.providerMeetingId, name).catch((error) => console.warn("Renaming at RealtimeKit failed", error));
	return true;
}

export async function closeMeeting(env: CloudflareEnv, userId: string, id: string): Promise<boolean> {
	const row = await ownMeeting(env, userId, id);
	if (!row) return false;
	await getDb(env).update(meetings).set({ closed: true }).where(eq(meetings.id, row.id));
	await closeProviderMeeting(env, row.providerMeetingId);
	return true;
}

export async function deleteMeeting(env: CloudflareEnv, userId: string, id: string): Promise<boolean> {
	const row = await ownMeeting(env, userId, id);
	if (!row) return false;
	if (!row.closed) await closeProviderMeeting(env, row.providerMeetingId).catch((error) => console.warn("Closing a deleted meeting failed", error));
	const db = getDb(env);
	await db.delete(meetingSessions).where(eq(meetingSessions.meetingId, row.id));
	await db.delete(meetings).where(eq(meetings.id, row.id));
	return true;
}

export async function findMeetingByCode(env: CloudflareEnv, code: string) {
	if (!MEETING_CODE_PATTERN.test(code)) return null;
	const [row] = await getDb(env).select().from(meetings).where(eq(meetings.code, code)).limit(1);
	return row ?? null;
}

/** A participant token for the browser. The owner of the room joins as host, anyone with the link as guest. */
export async function joinMeeting(env: CloudflareEnv, row: MeetingRow, input: { name: string; userId: string | null }) {
	const host = input.userId === row.userId;
	const participant = await addProviderParticipant(env, row.providerMeetingId, {
		name: input.name.trim().slice(0, 80) || "Guest",
		participantId: input.userId ?? newId("guest"),
		host,
	});
	await getDb(env).update(meetings).set({ joinCount: sql`${meetings.joinCount} + 1`, lastJoinedAt: new Date() }).where(eq(meetings.id, row.id));
	return { authToken: participant.token, host };
}

export async function getSummarySettings(env: CloudflareEnv, userId: string): Promise<{ model: string | null; prompt: string | null }> {
	const [row] = await getDb(env).select().from(meetingSettings).where(eq(meetingSettings.userId, userId)).limit(1);
	return { model: row?.model ?? null, prompt: row?.prompt ?? null };
}

export async function saveSummarySettings(env: CloudflareEnv, userId: string, input: { model: string | null; prompt: string | null }) {
	const values = { model: input.model?.trim() || null, prompt: input.prompt?.trim().slice(0, 6000) || null };
	await getDb(env).insert(meetingSettings).values({ userId, ...values }).onConflictDoUpdate({ target: meetingSettings.userId, set: values });
}

/** Writes one call's summary again, with the current model and prompt. The old one stays if this fails. */
export async function rewriteSummary(env: CloudflareEnv, userId: string, meetingId: string, sessionId: string): Promise<string | null> {
	const row = await ownMeeting(env, userId, meetingId);
	if (!row) return null;
	const db = getDb(env);
	const [session] = await db.select().from(meetingSessions).where(and(eq(meetingSessions.id, sessionId), eq(meetingSessions.meetingId, row.id))).limit(1);
	const lines = parseList<TranscriptLine>(session?.transcript ?? null);
	const chat = parseChat(session?.chat ?? null);
	if (!lines.length && !chat.length) return null;
	const written = await summarizeTranscript(env, lines, row.language, await getSummarySettings(env, userId), chat);
	if (!written) throw new Error("The AI returned no summary");
	await db.update(meetingSessions).set({ summary: written.slice(0, 50_000) }).where(eq(meetingSessions.id, sessionId));
	return written;
}

export async function setTaskDone(env: CloudflareEnv, userId: string, meetingId: string, sessionId: string, task: string, done: boolean): Promise<boolean> {
	const row = await ownMeeting(env, userId, meetingId);
	if (!row) return false;
	const db = getDb(env);
	const [session] = await db.select().from(meetingSessions).where(and(eq(meetingSessions.id, sessionId), eq(meetingSessions.meetingId, row.id))).limit(1);
	if (!session) return false;
	const ticked = new Set(parseList<string>(session.tasksDone));
	if (done) ticked.add(task);
	else ticked.delete(task);
	await db.update(meetingSessions).set({ tasksDone: JSON.stringify([...ticked].slice(-200)) }).where(eq(meetingSessions.id, session.id));
	return true;
}

/** Copies the room's calls, and any transcript and summary that are ready, into the database. */
export async function syncMeeting(env: CloudflareEnv, row: MeetingRow): Promise<void> {
	const db = getDb(env);
	const known = new Map((await db.select().from(meetingSessions).where(eq(meetingSessions.meetingId, row.id))).map((s) => [s.id, s]));
	for (const session of await listProviderSessions(env, row.providerMeetingId)) {
		const saved = known.get(session.id);
		if (saved?.endedAt && saved.transcript !== null && saved.summary !== null && saved.chat !== null) continue;
		const endedAt = session.status === "LIVE" || !session.ended_at ? null : new Date(session.ended_at);
		const names = await listProviderParticipantNames(env, session.id).catch(() => null);
		let transcript = saved?.transcript ?? null;
		let summary = saved?.summary ?? null;
		if (endedAt && transcript === null) {
			const source = await fetchProviderTranscript(env, session.id);
			if (source !== null) transcript = JSON.stringify(parseTranscript(source));
		}
		let chat = saved?.chat ?? null;
		if (endedAt && chat === null) chat = (await fetchProviderChat(env, session.id))?.slice(0, 400_000) ?? null;
		if (endedAt && summary === null) {
			// RealtimeKit's own summary is the fallback where no AI is configured.
			const own = await canSummarize(env);
			const written = !own ? await fetchProviderSummary(env, session.id)
				: transcript === null ? null : await summarizeTranscript(env, parseList<TranscriptLine>(transcript), row.language, await getSummarySettings(env, row.userId), parseChat(chat)).catch((error) => { console.warn("Meeting summary failed", error); return null; });
			summary = written?.slice(0, 50_000) ?? (own && transcript === "[]" ? "" : null);
		}
		const values = {
			startedAt: session.started_at ? new Date(session.started_at) : null,
			endedAt,
			participants: names ? JSON.stringify(names) : saved?.participants ?? "[]",
			transcript,
			chat,
			summary,
		};
		if (saved) await db.update(meetingSessions).set(values).where(eq(meetingSessions.id, session.id));
		else await db.insert(meetingSessions).values({ id: session.id, meetingId: row.id, ...values }).onConflictDoNothing();
	}
}

/** Cron: rooms used in the last day. RealtimeKit keeps results for a week, so this has ample margin. */
export async function runMeetingSync(env: CloudflareEnv, now: Date): Promise<void> {
	if (!meetingsConfigured(env)) return;
	const db = getDb(env);
	const recent = await db.select().from(meetings).where(gt(meetings.lastJoinedAt, new Date(now.getTime() - SYNC_WINDOW_MS)))
		.orderBy(desc(meetings.lastJoinedAt)).limit(10);
	if (recent.length === 0) return;
	// Rooms whose calls are all complete have nothing left to fetch.
	const sessions = await db.select({ meetingId: meetingSessions.meetingId, endedAt: meetingSessions.endedAt, transcript: meetingSessions.transcript, summary: meetingSessions.summary, chat: meetingSessions.chat })
		.from(meetingSessions).where(inArray(meetingSessions.meetingId, recent.map((row) => row.id)));
	for (const row of recent) {
		const own = sessions.filter((s) => s.meetingId === row.id);
		const complete = own.length > 0 && own.every((s) => s.transcript !== null && s.summary !== null && s.chat !== null)
			&& own.some((s) => s.endedAt && row.lastJoinedAt && s.endedAt > row.lastJoinedAt);
		if (!complete) await syncMeeting(env, row).catch((error) => console.warn("Meeting sync failed", row.id, error));
	}
}
