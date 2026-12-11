import { NextResponse } from "next/server";
import { z } from "zod";
import { crmRequest, invalid } from "@/lib/crm/http";
import { TASK_PRIORITIES, TASK_STATUSES } from "@/lib/tasks/model";
import { createTask, deleteTask, listProjects, listTasks, taskHistory, updateTask } from "@/lib/tasks/service";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
const id = z.string().max(100).nullable().optional();
const fields = {
	description: z.string().max(20000).optional(),
	status: z.enum(TASK_STATUSES).optional(),
	priority: z.enum([...TASK_PRIORITIES, "low", "normal", "high"]).optional(),
	startDate: date,
	dueDate: date,
	dueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
	projectId: id,
	sectionId: id,
	tags: z.array(z.string().max(60)).max(20).optional(),
};
const createSchema = z.object({ title: z.string().min(1).max(500), ...fields, parentId: id, contactId: z.string().max(500).nullable().optional(), meetingId: id, opportunityId: id });
const updateSchema = z.object({ id: z.string().min(1).max(100), title: z.string().min(1).max(500).optional(), done: z.boolean().optional(), ...fields });

/** ?history=<taskId> lists the changes of one task; otherwise the tasks and the projects. */
export async function GET(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const query = new URL(request.url).searchParams;
	const history = query.get("history");
	if (history) return NextResponse.json({ events: await taskHistory(env, userId, history) });
	const [tasks, projects] = await Promise.all([listTasks(env, userId, query.get("contactId"), query.get("opportunityId")), listProjects(env, userId)]);
	return NextResponse.json({ tasks, projects });
}

export async function POST(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const parsed = createSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return invalid("Invalid task");
	const created = await createTask(env, userId, parsed.data);
	return created ? NextResponse.json({ id: created }, { status: 201 }) : invalid("Invalid task");
}

export async function PATCH(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const parsed = updateSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return invalid("Invalid task");
	const { id: taskId, ...change } = parsed.data;
	await updateTask(env, userId, taskId, change);
	return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	await deleteTask(env, userId, new URL(request.url).searchParams.get("id") ?? "");
	return NextResponse.json({ ok: true });
}
