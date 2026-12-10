import { NextResponse } from "next/server";
import { getEnv } from "@/lib/cloudflare";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { readJsonObject } from "@/lib/http/request";
import { invalid, notFound } from "@/lib/crm/http";
import { applyEmailAction, emailContext } from "@/lib/crm/from-email";
import { z } from "zod";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const schema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("deal"), messageId: z.string(), title: z.string().trim().min(1).max(200), company: z.string().max(200).optional(), amount: z.number().int().min(0).max(1e12).optional() }),
	z.object({ action: z.literal("link"), messageId: z.string(), opportunityId: z.string().min(1).max(500) }),
	z.object({ action: z.literal("task"), messageId: z.string(), title: z.string().trim().min(1).max(500), dueDate: date.nullish(), priority: z.enum(["low", "normal", "high"]).optional(), opportunityId: z.string().max(500).nullish() }),
]);

/** The CRM actions of one email: GET what to start with, POST to create or link. */
export async function GET(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	const context = await emailContext(env, user, new URL(request.url).searchParams.get("messageId") ?? "");
	return context ? NextResponse.json(context) : notFound();
}

export async function POST(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const parsed = schema.safeParse(await readJsonObject(request));
	if (!parsed.success) return invalid();
	const result = await applyEmailAction(env, user, parsed.data.messageId, parsed.data);
	return result ? NextResponse.json(result) : notFound();
}
