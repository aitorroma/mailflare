"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authFetch } from "@/lib/auth/client";

type Vacation = { active: boolean; from: string | null; to: string | null; subject: string | null; message: string | null; addresses: string[] };

/** One switch for being away: automatic replies on every personal mailbox and no bookings on those days. */
export function VacationMode() {
	const { t } = useLanguage();
	const [state, setState] = useState<Vacation | null>(null);
	const [form, setForm] = useState({ from: "", to: "", subject: "", message: "" });
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	function apply(data: Vacation) {
		setState(data);
		setForm((current) => ({
			from: data.from ?? current.from,
			to: data.to ?? current.to,
			subject: data.subject ?? (current.subject || t("settings.vacation.defaultSubject")),
			message: data.message ?? (current.message || t("settings.vacation.defaultMessage")),
		}));
	}

	async function send(init?: { method: "PUT" | "DELETE"; body?: unknown }) {
		setBusy(true);
		setError("");
		try {
			const response = await authFetch("/api/vacation", init ? { method: init.method, headers: { "Content-Type": "application/json" }, body: init.body ? JSON.stringify(init.body) : undefined } : undefined);
			const data = (await response.json().catch(() => ({}))) as Vacation & { error?: string };
			if (!response.ok) throw new Error(data.error);
			apply(data);
		} catch (cause) {
			setError((cause instanceof Error && cause.message) || t("settings.vacation.failed"));
		} finally {
			setBusy(false);
		}
	}

	// eslint-disable-next-line react-hooks/exhaustive-deps -- loads once.
	useEffect(() => { void send(); }, []);

	const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: event.target.value });

	if (!state) return error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null;
	return (
		<form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void send({ method: "PUT", body: { ...form, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } }); }}>
			{state.active && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">{t("settings.vacation.active", { from: state.from ?? "", to: state.to ?? "" })}</p>}
			<div className="grid gap-3 sm:grid-cols-2">
				<label className="text-sm text-neutral-600">{t("settings.vacation.from")}<Input type="date" required value={form.from} onChange={set("from")} className="mt-1" /></label>
				<label className="text-sm text-neutral-600">{t("settings.vacation.to")}<Input type="date" required min={form.from} value={form.to} onChange={set("to")} className="mt-1" /></label>
			</div>
			<label className="block text-sm text-neutral-600">{t("settings.vacation.subject")}<Input value={form.subject} onChange={set("subject")} maxLength={200} className="mt-1" /></label>
			<label className="block text-sm text-neutral-600">{t("settings.vacation.message")}<textarea required value={form.message} onChange={set("message")} maxLength={4000} className="mt-1 block min-h-28 w-full rounded-xl border border-neutral-200 p-3 text-sm" /></label>
			<p className="text-xs text-neutral-500">{t("settings.vacation.applies", { addresses: state.addresses.join(", ") })}</p>
			<div className="flex flex-wrap gap-2">
				<Button type="submit" size="sm" disabled={busy}>{state.active ? t("settings.vacation.save") : t("settings.vacation.enable")}</Button>
				{state.active && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void send({ method: "DELETE" })}>{t("settings.vacation.disable")}</Button>}
			</div>
			{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
		</form>
	);
}
