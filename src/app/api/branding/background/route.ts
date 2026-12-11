import { NextResponse } from "next/server";
import { assertPrimaryAdmin } from "@/lib/auth/admin";
import { requireUser } from "@/lib/auth/cookies";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { getEnv } from "@/lib/cloudflare";
import { getLicenseEntitlements } from "@/lib/licenses/service";
import { BRANDING_ICON_TYPES, isBrandingIcon } from "../utils";

export const dynamic = "force-dynamic";

/** Fork: the photo behind the sign-in card. It lives only in the bucket. */
const KEY = "branding/login-background";
const MAX_SIZE = 5 * 1024 * 1024;

/** Public: the sign-in page shows it before anyone is signed in. */
export async function GET() {
	const env = getEnv();
	const object = (await getLicenseEntitlements(env)).canCustomizeBranding ? await env.BUCKET.get(KEY) : null;
	if (!object) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
	return new Response(object.body, {
		headers: { "Content-Type": object.httpMetadata?.contentType ?? "image/jpeg", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" },
	});
}

async function admin(request: Request) {
	const env = getEnv();
	try {
		assertPrimaryAdmin(await requireUser(env, request));
	} catch {
		return { env, error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
	}
	if (!hasValidSessionMutationOrigin(request)) return { env, error: NextResponse.json({ error: "Invalid origin" }, { status: 403 }) };
	if (!(await getLicenseEntitlements(env)).canCustomizeBranding) return { env, error: NextResponse.json({ error: "A Pro or Team license is required to customize branding" }, { status: 403 }) };
	return { env, error: null };
}

export async function PUT(request: Request) {
	const { env, error } = await admin(request);
	if (error) return error;
	const image = (await request.formData()).get("image");
	if (!isBrandingIcon(image) || !image.size || !BRANDING_ICON_TYPES.includes(image.type)) return NextResponse.json({ error: "Use a PNG, JPEG, WebP, or GIF image" }, { status: 400 });
	if (image.size > MAX_SIZE) return NextResponse.json({ error: "The image must be 5 MB or smaller" }, { status: 413 });
	await env.BUCKET.put(KEY, await image.arrayBuffer(), { httpMetadata: { contentType: image.type } });
	return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
	const { env, error } = await admin(request);
	if (error) return error;
	await env.BUCKET.delete(KEY);
	return NextResponse.json({ ok: true });
}
