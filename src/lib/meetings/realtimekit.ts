/**
 * The few Cloudflare RealtimeKit REST calls the meetings feature needs. Configured with
 * REALTIMEKIT_ACCOUNT_ID, REALTIMEKIT_APP_ID and a token with Realtime Admin:
 * REALTIMEKIT_API_TOKEN, or else the CF_TOKEN the app already uses.
 */
type RealtimeKitEnv = CloudflareEnv & {
	REALTIMEKIT_ACCOUNT_ID?: string;
	REALTIMEKIT_APP_ID?: string;
	REALTIMEKIT_API_TOKEN?: string;
	CF_TOKEN?: string;
	REALTIMEKIT_HOST_PRESET?: string;
	REALTIMEKIT_GUEST_PRESET?: string;
};

export class MeetingsNotConfiguredError extends Error {
	constructor() { super("Video meetings are not configured"); }
}

function config(env: CloudflareEnv) {
	const { REALTIMEKIT_ACCOUNT_ID: account, REALTIMEKIT_APP_ID: app, REALTIMEKIT_API_TOKEN: own, CF_TOKEN: shared, REALTIMEKIT_HOST_PRESET: host, REALTIMEKIT_GUEST_PRESET: guest } = env as RealtimeKitEnv;
	const token = own?.trim() || shared?.trim();
	if (!account?.trim() || !token) return null;
	return {
		root: `https://api.cloudflare.com/client/v4/accounts/${account.trim()}/realtime/kit`,
		app: app?.trim() || null,
		token,
		hostPreset: host?.trim() || "group_call_host",
		guestPreset: guest?.trim() || "group_call_participant",
	};
}

export const meetingsConfigured = (env: CloudflareEnv) => config(env) !== null;

/** The app found for an account when REALTIMEKIT_APP_ID is missing or names none. */
const discovered = new Map<string, string>();

async function request<T>(token: string, url: string, init?: { method: string; body: unknown }): Promise<T> {
	const response = await fetch(url, {
		method: init?.method ?? "GET",
		headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
		body: init ? JSON.stringify(init.body) : undefined,
		signal: AbortSignal.timeout(15_000),
	});
	const payload = (await response.json().catch(() => null)) as { success?: boolean; data?: T; error?: { message?: string }; errors?: { message?: string }[] } | null;
	if (!response.ok || !payload?.success) {
		const reason = payload?.error?.message ?? payload?.errors?.[0]?.message ?? "no detail";
		throw new Error(`RealtimeKit answered ${response.status}: ${reason}`);
	}
	return payload.data as T;
}

/** Only an unambiguous choice is made: with several apps the owner has to name one. */
async function discoverApp(token: string, root: string): Promise<string> {
	const apps = await request<{ id: string; name?: string }[]>(token, `${root}/apps`);
	if (apps.length === 1) return apps[0].id;
	if (apps.length === 0) throw new Error("This Cloudflare account has no RealtimeKit app yet");
	throw new Error(`Set REALTIMEKIT_APP_ID to one of: ${apps.map((app) => `${app.name ?? "app"} ${app.id}`).join(", ")}`);
}

async function call<T>(env: CloudflareEnv, path: string, init?: { method: string; body: unknown }): Promise<T> {
	const settings = config(env);
	if (!settings) throw new MeetingsNotConfiguredError();
	const { token, root } = settings;
	const known = discovered.get(root) ?? settings.app;
	if (known) {
		try {
			return await request<T>(token, `${root}/${known}${path}`, init);
		} catch (error) {
			if (!(error instanceof Error) || !/app not found/i.test(error.message)) throw error;
		}
	}
	const app = await discoverApp(token, root);
	discovered.set(root, app);
	return request<T>(token, `${root}/${app}${path}`, init);
}

export function createProviderMeeting(env: CloudflareEnv, title: string, language: string | null, summarize: boolean) {
	return call<{ id: string }>(env, "/meetings", {
		method: "POST",
		body: {
			title,
			transcribe_on_end: true,
			summarize_on_end: summarize,
			ai_config: {
				// Without a language Whisper detects the one being spoken.
				...(language ? { transcription: { language } } : {}),
				summarization: { summary_type: "general", text_format: "plain_text" },
			},
		},
	});
}

export function renameProviderMeeting(env: CloudflareEnv, id: string, title: string) {
	return call(env, `/meetings/${encodeURIComponent(id)}`, { method: "PATCH", body: { title } });
}

export function closeProviderMeeting(env: CloudflareEnv, id: string) {
	return call(env, `/meetings/${encodeURIComponent(id)}`, { method: "PATCH", body: { status: "INACTIVE" } });
}

type Preset = { permissions?: { waiting_room_type?: string; accept_waiting_requests?: boolean } };

const preparedPresets = new Set<string>();

/**
 * Guests knock and the host lets each one in. That lives in the app's presets, so they are set once
 * before the first participant; a failure stops the join rather than letting guests straight in.
 */
async function ensureWaitingRoom(env: CloudflareEnv, hostPreset: string, guestPreset: string, key: string): Promise<void> {
	if (preparedPresets.has(key)) return;
	const presets = await call<{ id: string; name: string }[]>(env, "/presets?per_page=100");
	const wanted = [
		{ name: guestPreset, permissions: { waiting_room_type: "SKIP_ON_ACCEPT", accept_waiting_requests: false } },
		{ name: hostPreset, permissions: { waiting_room_type: "SKIP", accept_waiting_requests: true } },
	] as const;
	for (const { name, permissions } of wanted) {
		const preset = presets.find((item) => item.name === name);
		if (!preset) throw new Error(`The RealtimeKit app has no preset called ${name}`);
		const path = `/presets/${encodeURIComponent(preset.id)}`;
		const current = (await call<Preset>(env, path)).permissions ?? {};
		if (current.waiting_room_type === permissions.waiting_room_type && current.accept_waiting_requests === permissions.accept_waiting_requests) continue;
		await call(env, path, { method: "PATCH", body: { permissions } });
	}
	preparedPresets.add(key);
}

export async function addProviderParticipant(env: CloudflareEnv, meetingId: string, input: { name: string; participantId: string; host: boolean }) {
	const settings = config(env);
	if (!settings) throw new MeetingsNotConfiguredError();
	await ensureWaitingRoom(env, settings.hostPreset, settings.guestPreset, `${settings.root}/${settings.guestPreset}`);
	return call<{ token: string }>(env, `/meetings/${encodeURIComponent(meetingId)}/participants`, {
		method: "POST",
		body: { name: input.name, custom_participant_id: input.participantId, preset_name: input.host ? settings.hostPreset : settings.guestPreset },
	});
}

export type ProviderSession = { id: string; associated_id: string; started_at?: string; ended_at?: string; status?: string };

export async function listProviderSessions(env: CloudflareEnv, meetingId: string): Promise<ProviderSession[]> {
	const data = await call<{ sessions?: ProviderSession[] }>(env, `/sessions?associated_id=${encodeURIComponent(meetingId)}&per_page=30`);
	return (data.sessions ?? []).filter((session) => session.associated_id === meetingId);
}

export async function listProviderParticipantNames(env: CloudflareEnv, sessionId: string): Promise<string[]> {
	const data = await call<{ participants?: { display_name?: string }[] }>(env, `/sessions/${encodeURIComponent(sessionId)}/participants?per_page=100`);
	return [...new Set((data.participants ?? []).map((p) => p.display_name?.trim() ?? "").filter(Boolean))];
}

/** Whether that participant is in a call of the room right now. */
export async function isParticipantInCall(env: CloudflareEnv, meetingId: string, participantId: string): Promise<boolean> {
	const live = (await listProviderSessions(env, meetingId)).find((session) => session.status === "LIVE");
	if (!live) return false;
	const data = await call<{ participants?: { custom_participant_id?: string; left_at?: string | null }[] }>(env, `/sessions/${encodeURIComponent(live.id)}/participants?per_page=100`);
	return (data.participants ?? []).some((p) => p.custom_participant_id === participantId && !p.left_at);
}

async function download(url: string): Promise<string | null> {
	if (!url.startsWith("https://")) return null;
	const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
	return response.ok ? response.text() : null;
}

/** Null while RealtimeKit has not produced the file yet (it answers with an error until then). */
export async function fetchProviderTranscript(env: CloudflareEnv, sessionId: string): Promise<string | null> {
	const data = await call<{ transcript_download_url?: string }>(env, `/sessions/${encodeURIComponent(sessionId)}/transcript`).catch(() => null);
	return data?.transcript_download_url ? download(data.transcript_download_url) : null;
}

export async function fetchProviderSummary(env: CloudflareEnv, sessionId: string): Promise<string | null> {
	const data = await call<{ summaryDownloadUrl?: string; summary_download_url?: string }>(env, `/sessions/${encodeURIComponent(sessionId)}/summary`).catch(() => null);
	const url = data?.summaryDownloadUrl ?? data?.summary_download_url;
	return url ? download(url) : null;
}

/** The call's written messages as CSV, or null while they cannot be fetched. */
export async function fetchProviderChat(env: CloudflareEnv, sessionId: string): Promise<string | null> {
	const data = await call<{ chat_download_url?: string }>(env, `/sessions/${encodeURIComponent(sessionId)}/chat`).catch((error) => { console.warn("Meeting chat unavailable", sessionId, error); return null; });
	return data?.chat_download_url ? download(data.chat_download_url) : null;
}
