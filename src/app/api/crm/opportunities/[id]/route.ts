import { NextResponse } from "next/server";
import { z } from "zod";
import { crmRequest, invalid, notFound } from "@/lib/crm/http";
import { addActivity, createOpportunityMeeting, deleteOpportunity, getOpportunity, linkContactByEmail, unlinkContact, updateOpportunity } from "@/lib/crm/service";

type Context = { params: Promise<{ id: string }> };

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();
const changeSchema = z.object({
	title: z.string().max(200), stageId: z.string().max(100), amount: z.number().int().min(0).max(1e12), monthly: z.number().int().min(0).max(1e12),
	currency: z.enum(["EUR", "USD", "GBP"]), closeDate: date, source: z.string().max(80), nextStep: z.string().max(300), nextDate: date,
	tags: z.array(z.string().max(40)).max(20), lostReason: z.string().max(300), description: z.string().max(5000), companyName: z.string().max(200),
}).partial().strict();
const actionSchema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("note"), body: z.string().min(1).max(5000) }),
	z.object({ action: z.literal("call"), body: z.string().min(1).max(5000) }),
	z.object({ action: z.literal("contact"), email: z.string().min(3).max(320) }),
	z.object({ action: z.literal("removeContact"), contactId: z.string().min(1).max(500) }),
	z.object({ action: z.literal("meeting") }),
]);

export async function GET(request: Request, { params }: Context) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const detail = await getOpportunity(env, userId, (await params).id);
	return detail ? NextResponse.json(detail) : notFound();
}

export async function PATCH(request: Request, { params }: Context) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const parsed = changeSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return invalid();
	return (await updateOpportunity(env, userId, (await params).id, parsed.data)) ? NextResponse.json({ ok: true }) : notFound();
}

export async function POST(request: Request, { params }: Context) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const parsed = actionSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return invalid();
	const { id } = await params;
	const input = parsed.data;
	if (input.action === "removeContact") {
		await unlinkContact(env, userId, id, input.contactId);
		return NextResponse.json({ ok: true });
	}
	if (input.action === "meeting") {
		try {
			const meetingId = await createOpportunityMeeting(env, userId, id);
			return meetingId ? NextResponse.json({ meetingId }) : notFound();
		} catch (cause) {
			return NextResponse.json({ error: cause instanceof Error ? cause.message : "Could not create the meeting" }, { status: 502 });
		}
	}
	const done = input.action === "contact" ? await linkContactByEmail(env, userId, id, input.email) : await addActivity(env, userId, id, input.action, input.body);
	return done ? NextResponse.json({ ok: true }) : invalid();
}

export async function DELETE(request: Request, { params }: Context) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	await deleteOpportunity(env, userId, (await params).id);
	return NextResponse.json({ ok: true });
}
