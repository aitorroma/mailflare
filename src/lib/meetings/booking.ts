import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { calendarEvents } from "@/db/schema";
import { isMeetLocation } from "./booking-constants";
import { meetingsConfigured } from "./realtimekit";
import { createMeeting } from "./service";

/**
 * Creates the room for a booking just made and puts its link on the hosts' calendar events. Returns the
 * link, or null when the event does not ask for a room or one could not be made: the booking stands either way.
 */
export async function createBookingRoom(
	env: CloudflareEnv,
	event: { userId: string; name: string; location: string; hostIds: string[] },
	guestName: string,
	startsAt: string,
	origin: string,
): Promise<string | null> {
	if (!isMeetLocation(event.location) || !meetingsConfigured(env)) return null;
	try {
		const meeting = await createMeeting(env, event.userId, { title: `${event.name} · ${guestName}`, language: "es" });
		const link = new URL(meeting.path, env.APP_URL || origin).toString();
		await getDb(env).update(calendarEvents).set({ location: link, updatedAt: new Date() })
			.where(and(inArray(calendarEvents.userId, event.hostIds), eq(calendarEvents.startsAt, new Date(startsAt)), eq(calendarEvents.location, event.location)));
		return link;
	} catch (error) {
		console.error("Creating the booking's video room failed", error);
		return null;
	}
}
