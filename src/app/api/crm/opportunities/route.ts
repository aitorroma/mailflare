import { NextResponse } from "next/server";
import { z } from "zod";
import { crmRequest, invalid } from "@/lib/crm/http";
import { createOpportunity, listOpportunities } from "@/lib/crm/service";

const schema = z.object({
	title: z.string().min(1).max(200), pipelineId: z.string().max(100).nullable().optional(), stageId: z.string().max(100).nullable().optional(),
	companyName: z.string().max(200).optional(), contactId: z.string().max(500).nullable().optional(), amount: z.number().int().min(0).max(1e12).optional(),
});

export async function GET(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	return error ?? NextResponse.json({ opportunities: await listOpportunities(env, userId, new URL(request.url).searchParams.get("contactId")) });
}

export async function POST(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const parsed = schema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return invalid();
	const id = await createOpportunity(env, userId, parsed.data);
	return id ? NextResponse.json({ id }, { status: 201 }) : invalid();
}
