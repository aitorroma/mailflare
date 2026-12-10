import { NextResponse } from "next/server";
import { crmRequest, notFound } from "@/lib/crm/http";
import { getContactActivity } from "@/lib/crm/service";

/** What there is with one of the user's own contacts: opportunities and latest mail. */
export async function GET(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const activity = await getContactActivity(env, userId, new URL(request.url).searchParams.get("contactId") ?? "");
	return activity ? NextResponse.json(activity) : notFound();
}
