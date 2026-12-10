import { NextResponse } from "next/server";
import { getEnv } from "@/lib/cloudflare";
import { requireUser } from "@/lib/auth/cookies";
import { canManageDomains } from "@/lib/auth/admin";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { getDomainForUser } from "@/lib/domains/service";
import { getMailgunDomainView, setupMailgunDomain, verifyMailgunDomain } from "@/lib/domains/mailgun-domain";
import { getMailgunKeyStatus } from "@/lib/email/mailgun-settings";
import { sendSystemEmail } from "@/lib/email/system-mail";

type Params = { params: Promise<{ id: string }> };
const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(request: Request, { params }: Params) {
	const { id } = await params;
	const env = getEnv();
	const user = await requireUser(env, request);
	const domain = await getDomainForUser(env, user.id, id);
	if (!domain) return NextResponse.json({ error: "Not found" }, { status: 404 });
	if (domain.sendingProvider !== "mailgun") return NextResponse.json({ error: "Mailgun is not selected for this domain" }, { status: 400 });
	if (!(await getMailgunKeyStatus(env)).configured) return NextResponse.json({ keyConfigured: false, mailgun: null }, noStore);
	try {
		return NextResponse.json({ keyConfigured: true, mailgun: await getMailgunDomainView(env, domain) }, noStore);
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Could not reach Mailgun" }, { status: 502 });
	}
}

export async function POST(request: Request, { params }: Params) {
	const { id } = await params;
	const env = getEnv();
	const user = await requireUser(env, request);
	if (!canManageDomains(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const domain = await getDomainForUser(env, user.id, id);
	if (!domain) return NextResponse.json({ error: "Not found" }, { status: 404 });
	if (domain.sendingProvider !== "mailgun") return NextResponse.json({ error: "Mailgun is not selected for this domain" }, { status: 400 });
	const body = (await request.json().catch(() => ({}))) as { action?: string };
	if (body.action !== "setup" && body.action !== "verify" && body.action !== "test") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
	try {
		if (body.action === "test") {
			const sent = await sendSystemEmail(env, { to: user.email, subject: "Mailflare test email", text: `This message confirms ${domain.hostname} can send mail through Mailgun.`, hostname: domain.hostname });
			if (!sent) return NextResponse.json({ error: `Create a mailbox on ${domain.hostname} to send the test from.` }, { status: 400 });
			return NextResponse.json({ ok: true, to: user.email });
		}
		const mailgun = body.action === "setup" ? await setupMailgunDomain(env, domain) : await verifyMailgunDomain(env, domain);
		return NextResponse.json({ mailgun }, noStore);
	} catch (error) {
		return NextResponse.json({ error: error instanceof Error ? error.message : "Mailgun request failed" }, { status: 502 });
	}
}
