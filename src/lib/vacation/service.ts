import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { calendarEvents, domains, mailboxes } from "@/db/schema";
import { dateFromZonedFields, normalizeTimeZone, zonedDateFields } from "@/lib/time/utils";

/**
 * Fork: one switch for being away. It sets the automatic reply on every personal mailbox of the user and
 * puts an all-day event on their calendar, which is what stops bookings being offered for those days.
 */
export type VacationInput = { from: string; to: string; subject: string; message: string; timeZone?: string | null };

const eventId = (userId: string) => `vac_${userId}`;

async function ownMailboxes(env: CloudflareEnv, userId: string) {
	const rows = await getDb(env)
		.select({ id: mailboxes.id, localPart: mailboxes.localPart, hostname: domains.hostname, subject: mailboxes.autoReplySubject, body: mailboxes.autoReplyBody, enabled: mailboxes.autoReplyEnabled, startAt: mailboxes.autoReplyStartAt, endAt: mailboxes.autoReplyEndAt })
		.from(mailboxes)
		.innerJoin(domains, eq(mailboxes.domainId, domains.id))
		.where(and(eq(mailboxes.userId, userId), eq(mailboxes.type, "personal"), eq(mailboxes.disabled, false)));
	return rows.map((row) => ({ ...row, address: `${row.localPart}@${row.hostname}` }));
}

async function vacationEvent(env: CloudflareEnv, userId: string) {
	const [event] = await getDb(env).select().from(calendarEvents).where(and(eq(calendarEvents.id, eventId(userId)), eq(calendarEvents.userId, userId))).limit(1);
	return event ?? null;
}

const day = (value: Date, timeZone: string | null) => zonedDateFields(value, normalizeTimeZone(timeZone)).toISOString().slice(0, 10);

export async function getVacation(env: CloudflareEnv, userId: string, now = new Date()) {
	const [event, boxes] = await Promise.all([vacationEvent(env, userId), ownMailboxes(env, userId)]);
	const current = event && event.endsAt > now ? event : null;
	const replying = boxes.find((box) => box.enabled && box.body);
	return {
		active: !!current,
		from: current ? day(current.startsAt, current.timeZone) : null,
		// The event ends at midnight after the last day away.
		to: current ? day(new Date(current.endsAt.getTime() - 1), current.timeZone) : null,
		subject: replying?.subject ?? null,
		message: replying?.body ?? null,
		addresses: boxes.map((box) => box.address),
	};
}

function midnight(date: string, addDays: number, timeZone: string): Date | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
	const wall = new Date(`${date}T00:00:00Z`);
	if (Number.isNaN(wall.getTime()) || wall.toISOString().slice(0, 10) !== date) return null;
	wall.setUTCDate(wall.getUTCDate() + addDays);
	return dateFromZonedFields(wall, timeZone);
}

export async function startVacation(env: CloudflareEnv, userId: string, input: VacationInput, now = new Date()): Promise<void> {
	const timeZone = normalizeTimeZone(input.timeZone);
	const startsAt = midnight(input.from, 0, timeZone);
	const endsAt = midnight(input.to, 1, timeZone);
	const message = input.message.trim();
	if (!startsAt || !endsAt || endsAt <= startsAt || endsAt <= now) throw new Error("Choose valid dates");
	if (!message) throw new Error("Write the message people will receive");
	const subject = input.subject.trim() || "Fuera de la oficina";
	const db = getDb(env);
	const values = { title: "Vacaciones", description: "", location: "", allDay: true, startsAt, endsAt, timeZone, updatedAt: now };
	await db.insert(calendarEvents).values({ id: eventId(userId), userId, color: "#d97706", ...values })
		.onConflictDoUpdate({ target: calendarEvents.id, set: values });
	const ids = (await ownMailboxes(env, userId)).map((box) => box.id);
	if (ids.length) {
		// A new activation stamp lets everyone get the new message once.
		await db.update(mailboxes).set({ autoReplyEnabled: true, autoReplySubject: subject, autoReplyBody: message, autoReplyStartAt: startsAt, autoReplyEndAt: endsAt, autoReplyActivatedAt: now }).where(inArray(mailboxes.id, ids));
	}
}

export async function endVacation(env: CloudflareEnv, userId: string): Promise<void> {
	const event = await vacationEvent(env, userId);
	if (!event) return;
	const db = getDb(env);
	// A reply set up by hand with other dates is not part of the vacation and stays.
	const ids = (await ownMailboxes(env, userId))
		.filter((box) => box.startAt?.getTime() === event.startsAt.getTime() && box.endAt?.getTime() === event.endsAt.getTime())
		.map((box) => box.id);
	if (ids.length) await db.update(mailboxes).set({ autoReplyEnabled: false, autoReplyStartAt: null, autoReplyEndAt: null, autoReplyActivatedAt: null }).where(inArray(mailboxes.id, ids));
	await db.delete(calendarEvents).where(and(eq(calendarEvents.id, event.id), eq(calendarEvents.userId, userId)));
}
