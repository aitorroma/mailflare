import { NextResponse } from "next/server";
import { z } from "zod";
import { allowAgentRequest } from "@/lib/agent/rate-limit";
import { getCurrentUser } from "@/lib/auth/cookies";
import { getEnv } from "@/lib/cloudflare";
import { publicRoom, recordRoomEvent, roomFile } from "@/lib/crm/rooms";
import { streamDriveFile } from "@/lib/drive/content";
import { readJsonObject } from "@/lib/http/request";

type Context = { params: Promise<{ token: string }> };
const gone = () => NextResponse.json({ error: "Not found" }, { status: 404 });
const schema = z.object({ kind: z.enum(["view", "file", "download", "accept"]), fileId: z.string().max(191).optional(), visitor: z.string().regex(/^[A-Za-z0-9-]{8,64}$/), name: z.string().max(120).optional() });

/** Public: whoever holds the link sees the proposal and its files, nothing else. */
export async function GET(request: Request, { params }: Context) {
	const { token } = await params;
	const env = getEnv();
	const url = new URL(request.url);
	const fileId = url.searchParams.get("file");
	if (fileId) {
		const file = await roomFile(env, token, fileId);
		return file ? streamDriveFile(env, request, file, url.searchParams.get("download") === "1") : gone();
	}
	const room = await publicRoom(env, token);
	return room ? NextResponse.json(room, { headers: { "Cache-Control": "no-store" } }) : gone();
}

/** Visits are reported by the page itself, so mail scanners that only fetch the link do not count. */
export async function POST(request: Request, { params }: Context) {
	const { token } = await params;
	const env = getEnv();
	const parsed = schema.safeParse(await readJsonObject(request));
	if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
	if (!(await allowAgentRequest(env, `room:${request.headers.get("cf-connecting-ip") ?? token}`))) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
	// Someone signed in to this app is previewing, not a customer.
	if (await getCurrentUser(env, request).catch(() => null)) return NextResponse.json({ ok: true, preview: true });
	return (await recordRoomEvent(env, token, parsed.data)) ? NextResponse.json({ ok: true }) : gone();
}
