import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { safeEqual, type SnsEnvelope } from "@/lib/aws/ses-notification";
import { verifySnsSignature } from "@/lib/aws/sns-signature";
import { verifySvixSignature } from "@/lib/email/svix";
import { getMailgunFeed } from "@/lib/email/mailgun-settings";
import { getSesFeedState } from "./ses-feed";
import { getSuppressionMode, recordSuppressionEvents } from "./suppression";
import { mapMailgunEvent, mapResendEvent, mapSesNotification } from "./suppression-utils";

/** Bounce and complaint events are a few KB; anything bigger is not from Resend, Mailgun or SNS. */
export const MAX_EVENT_BYTES = 256 * 1024;

export type EventResult = { status: number; body: Record<string, unknown> };

const bytes = (text: string) => new TextEncoder().encode(text).byteLength;
/** Replay markers for handled Resend events; the daily raw sweep removes old ones. */
export const RESEND_EVENT_MARKER_PREFIX = "provider-events/resend/";
const markerKey = (prefix: string, id: string) => `${prefix}${id.replace(/[^A-Za-z0-9_-]/g, "")}`;

export async function getResendEventsSecret(env: CloudflareEnv): Promise<string | null> {
	try {
		const [row] = await getDb(env).select({ secret: appSettings.resendEventsWebhookSecret }).from(appSettings).where(eq(appSettings.id, "default")).limit(1);
		return row?.secret ?? null;
	} catch {
		return null;
	}
}

/**
 * Resend `email.bounced` / `email.complained`, signed with the secret of the separate events webhook.
 * A captured request replays only once: the svix-id is remembered in the bucket after it was handled.
 * Mode "off" still verifies, then answers 200 without recording (so Resend stops retrying) and without
 * touching the bucket: the marker only prevents double counting, and nothing is counted while off.
 */
export async function processResendEvent(
	env: CloudflareEnv,
	request: { body: string; headers: { id: string | null; timestamp: string | null; signature: string | null } },
): Promise<EventResult> {
	const secret = await getResendEventsSecret(env);
	if (!secret) return { status: 503, body: { error: "Resend bounce events are not set up" } };
	if (bytes(request.body) > MAX_EVENT_BYTES) return { status: 413, body: { error: "Body too large" } };
	if (!await verifySvixSignature(secret, request.headers, request.body)) return { status: 401, body: { error: "Invalid signature" } };

	if (await getSuppressionMode(env) === "off") return { status: 200, body: { recorded: 0 } };

	const seen = request.headers.id ? markerKey(RESEND_EVENT_MARKER_PREFIX, request.headers.id) : null;
	if (seen && await env.BUCKET.head(seen)) return { status: 200, body: { ignored: "Already processed" } };

	let event: unknown;
	try { event = JSON.parse(request.body); } catch { return { status: 400, body: { error: "Invalid body" } }; }
	const mapped = mapResendEvent(event);
	const recorded = mapped ? await recordSuppressionEvents(env, { sender: mapped.sender, source: "resend", entries: mapped.entries }) : 0;
	if (seen) await env.BUCKET.put(seen, new Uint8Array(0));
	return { status: 200, body: { recorded } };
}

/**
 * SES bounce and complaint notifications over SNS. Same trust chain as the inbound endpoint: the URL
 * token only our subscription knows, our topic ARN, then Amazon's signature. The signature check is
 * a parameter so tests need no certificate.
 */
export async function processSesFeedback(
	env: CloudflareEnv,
	request: { token: string; body: string },
	verifySignature: (envelope: SnsEnvelope) => Promise<boolean> = verifySnsSignature,
): Promise<EventResult> {
	const state = await getSesFeedState(env);
	if (!state || !safeEqual(request.token, state.token)) return { status: 403, body: { error: "Forbidden" } };
	if (bytes(request.body) > MAX_EVENT_BYTES) return { status: 413, body: { error: "Body too large" } };
	let envelope: SnsEnvelope;
	try { envelope = JSON.parse(request.body) as SnsEnvelope; } catch { return { status: 400, body: { error: "Invalid body" } }; }
	if (envelope.TopicArn !== state.topicArn) return { status: 403, body: { error: "Unknown topic" } };
	if (!await verifySignature(envelope)) return { status: 403, body: { error: "Invalid signature" } };

	if (envelope.Type === "SubscriptionConfirmation") {
		let url: URL | null = null;
		try { url = envelope.SubscribeURL ? new URL(envelope.SubscribeURL) : null; } catch { url = null; }
		if (!url || url.protocol !== "https:" || !/^sns\.[a-z0-9-]+\.amazonaws\.com$/.test(url.hostname)) {
			return { status: 400, body: { error: "Invalid subscription URL" } };
		}
		const confirmed = await fetch(url);
		return { status: confirmed.ok ? 200 : 502, body: { confirmed: confirmed.ok } };
	}
	if (envelope.Type !== "Notification") return { status: 200, body: { ignored: true } };

	if (await getSuppressionMode(env) === "off") return { status: 200, body: { recorded: 0 } };
	const seen = envelope.MessageId ? markerKey("sns-seen/", envelope.MessageId) : null;
	if (seen && await env.BUCKET.head(seen)) return { status: 200, body: { ignored: "Already processed" } };
	const mapped = mapSesNotification(envelope.Message ?? "");
	const recorded = mapped ? await recordSuppressionEvents(env, { sender: mapped.sender, source: "ses", entries: mapped.entries }) : 0;
	if (seen) await env.BUCKET.put(seen, new Uint8Array(0));
	return { status: 200, body: { recorded } };
}

/** Replay markers for handled Mailgun events; an event older than the markers are kept is refused. */
export const MAILGUN_EVENT_MARKER_PREFIX = "provider-events/mailgun/";
const MAILGUN_MAX_EVENT_AGE_SECONDS = 3 * 24 * 60 * 60;

async function hmacHex(key: string, value: string): Promise<string> {
	const encoder = new TextEncoder();
	const imported = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", imported, encoder.encode(value))), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Mailgun `permanent_fail` and `complained`. The signature is HMAC-SHA256 of timestamp + token with the account's
 * webhook signing key; the token is remembered once handled, so a captured request counts only once.
 */
export async function processMailgunEvent(env: CloudflareEnv, body: string, now = Date.now()): Promise<EventResult> {
	const feed = await getMailgunFeed(env);
	if (!feed) return { status: 503, body: { error: "Mailgun bounce events are not set up" } };
	if (bytes(body) > MAX_EVENT_BYTES) return { status: 413, body: { error: "Body too large" } };
	let event: { signature?: { timestamp?: unknown; token?: unknown; signature?: unknown }; "event-data"?: unknown };
	try { event = JSON.parse(body); } catch { return { status: 400, body: { error: "Invalid body" } }; }
	const { timestamp, token, signature } = event?.signature ?? {};
	if (typeof timestamp !== "string" || typeof token !== "string" || typeof signature !== "string"
		|| !safeEqual(signature, await hmacHex(feed.signingKey, timestamp + token))) {
		return { status: 401, body: { error: "Invalid signature" } };
	}
	// 406 tells Mailgun not to retry.
	if (!(now / 1000 - Number(timestamp) <= MAILGUN_MAX_EVENT_AGE_SECONDS)) return { status: 406, body: { error: "Event too old" } };

	if (await getSuppressionMode(env) === "off") return { status: 200, body: { recorded: 0 } };

	const seen = markerKey(MAILGUN_EVENT_MARKER_PREFIX, token);
	if (await env.BUCKET.head(seen)) return { status: 200, body: { ignored: "Already processed" } };
	const mapped = mapMailgunEvent(event["event-data"]);
	const recorded = mapped ? await recordSuppressionEvents(env, { sender: mapped.sender, source: "mailgun", entries: mapped.entries }) : 0;
	await env.BUCKET.put(seen, new Uint8Array(0));
	return { status: 200, body: { recorded } };
}
