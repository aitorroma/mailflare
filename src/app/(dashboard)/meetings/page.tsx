"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Copy, FileVideoCamera, Search } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { formatUserDate } from "@/lib/time/utils";
import SummarySettings from "./summary-settings";
import { copyInvite, meetingRequest, type MeetingItem } from "./utils";

const field = "h-10 rounded-xl border border-neutral-200 bg-white px-3 text-sm focus:border-blue-500 focus:outline-none";
const secondary = "inline-flex h-9 items-center gap-2 rounded-full border border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-700 hover:bg-neutral-50";
const LANGUAGES = [["es", "Español"], ["ca", "Català"], ["en", "English"], ["fr", "Français"], ["de", "Deutsch"], ["it", "Italiano"], ["pt", "Português"]];

export default function MeetingsPage() {
	const { t } = useLanguage();
	const [items, setItems] = useState<MeetingItem[] | null>(null);
	const [configured, setConfigured] = useState(true);
	const [title, setTitle] = useState("");
	const [language, setLanguage] = useState("es");
	const [query, setQuery] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [copied, setCopied] = useState("");

	const load = useCallback(async (search: string) => {
		try {
			const data = await meetingRequest<{ configured: boolean; meetings: MeetingItem[] }>(`/api/meetings${search ? `?q=${encodeURIComponent(search)}` : ""}`);
			setItems(data.meetings);
			setConfigured(data.configured);
		} catch {
			setError(t("meetings.failed"));
		}
	}, [t]);

	useEffect(() => {
		const timer = setTimeout(() => void load(query.trim()), query ? 300 : 0);
		return () => clearTimeout(timer);
	}, [query, load]);

	async function create(event: React.FormEvent) {
		event.preventDefault();
		setBusy(true);
		setError("");
		try {
			await meetingRequest("/api/meetings", { method: "POST", body: { title: title.trim(), language: language || null } });
			setTitle("");
			await load(query.trim());
		} catch (err) {
			setError((err instanceof Error && err.message) || t("meetings.failed"));
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="mx-auto w-full max-w-3xl space-y-6 p-4 sm:p-8">
			<header className="flex items-center gap-3">
				<span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-50 text-blue-600"><FileVideoCamera size={22} /></span>
				<h1 className="text-2xl font-semibold text-neutral-900">{t("meetings.title")}</h1>
			</header>
			{!configured && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{t("meetings.notConfigured")}</p>}
			<form onSubmit={create} className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
				<h2 className="mb-3 text-sm font-semibold text-neutral-800">{t("meetings.new")}</h2>
				<div className="flex flex-wrap items-center gap-2">
					<input className={`${field} min-w-48 flex-1`} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("meetings.name")} aria-label={t("meetings.name")} maxLength={150} />
					<select className={field} value={language} onChange={(e) => setLanguage(e.target.value)} aria-label={t("meetings.language")} title={t("meetings.language")}>
						{LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
						<option value="">{t("meetings.autoDetect")}</option>
					</select>
					<button type="submit" disabled={busy || !configured || !title.trim()} className="h-10 rounded-full bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40">{t("meetings.create")}</button>
				</div>
				{error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
			</form>
			<SummarySettings />
			<label className="relative block">
				<Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
				<input className={`${field} w-full pl-9`} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("meetings.search")} aria-label={t("meetings.search")} />
			</label>
			{items?.length === 0 && <p className="py-8 text-center text-sm text-neutral-500">{t("meetings.empty")}</p>}
			<ul className="space-y-3">
				{items?.map((item) => (
					<li key={item.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-neutral-200 bg-white p-4 transition hover:shadow-md">
						<Link href={`/meetings/${item.id}`} className="min-w-40 flex-1">
							<span className="block truncate font-semibold text-neutral-900">{item.title}</span>
							<span className="text-xs text-neutral-500">{formatUserDate(item.createdAt, { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" })}</span>
							{item.closed && <span className="ml-2 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-500">{t("meetings.closed")}</span>}
						</Link>
						{!item.closed && (
							<>
								<button type="button" className={secondary} onClick={() => void copyInvite(item.path).then(() => setCopied(item.id))}><Copy size={15} />{copied === item.id ? t("meetings.copied") : t("meetings.copyLink")}</button>
								{/* A full page load: only /meet is served with camera and microphone allowed. */}
								<a href={item.path} target="_blank" rel="noopener" className="inline-flex h-9 items-center gap-2 rounded-full bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-500"><FileVideoCamera size={15} />{t("meetings.join")}</a>
							</>
						)}
					</li>
				))}
			</ul>
		</div>
	);
}
