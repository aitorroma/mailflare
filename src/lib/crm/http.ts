import { NextResponse } from "next/server";
import { getEnv } from "@/lib/cloudflare";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";

export const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });
export const invalid = (message = "Invalid data") => NextResponse.json({ error: message }, { status: 400 });

/** Signed-in user; requests that change something must also come from the app itself. */
export async function crmRequest(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return { env, userId: "", error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
	if (request.method !== "GET" && !hasValidSessionMutationOrigin(request)) return { env, userId: "", error: NextResponse.json({ error: "Invalid origin" }, { status: 403 }) };
	return { env, userId: user.id, error: null };
}
