import { NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/cloudflare";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { createTask, deleteTask, listTasks, updateTask } from "@/lib/tasks/service";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
const createSchema = z.object({ title: z.string().min(1).max(500), dueDate: date, contactId: z.string().max(500).nullable().optional(), meetingId: z.string().max(100).nullable().optional(), opportunityId: z.string().max(100).nullable().optional(), priority: z.enum(["low", "normal", "high"]).optional() });
const updateSchema = z.object({ id: z.string().min(1).max(100), done: z.boolean().optional(), dueDate: date });

async function authorize(request: Request, mutation: boolean) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return { env, user: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
	if (mutation && !hasValidSessionMutationOrigin(request)) return { env, user: null, error: NextResponse.json({ error: "Invalid origin" }, { status: 403 }) };
	return { env, user, error: null };
}

export async function GET(request: Request) {
	const { env, user, error } = await authorize(request, false);
	const query = new URL(request.url).searchParams;
	return error ?? NextResponse.json({ tasks: await listTasks(env, user!.id, query.get("contactId"), query.get("opportunityId")) });
}

export async function POST(request: Request) {
	const { env, user, error } = await authorize(request, true);
	if (error) return error;
	const parsed = createSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Invalid task" }, { status: 400 });
	const id = await createTask(env, user!.id, parsed.data);
	return id ? NextResponse.json({ id }, { status: 201 }) : NextResponse.json({ error: "Invalid task" }, { status: 400 });
}

export async function PATCH(request: Request) {
	const { env, user, error } = await authorize(request, true);
	if (error) return error;
	const parsed = updateSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Invalid task" }, { status: 400 });
	const { id, ...change } = parsed.data;
	await updateTask(env, user!.id, id, change);
	return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
	const { env, user, error } = await authorize(request, true);
	if (error) return error;
	await deleteTask(env, user!.id, new URL(request.url).searchParams.get("id") ?? "");
	return NextResponse.json({ ok: true });
}
