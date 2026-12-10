import { NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/cloudflare";
import { requireUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { createMeeting, listMeetings } from "@/lib/meetings/service";
import { meetingsConfigured } from "@/lib/meetings/realtimekit";

const createSchema = z.object({ title: z.string().trim().min(1).max(150), language: z.enum(["es", "ca", "en", "fr", "de", "it", "pt"]).nullish() });

export async function GET(request: Request) {
	const env = getEnv();
	const user = await requireUser(env, request);
	const query = new URL(request.url).searchParams.get("q") ?? undefined;
	return NextResponse.json({ configured: meetingsConfigured(env), meetings: await listMeetings(env, user.id, { query }) });
}

export async function POST(request: Request) {
	const env = getEnv();
	const user = await requireUser(env, request);
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const parsed = createSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Invalid meeting" }, { status: 400 });
	try {
		return NextResponse.json({ meeting: await createMeeting(env, user.id, parsed.data) }, { status: 201 });
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Could not create the meeting" }, { status: 502 });
	}
}
