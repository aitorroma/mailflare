import { NextResponse } from "next/server";
import { getEnv } from "@/lib/cloudflare";
import { unsubscribe } from "@/lib/sales/sequences";

/**
 * Public. POST only: mail programs call it for one-click unsubscribe (RFC 8058) and the page's button does too, while
 * a scanner that merely opens links changes nothing.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }) {
	const done = await unsubscribe(getEnv(), (await params).token);
	return done ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
