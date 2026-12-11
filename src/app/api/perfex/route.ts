import { NextResponse } from "next/server";
import { z } from "zod";
import { crmRequest, invalid } from "@/lib/crm/http";
import { PerfexError } from "@/lib/perfex/client";
import { connectPerfex, disconnectPerfex, importPerfexClients, perfexStatus, previewPerfexImport } from "@/lib/perfex/service";

const schema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("connect"), url: z.string().min(1).max(300), token: z.string().min(1).max(2000) }),
	z.object({ action: z.literal("preview") }),
	z.object({ action: z.literal("import"), ids: z.array(z.string().regex(/^\d+$/)).min(1).max(300) }),
	z.object({ action: z.literal("disconnect") }),
]);

export async function GET(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	return NextResponse.json(await perfexStatus(env, userId));
}

export async function POST(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const parsed = schema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return invalid();
	const input = parsed.data;
	try {
		if (input.action === "preview") return NextResponse.json({ clients: await previewPerfexImport(env, userId) });
		if (input.action === "import") return NextResponse.json(await importPerfexClients(env, userId, input.ids));
		if (input.action === "connect") await connectPerfex(env, userId, input.url, input.token);
		else await disconnectPerfex(env, userId);
		return NextResponse.json(await perfexStatus(env, userId));
	} catch (cause) {
		if (cause instanceof PerfexError) return invalid(cause.message);
		throw cause;
	}
}
