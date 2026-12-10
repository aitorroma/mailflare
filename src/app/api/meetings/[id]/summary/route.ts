import { NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/cloudflare";
import { requireUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { rewriteSummary, setTaskDone } from "@/lib/meetings/service";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
	const env = getEnv();
	const user = await requireUser(env, request);
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const parsed = z.object({ sessionId: z.string().min(1).max(100) }).safeParse(await request.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Invalid call" }, { status: 400 });
	try {
		const summary = await rewriteSummary(env, user.id, (await params).id, parsed.data.sessionId);
		return summary ? NextResponse.json({ summary }) : NextResponse.json({ error: "Not found" }, { status: 404 });
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Could not write the summary" }, { status: 502 });
	}
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
	const env = getEnv();
	const user = await requireUser(env, request);
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const parsed = z.object({ sessionId: z.string().min(1).max(100), task: z.string().min(1).max(500), done: z.boolean() }).safeParse(await request.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Invalid task" }, { status: 400 });
	const { sessionId, task, done } = parsed.data;
	return (await setTaskDone(env, user.id, (await params).id, sessionId, task, done)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
