import { NextResponse } from "next/server";
import { getEnv } from "@/lib/cloudflare";
import { requireUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { closeMeeting, deleteMeeting, getMeeting, renameMeeting } from "@/lib/meetings/service";

type Params = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

export async function GET(request: Request, { params }: Params) {
	const env = getEnv();
	const user = await requireUser(env, request);
	const meeting = await getMeeting(env, user.id, (await params).id, { refresh: true });
	return meeting ? NextResponse.json({ meeting }) : notFound();
}

/** `{ title }` renames; without it the room is closed, which stops anyone joining while the transcripts stay. */
export async function PATCH(request: Request, { params }: Params) {
	const env = getEnv();
	const user = await requireUser(env, request);
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const body = (await request.json().catch(() => null)) as { title?: unknown } | null;
	const title = typeof body?.title === "string" ? body.title.trim() : null;
	if (title === "") return NextResponse.json({ error: "Invalid meeting" }, { status: 400 });
	try {
		const { id } = await params;
		const done = title ? await renameMeeting(env, user.id, id, title) : await closeMeeting(env, user.id, id);
		return done ? NextResponse.json({ ok: true }) : notFound();
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Could not close the meeting" }, { status: 502 });
	}
}

export async function DELETE(request: Request, { params }: Params) {
	const env = getEnv();
	const user = await requireUser(env, request);
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	return (await deleteMeeting(env, user.id, (await params).id)) ? NextResponse.json({ ok: true }) : notFound();
}
