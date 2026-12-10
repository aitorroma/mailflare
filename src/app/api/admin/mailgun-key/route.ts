import { z } from "zod";
import { getEnv } from "@/lib/cloudflare";
import { requireSessionUser } from "@/lib/api/auth";
import { isPrimaryAdmin } from "@/lib/auth/admin";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { mailgunRequest, readMailgunProxy } from "@/lib/email/mailgun";
import { clearMailgunSettings, getMailgunKeyStatus, getMailgunSettings, saveMailgunSettings } from "@/lib/email/mailgun-settings";

const schema = z.object({
	apiKey: z.string().trim().max(500).optional(),
	region: z.enum(["eu", "us"]),
	webhookUrl: z.union([z.literal(""), z.string().trim().url().startsWith("https://").max(1000)]).optional(),
});

async function authorize(request: Request, mutation: boolean) {
	const env = getEnv();
	const auth = await requireSessionUser(env, request);
	if (auth.error) return { env, error: auth.error };
	if (!isPrimaryAdmin(auth.user)) return { env, error: Response.json({ error: "Only the primary administrator can manage the Mailgun API key" }, { status: 403 }) };
	if (mutation && !hasValidSessionMutationOrigin(request)) return { env, error: Response.json({ error: "Invalid origin" }, { status: 403 }) };
	return { env, error: null };
}

const reply = async (env: CloudflareEnv) => Response.json(await getMailgunKeyStatus(env), { headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request) {
	const access = await authorize(request, false);
	if (access.error) return access.error;
	return reply(access.env);
}

export async function PUT(request: Request) {
	const access = await authorize(request, true);
	if (access.error) return access.error;
	const parsed = schema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return Response.json({ error: "Check the API key, the region and that the webhook starts with https://" }, { status: 400 });
	if ((await getMailgunKeyStatus(access.env)).source === "environment") {
		return Response.json({ error: "Mailgun is configured by MAILGUN_API_KEY" }, { status: 409 });
	}
	const saved = await getMailgunSettings(access.env);
	const apiKey = parsed.data.apiKey || saved?.apiKey;
	if (!apiKey) return Response.json({ error: "Enter a Mailgun API key" }, { status: 400 });
	const check = await mailgunRequest({ apiKey, region: parsed.data.region, proxy: readMailgunProxy(access.env) }, "GET", "/v4/domains?limit=1").catch(() => null);
	if (!check) return Response.json({ error: "Could not reach Mailgun to check the key" }, { status: 502 });
	if (!check.ok) {
		const reason = `Mailgun answered ${check.status}${check.data?.message ? `: ${check.data.message}` : ""} (${parsed.data.region.toUpperCase()} region).`;
		const hint = check.status === 401 || check.status === 403 ? " Check the region, use the account's private API key (not a domain sending key) and see whether the account restricts API access by IP." : "";
		return Response.json({ error: reason + hint }, { status: 400 });
	}
	await saveMailgunSettings(access.env, { apiKey, region: parsed.data.region, webhookUrl: parsed.data.webhookUrl ?? saved?.webhookUrl });
	return reply(access.env);
}

export async function DELETE(request: Request) {
	const access = await authorize(request, true);
	if (access.error) return access.error;
	await clearMailgunSettings(access.env);
	return reply(access.env);
}
