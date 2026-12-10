import { NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/cloudflare";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { endVacation, getVacation, startVacation } from "@/lib/vacation/service";

const schema = z.object({ from: z.string().max(10), to: z.string().max(10), subject: z.string().max(200), message: z.string().max(4000), timeZone: z.string().max(80).optional() });

async function authorize(request: Request, mutation: boolean) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return { env, user: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
	if (mutation && !hasValidSessionMutationOrigin(request)) return { env, user: null, error: NextResponse.json({ error: "Invalid origin" }, { status: 403 }) };
	return { env, user, error: null };
}

export async function GET(request: Request) {
	const { env, user, error } = await authorize(request, false);
	return error ?? NextResponse.json(await getVacation(env, user!.id));
}

export async function PUT(request: Request) {
	const { env, user, error } = await authorize(request, true);
	if (error) return error;
	const parsed = schema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Check the dates and the message" }, { status: 400 });
	try {
		await startVacation(env, user!.id, parsed.data);
	} catch (cause) {
		return NextResponse.json({ error: cause instanceof Error ? cause.message : "Could not turn it on" }, { status: 400 });
	}
	return NextResponse.json(await getVacation(env, user!.id));
}

export async function DELETE(request: Request) {
	const { env, user, error } = await authorize(request, true);
	if (error) return error;
	await endVacation(env, user!.id);
	return NextResponse.json(await getVacation(env, user!.id));
}
