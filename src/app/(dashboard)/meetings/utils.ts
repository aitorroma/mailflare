import { authFetch } from "@/lib/auth/client";

export type MeetingItem = { id: string; title: string; closed: boolean; path: string; createdAt: string };
export type MeetingListItem = MeetingItem & { status: "archived" | "idle" | "ended" | "live"; startedAt: string | null; endedAt: string | null; participants: number };
export type MeetingCall = {
	id: string;
	startedAt: string | null;
	endedAt: string | null;
	participants: string[];
	transcript: { ms: number; speaker: string; text: string }[] | null;
	summary: string | null;
	chat?: { at: string | null; speaker: string; text: string }[];
	tasksDone?: string[];
};
export type MeetingDetail = MeetingItem & { sessions: MeetingCall[] };

export async function meetingRequest<T>(path: string, init?: { method: string; body?: unknown }): Promise<T> {
	const response = await authFetch(path, init ? { method: init.method, headers: { "Content-Type": "application/json" }, body: init.body ? JSON.stringify(init.body) : undefined } : undefined);
	const data = (await response.json().catch(() => ({}))) as T & { error?: string };
	if (!response.ok) throw new Error(data.error ?? "");
	return data;
}

export const copyInvite = (path: string) => navigator.clipboard.writeText(new URL(path, window.location.origin).toString());

export const MEETINGS_KEY = ["meetings"];

export function minutes(start: string | null, end: string | null): string {
	if (!start || !end) return "";
	const total = Math.max(1, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60_000));
	return total < 60 ? `${total} min` : `${Math.floor(total / 60)} h ${total % 60} min`;
}
