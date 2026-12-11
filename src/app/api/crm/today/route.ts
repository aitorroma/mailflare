import { NextResponse } from "next/server";
import { z } from "zod";
import { agentProviderErrorMessage } from "@/lib/agent/errors";
import { allowAgentRequest } from "@/lib/agent/rate-limit";
import { crmRequest, invalid, notFound } from "@/lib/crm/http";
import { readJsonObject } from "@/lib/http/request";
import { acceptCompany, draftSuggestion, refreshSuggestions, resolveSuggestion, runSalesAgent, saveSettings, today } from "@/lib/sales/agent";

const day = (value: string | null) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : new Date().toISOString().slice(0, 10));
const id = z.string().min(1).max(512);
const schema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("run") }),
	z.object({ action: z.literal("settings"), mailboxId: z.string().min(1), enabled: z.boolean(), drafts: z.boolean(), waitDays: z.number().min(1).max(30), ignoredDomains: z.string().max(2000) }),
	z.object({ action: z.literal("done"), id }),
	z.object({ action: z.literal("dismiss"), id }),
	z.object({ action: z.literal("draft"), id }),
	z.object({ action: z.literal("company"), id }),
]);

export async function GET(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	await refreshSuggestions(env, userId);
	return NextResponse.json(await today(env, userId, day(new URL(request.url).searchParams.get("day"))));
}

export async function POST(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const parsed = schema.safeParse(await readJsonObject(request));
	if (!parsed.success) return invalid();
	const input = parsed.data;
	try {
		if (input.action === "run" || input.action === "draft") {
			if (!(await allowAgentRequest(env, `chat:${userId}`))) return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
			if (input.action === "run") return (await runSalesAgent(env, userId)) ? NextResponse.json({ ok: true }) : notFound();
			const result = await draftSuggestion(env, userId, input.id);
			if (!result) return notFound();
			return NextResponse.json(result === "skip" ? { skipped: true } : result);
		}
		if (input.action === "settings") return (await saveSettings(env, userId, input)) ? NextResponse.json({ ok: true }) : notFound();
		if (input.action === "company") return (await acceptCompany(env, userId, input.id)) ? NextResponse.json({ ok: true }) : notFound();
		await resolveSuggestion(env, userId, input.id, input.action === "done" ? "done" : "dismissed");
		return NextResponse.json({ ok: true });
	} catch (failure) {
		return NextResponse.json({ error: agentProviderErrorMessage(failure) }, { status: 502 });
	}
}
