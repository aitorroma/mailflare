import { NextResponse } from "next/server";
import { crmRequest } from "@/lib/crm/http";
import { getBoard } from "@/lib/crm/service";

export async function GET(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	return error ?? NextResponse.json(await getBoard(env, userId, new URL(request.url).searchParams.get("pipeline")));
}
