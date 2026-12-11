import { NextResponse } from "next/server";
import { z } from "zod";
import { crmRequest, invalid } from "@/lib/crm/http";
import { PROJECT_COLORS } from "@/lib/tasks/model";
import { deleteProject, saveProject } from "@/lib/tasks/service";

const schema = z.object({
	id: z.string().max(100).optional(),
	name: z.string().min(1).max(100),
	color: z.enum(PROJECT_COLORS),
	sections: z.array(z.object({ id: z.string().max(100).optional(), name: z.string().max(100) })).max(30).optional(),
});

export async function POST(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const parsed = schema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return invalid("Invalid project");
	const id = await saveProject(env, userId, parsed.data);
	return id ? NextResponse.json({ id }) : invalid("Invalid project");
}

export async function DELETE(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	await deleteProject(env, userId, new URL(request.url).searchParams.get("id") ?? "");
	return NextResponse.json({ ok: true });
}
