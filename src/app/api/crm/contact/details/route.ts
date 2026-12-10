import { NextResponse } from "next/server";
import { saveDetails, suggestDetails } from "@/lib/contacts/enrich";
import { agentProviderErrorMessage } from "@/lib/agent/errors";
import { readJsonObject } from "@/lib/http/request";
import { crmRequest, invalid, notFound } from "@/lib/crm/http";
import type { ContactDetailsData } from "@/lib/contacts/details-types";

/** POST proposes details from the contact's own mail; PUT saves what the user reviewed. */
export async function POST(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const body = await readJsonObject<{ contactId?: string }>(request);
	if (!body?.contactId) return invalid();
	try {
		const result = await suggestDetails(env, userId, body.contactId);
		if (result === "no-contact") return notFound();
		return NextResponse.json(typeof result === "string" ? { problem: result } : result);
	} catch (failure) {
		return NextResponse.json({ error: agentProviderErrorMessage(failure) }, { status: 502 });
	}
}

export async function PUT(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const body = await readJsonObject<{ contactId?: string; details?: ContactDetailsData }>(request);
	if (!body?.contactId || !body.details) return invalid();
	const details = await saveDetails(env, userId, body.contactId, body.details);
	return details ? NextResponse.json({ details }) : notFound();
}
