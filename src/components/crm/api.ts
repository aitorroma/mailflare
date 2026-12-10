import { authFetch } from "@/lib/auth/client";

export async function crmFetch<T>(path: string, body?: unknown, method = body ? "POST" : "GET"): Promise<T> {
	const response = await authFetch(path, method === "GET" ? undefined : { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
	const data = (await response.json().catch(() => ({}))) as T & { error?: string };
	if (!response.ok) throw new Error(data.error ?? "");
	return data;
}

export const money = (cents: number, currency = "EUR") => new Intl.NumberFormat("es-ES", { style: "currency", currency, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

export const shortDate = (value: string) => new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });

export const STALE_DAYS = 14;
export const isStale = (lastActivityAt: string) => Date.now() - new Date(lastActivityAt).getTime() > STALE_DAYS * 86_400_000;
