import { NextResponse } from "next/server";
import { z } from "zod";
import { crmRequest, invalid, notFound } from "@/lib/crm/http";
import { createPipeline, savePipeline } from "@/lib/crm/service";

const schema = z.object({
	id: z.string().max(100).optional(),
	name: z.string().min(1).max(120),
	stages: z.array(z.object({ id: z.string().max(100).optional(), name: z.string().max(120), color: z.string().regex(/^#[0-9a-fA-F]{6}$/), probability: z.number().int().min(0).max(100), kind: z.enum(["open", "won", "lost"]) })).max(20).optional(),
});

export async function POST(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const parsed = schema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return invalid();
	const { id, name, stages } = parsed.data;
	if (!id) return NextResponse.json({ id: await createPipeline(env, userId, name) }, { status: 201 });
	const result = await savePipeline(env, userId, id, { name, stages: stages ?? [] });
	if (result === "in_use") return NextResponse.json({ error: "Mueve antes las oportunidades de la etapa que quieres quitar" }, { status: 409 });
	return result === "ok" ? NextResponse.json({ id }) : notFound();
}
