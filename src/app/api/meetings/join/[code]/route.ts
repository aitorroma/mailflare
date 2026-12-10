import { NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/cloudflare";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { getClientIp } from "@/lib/auth/client-ip";
import { isParticipantInCall } from "@/lib/meetings/realtimekit";
import { findMeetingByCode, joinMeeting, MAX_MEETING_JOINS } from "@/lib/meetings/service";

// Public: guests have no account. The unguessable code in the invite link is what grants entry.
type Params = { params: Promise<{ code: string }> };
const noStore = { "Cache-Control": "no-store" };
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });

export async function GET(request: Request, { params }: Params) {
	const env = getEnv();
	const meeting = await findMeetingByCode(env, (await params).code);
	if (!meeting) return notFound();
	const user = await getCurrentUser(env, request);
	const host = user?.id === meeting.userId;
	// Unknown counts as absent, so the guest is told about the transcript.
	const hostPresent = !host && !meeting.closed && meeting.joinCount > 0 && (await isParticipantInCall(env, meeting.providerMeetingId, meeting.userId).catch(() => false));
	return NextResponse.json({ title: meeting.title, closed: meeting.closed, name: user?.name ?? "", host, hostPresent }, { headers: noStore });
}

export async function POST(request: Request, { params }: Params) {
	const env = getEnv();
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	if (env.LOGIN_RATE_LIMIT && !(await env.LOGIN_RATE_LIMIT.limit({ key: `meet-join:${getClientIp(request) ?? "unknown"}` })).success) {
		return NextResponse.json({ error: "Too many attempts" }, { status: 429 });
	}
	const meeting = await findMeetingByCode(env, (await params).code);
	if (!meeting || meeting.closed) return notFound();
	if (meeting.joinCount >= MAX_MEETING_JOINS) return NextResponse.json({ error: "This room has reached its join limit" }, { status: 429 });
	const parsed = z.object({ name: z.string().trim().min(1).max(80) }).safeParse(await request.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "A name is required" }, { status: 400 });
	const user = await getCurrentUser(env, request);
	try {
		return NextResponse.json(await joinMeeting(env, meeting, { name: parsed.data.name, userId: user?.id ?? null }), { headers: noStore });
	} catch (error) {
		console.warn("Meeting join failed", error);
		return NextResponse.json({ error: "Could not join the meeting" }, { status: 502 });
	}
}
