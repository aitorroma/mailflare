import { NextResponse } from "next/server";
import { z } from "zod";
import { crmRequest, invalid, notFound } from "@/lib/crm/http";
import { readJsonObject } from "@/lib/http/request";
import { deleteSegment, deleteSequence, enroll, listAll, saveSegment, saveSequence, segmentPeople, setSequenceStatus } from "@/lib/sales/sequences";

const rules = z.object({ search: z.string().max(100).optional(), domains: z.string().max(1000).optional(), excludeDomains: z.string().max(1000).optional(), writtenOnly: z.boolean().optional(), inactiveDays: z.number().int().min(1).max(3650).optional(), activeDays: z.number().int().min(1).max(3650).optional(), opportunity: z.enum(["any", "none", "with"]).optional(), stage: z.string().max(120).optional() });
const id = z.string().min(1).max(100);
const schema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("preview"), rules }),
	z.object({ action: z.literal("saveSegment"), name: z.string().trim().min(1).max(200), rules }),
	z.object({ action: z.literal("deleteSegment"), id }),
	z.object({ action: z.literal("saveSequence"), id: id.optional(), name: z.string().trim().min(1).max(200), mailboxId: id, dailyLimit: z.number().min(1).max(100), steps: z.array(z.object({ waitDays: z.number().min(0).max(60), subject: z.string().max(200), body: z.string().max(2000) })).min(1).max(6) }),
	z.object({ action: z.literal("deleteSequence"), id }),
	z.object({ action: z.literal("enroll"), id, segmentId: id }),
	z.object({ action: z.literal("status"), id, status: z.enum(["active", "paused"]) }),
]);

export async function GET(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	return NextResponse.json(await listAll(env, userId));
}

export async function POST(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const parsed = schema.safeParse(await readJsonObject(request));
	if (!parsed.success) return invalid();
	const input = parsed.data;
	if (input.action === "preview") {
		const people = await segmentPeople(env, userId, input.rules);
		return NextResponse.json({ total: people.length, sample: people.slice(0, 20).map((person) => ({ email: person.email, name: person.name })) });
	}
	if (input.action === "saveSegment") return NextResponse.json({ id: await saveSegment(env, userId, input.name, input.rules) });
	if (input.action === "deleteSegment") await deleteSegment(env, userId, input.id);
	if (input.action === "deleteSequence") await deleteSequence(env, userId, input.id);
	if (input.action === "saveSequence") {
		const saved = await saveSequence(env, userId, input);
		return saved ? NextResponse.json({ id: saved }) : invalid("The first email needs a subject, and every step a text");
	}
	if (input.action === "enroll") {
		const added = await enroll(env, userId, input.id, input.segmentId);
		return added === null ? notFound() : NextResponse.json({ added });
	}
	if (input.action === "status") return (await setSequenceStatus(env, userId, input.id, input.status, new URL(request.url).origin)) ? NextResponse.json({ ok: true }) : notFound();
	return NextResponse.json({ ok: true });
}
