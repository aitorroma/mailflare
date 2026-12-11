"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/components/language-provider";
import type { Stage } from "@/lib/crm/types";
import { crmFetch, shortDate } from "./api";

type Room = { id: string; title: string; token: string; status: "open" | "accepted" | "closed"; acceptedBy: string | null; expiresAt: string | null; score: number; views: number; events: { id: string; kind: "view" | "file" | "download" | "accept"; file: string | null; at: string }[] };
type Data = { rooms: Room[]; files: { id: string; name: string }[] };

const input = "mt-1 block w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900";
const label = "block text-xs font-medium text-neutral-500";

/** The proposal pages of an opportunity: publish one, copy its link and see what the customer did with it. */
export function ProposalRooms({ opportunityId, title, stages, onChanged }: { opportunityId: string; title: string; stages: Stage[]; onChanged: () => void }) {
	const { t } = useLanguage();
	const [data, setData] = useState<Data | null>(null);
	const [form, setForm] = useState<{ title: string; message: string; files: string[]; callOnOpen: boolean; stageOnOpen: string; stageOnAccept: string; days: string } | null>(null);
	const [copied, setCopied] = useState("");
	const [failed, setFailed] = useState(false);

	const load = useCallback(() => crmFetch<Data>(`/api/crm/rooms?${new URLSearchParams({ opportunityId })}`).then(setData).catch(() => setFailed(true)), [opportunityId]);
	useEffect(() => { void load(); }, [load]);

	const start = () => setForm({
		title, message: "", files: [], callOnOpen: true, days: "30",
		stageOnOpen: "", stageOnAccept: stages.find((stage) => stage.kind === "won")?.id ?? "",
	});

	async function send(body: Record<string, unknown>) {
		setFailed(false);
		try {
			await crmFetch("/api/crm/rooms", body);
			setForm(null);
			await load();
			onChanged();
		} catch {
			setFailed(true);
		}
	}

	const copy = (token: string) => void navigator.clipboard.writeText(`${window.location.origin}/p/${token}`).then(() => setCopied(token));

	return (
		<div className="space-y-3">
			{failed && <p role="alert" className="text-sm text-red-600">{t("crm.failed")}</p>}
			{!form && <button type="button" onClick={start} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">{t("room.new")}</button>}
			{form && (
				<form onSubmit={(event) => { event.preventDefault(); void send({ opportunityId, ...form, stageOnOpen: form.stageOnOpen || null, stageOnAccept: form.stageOnAccept || null, days: Number(form.days) || null }); }} className="space-y-3 rounded-2xl border border-neutral-200 p-4">
					<label className={label}>{t("room.title")}<input required maxLength={200} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className={input} /></label>
					<label className={label}>{t("room.message")}<textarea rows={3} maxLength={4000} value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} className={input} /></label>
					<fieldset className={label}>
						<legend>{t("room.files")}</legend>
						<div className="mt-1 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-neutral-200 p-2">
							{data?.files.map((file) => (
								<label key={file.id} className="flex items-center gap-2 text-sm font-normal text-neutral-800">
									<input type="checkbox" checked={form.files.includes(file.id)} onChange={(event) => setForm({ ...form, files: event.target.checked ? [...form.files, file.id] : form.files.filter((id) => id !== file.id) })} />
									<span className="truncate">{file.name}</span>
								</label>
							))}
							{data && !data.files.length && <p className="text-sm font-normal">{t("room.noFiles")} <Link href="/drive" className="text-blue-600 underline">Drive</Link></p>}
						</div>
					</fieldset>
					<label className="flex items-center gap-2 text-sm text-neutral-700"><input type="checkbox" checked={form.callOnOpen} onChange={(event) => setForm({ ...form, callOnOpen: event.target.checked })} />{t("room.callOnOpen")}</label>
					<div className="grid gap-3 sm:grid-cols-3">
						{(["stageOnOpen", "stageOnAccept"] as const).map((field) => (
							<label key={field} className={label}>{t(`room.${field}`)}
								<select value={form[field]} onChange={(event) => setForm({ ...form, [field]: event.target.value })} className={input}>
									<option value="">{t("room.stay")}</option>
									{stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.name}</option>)}
								</select>
							</label>
						))}
						<label className={label}>{t("room.days")}<input type="number" min={1} max={365} value={form.days} onChange={(event) => setForm({ ...form, days: event.target.value })} className={input} /></label>
					</div>
					<div className="flex gap-2">
						<button type="submit" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">{t("room.publish")}</button>
						<button type="button" onClick={() => setForm(null)} className="rounded-xl border border-neutral-200 px-4 py-2 text-sm">{t("contacts.enrich.cancel")}</button>
					</div>
				</form>
			)}
			{data?.rooms.map((room) => (
				<article key={room.id} className="space-y-2 rounded-2xl border border-neutral-200 p-4">
					<div className="flex flex-wrap items-center gap-2">
						<p className="min-w-0 flex-1 truncate text-sm font-semibold text-neutral-900">{room.title}</p>
						<span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${room.score >= 60 ? "bg-emerald-100 text-emerald-800" : room.score >= 20 ? "bg-amber-100 text-amber-800" : "bg-neutral-100 text-neutral-600"}`}>{t("room.score")} {room.score}</span>
					</div>
					<p className="text-xs text-neutral-500">{t(`room.status.${room.status}`)}{room.acceptedBy ? ` · ${room.acceptedBy}` : ""} · {t("room.views")}: {room.views}{room.expiresAt ? ` · ${t("room.until")} ${shortDate(room.expiresAt)}` : ""}</p>
					{room.status !== "closed" && (
						<div className="flex flex-wrap gap-2">
							<button type="button" onClick={() => copy(room.token)} className="rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">{copied === room.token ? t("contacts.copied") : t("room.copy")}</button>
							<a href={`/p/${room.token}`} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs">{t("room.preview")}</a>
							<button type="button" onClick={() => void send({ close: room.id })} className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs text-red-600">{t("room.revoke")}</button>
						</div>
					)}
					{!!room.events.length && (
						<ul className="space-y-1 border-t border-neutral-100 pt-2 text-xs text-neutral-600">
							{room.events.map((event) => <li key={event.id}>{new Date(event.at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })} · {t(`room.event.${event.kind}`)}{event.file ? `: ${event.file}` : ""}</li>)}
						</ul>
					)}
				</article>
			))}
		</div>
	);
}
