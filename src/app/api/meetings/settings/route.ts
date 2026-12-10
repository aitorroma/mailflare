import { NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/cloudflare";
import { requireUser } from "@/lib/auth/cookies";
import { isAdmin } from "@/lib/auth/admin";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { getAgentProviderConfig } from "@/lib/agent/provider";
import { listCompatibleAgentModels } from "@/lib/agent/provider-models";
import { getSummarySettings, saveSummarySettings } from "@/lib/meetings/service";
import { DEFAULT_SUMMARY_PROMPT } from "@/lib/meetings/summary-prompt";

const schema = z.object({ model: z.string().max(200).nullable(), prompt: z.string().max(6000).nullable() });

export async function GET(request: Request) {
	const env = getEnv();
	const user = await requireUser(env, request);
	const config = await getAgentProviderConfig(env);
	let models = config.models;
	// Only an admin may reach for models beyond the ones the assistant already lists: they are billed.
	if (isAdmin(user) && config.provider === "compatible") {
		const listed = await listCompatibleAgentModels(env, config).catch(() => null);
		const ids = (Array.isArray(listed) ? listed : (listed as { models?: unknown[] } | null)?.models ?? []).map((item) => (typeof item === "string" ? item : (item as { id?: string }).id ?? ""));
		models = [...new Set([...models, ...ids.filter(Boolean)])];
	}
	return NextResponse.json({ ...(await getSummarySettings(env, user.id)), models, assistantModel: config.model, defaultPrompt: DEFAULT_SUMMARY_PROMPT });
}

export async function PUT(request: Request) {
	const env = getEnv();
	const user = await requireUser(env, request);
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const parsed = schema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Invalid settings" }, { status: 400 });
	if (parsed.data.model && !isAdmin(user) && !(await getAgentProviderConfig(env)).models.includes(parsed.data.model)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	await saveSummarySettings(env, user.id, parsed.data);
	return NextResponse.json({ ok: true });
}
