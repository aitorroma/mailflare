import { NextResponse } from "next/server";
import { getEnv } from "@/lib/cloudflare";
import { MAX_EVENT_BYTES, processMailgunEvent } from "@/lib/deliverability/provider-events";
import { RequestBodyTooLargeError } from "@/lib/http/errors";
import { readRawBody } from "@/lib/http/request";

export const dynamic = "force-dynamic";

/** Mailgun `permanent_fail` and `complained`. Public; authenticated by the account's webhook signature. */
export async function POST(request: Request) {
	let body: string;
	try {
		body = new TextDecoder().decode(await readRawBody(request, MAX_EVENT_BYTES));
	} catch (error) {
		if (error instanceof RequestBodyTooLargeError) return NextResponse.json({ error: "Body too large" }, { status: 413 });
		throw error;
	}
	const result = await processMailgunEvent(getEnv(), body);
	return NextResponse.json(result.body, { status: result.status });
}
