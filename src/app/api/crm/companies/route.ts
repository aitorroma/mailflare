import { NextResponse } from "next/server";
import { z } from "zod";
import { crmRequest, invalid, notFound } from "@/lib/crm/http";
import { findOrCreateCompany, saveCompany } from "@/lib/crm/service";

const text = (max: number) => z.string().max(max);
const schema = z.object({
	id: text(100).optional(), name: text(200), legalName: text(200), taxId: text(40), domain: text(190), sector: text(120),
	address: text(400), country: text(80), phone: text(60), notes: text(5000),
}).partial().strict();

/** Without an id creates the company by name; with one saves the fields given. */
export async function POST(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const parsed = schema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return invalid();
	const { id, ...fields } = parsed.data;
	if (fields.name !== undefined && !fields.name.trim()) return invalid();
	const target = id ?? (await findOrCreateCompany(env, userId, fields.name ?? ""));
	if (!target) return invalid();
	return (await saveCompany(env, userId, target, fields)) ? NextResponse.json({ id: target }) : notFound();
}
