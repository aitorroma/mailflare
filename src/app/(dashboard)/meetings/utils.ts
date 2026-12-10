import { authFetch } from "@/lib/auth/client";

export type MeetingItem = { id: string; title: string; closed: boolean; path: string; createdAt: string };
export type MeetingCall = {
	id: string;
	startedAt: string | null;
	endedAt: string | null;
	participants: string[];
	transcript: { ms: number; speaker: string; text: string }[] | null;
	summary: string | null;
	chat?: { at: string | null; speaker: string; text: string }[];
};
export type MeetingDetail = MeetingItem & { sessions: MeetingCall[] };

export async function meetingRequest<T>(path: string, init?: { method: string; body?: unknown }): Promise<T> {
	const response = await authFetch(path, init ? { method: init.method, headers: { "Content-Type": "application/json" }, body: init.body ? JSON.stringify(init.body) : undefined } : undefined);
	const data = (await response.json().catch(() => ({}))) as T & { error?: string };
	if (!response.ok) throw new Error(data.error ?? "");
	return data;
}

export const copyInvite = (path: string) => navigator.clipboard.writeText(new URL(path, window.location.origin).toString());
