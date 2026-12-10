import { z } from "zod";
import { getEnv } from "@/lib/cloudflare";
import { getCurrentUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { composeReply } from "@/lib/agent/compose-reply";
import { agentProviderErrorMessage } from "@/lib/agent/errors";
import { allowAgentRequest } from "@/lib/agent/rate-limit";
import { readJsonObject } from "@/lib/http/request";

const schema = z.object({ mailboxId: z.string().min(1), subject: z.string().max(1000), to: z.string().max(4000), quoted: z.string().max(8000), draft: z.string().max(8000), instruction: z.string().max(1000) });

export async function POST(request: Request) {
	const env = getEnv();
	const user = await getCurrentUser(env, request);
	if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
	if (!hasValidSessionMutationOrigin(request)) return Response.json({ error: "Invalid origin" }, { status: 403 });
	if (!await allowAgentRequest(env, `chat:${user.id}`)) return Response.json({ error: "Rate limit exceeded" }, { status: 429 });
	const parsed = schema.safeParse(await readJsonObject(request));
	if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
	try {
		const result = await composeReply(env, user, parsed.data);
		if ("problem" in result) return Response.json({ error: result.problem === "no-ai" ? "AI provider is not configured" : "Mailbox not found" }, { status: result.problem === "no-ai" ? 409 : 404 });
		return Response.json(result);
	} catch (error) {
		return Response.json({ error: agentProviderErrorMessage(error) }, { status: 502 });
	}
}
