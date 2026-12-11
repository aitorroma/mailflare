import { authFetch } from "@/lib/auth/client";
import type { Task, TaskPriority } from "@/lib/tasks/model";

export const send = (method: string, body?: unknown, path = "") =>
	authFetch(`/api/tasks${path}`, body ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { method });

export const PRIORITY_COLOR: Record<TaskPriority, string> = { p1: "#dc2626", p2: "#ea580c", p3: "#2563eb", p4: "#a3a3a3" };

export const today = () => new Date().toLocaleDateString("sv-SE");

export function dueLabel(task: Pick<Task, "dueDate" | "dueTime">, locale: string): string {
	if (!task.dueDate) return "";
	const day = new Date(`${task.dueDate}T00:00`).toLocaleDateString(locale, { day: "numeric", month: "short" });
	return task.dueTime ? `${day} ${task.dueTime}` : day;
}

export const fieldClass = "w-full min-w-0 rounded-lg border border-neutral-200 bg-white px-2 py-1.5 text-sm text-neutral-800";
