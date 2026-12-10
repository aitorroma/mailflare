"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronDown, FileVideoCamera, Plus, Search, Settings } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { formatUserDate } from "@/lib/time/utils";
import StatusBadge from "./status-badge";
import SummarySettings from "./summary-settings";
import { MEETINGS_KEY, meetingRequest, type MeetingListItem } from "./utils";

const field = "h-10 rounded-xl border border-neutral-200 bg-white px-3 text-sm focus:border-blue-500 focus:outline-none";
const square = "flex h-10 w-10 items-center justify-center rounded-xl border border-neutral-200 text-neutral-700 hover:bg-neutral-50";
const LANGUAGES = [["es", "Español"], ["ca", "Català"], ["en", "English"], ["fr", "Français"], ["de", "Deutsch"], ["it", "Italiano"], ["pt", "Português"]];
const FILTERS = ["all", "active", "ended", "archived"] as const;
const GROUPS = ["today", "yesterday", "week", "older"] as const;

function group(date: Date, now = new Date()): (typeof GROUPS)[number] {
	const day = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
	const ago = Math.round((day(now) - day(date)) / 86_400_000);
	if (ago <= 0) return "today";
	if (ago === 1) return "yesterday";
	return ago < 7 ? "week" : "older";
}

export default function MeetingList({ selected }: { selected: string | null }) {
	const { t } = useLanguage();
	const router = useRouter();
	const queryClient = useQueryClient();
	const [input, setInput] = useState("");
	const [search, setSearch] = useState("");
	const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
	const [panel, setPanel] = useState<"" | "new" | "settings">("");
	const [title, setTitle] = useState("");
	const [language, setLanguage] = useState("es");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	useEffect(() => {
		const timer = setTimeout(() => setSearch(input.trim()), 300);
		return () => clearTimeout(timer);
	}, [input]);

	const meetings = useQuery({
		queryKey: [...MEETINGS_KEY, search],
		queryFn: () => meetingRequest<{ configured: boolean; meetings: MeetingListItem[] }>(`/api/meetings${search ? `?q=${encodeURIComponent(search)}` : ""}`),
		refetchInterval: 60_000,
	});

	async function create(event: React.FormEvent) {
		event.preventDefault();
		setBusy(true);
		setError("");
		try {
			const { meeting } = await meetingRequest<{ meeting: { id: string } }>("/api/meetings", { method: "POST", body: { title: title.trim(), language: language || null } });
			setTitle("");
			setPanel("");
			await queryClient.invalidateQueries({ queryKey: MEETINGS_KEY });
			if (meeting?.id) router.push(`/meetings/${meeting.id}`);
		} catch (err) {
			setError((err instanceof Error && err.message) || t("meetings.failed"));
		} finally {
			setBusy(false);
		}
	}

	const shown = (meetings.data?.meetings ?? []).filter((item) =>
		filter === "all" ? true : filter === "active" ? item.status === "live" || item.status === "idle" : item.status === filter);

	return (
		<div className="flex h-full flex-col gap-3 overflow-y-auto p-4">
			<div className="flex items-center gap-2">
				<h1 className="flex-1 text-2xl font-semibold text-neutral-900">{t("meetings.title")}</h1>
				<Link href="/calendar" className={square} aria-label={t("account.calendar")} title={t("account.calendar")}><CalendarDays size={17} /></Link>
				<button type="button" className={square} aria-label={t("meetings.summarySettings")} title={t("meetings.summarySettings")} aria-expanded={panel === "settings"} onClick={() => setPanel(panel === "settings" ? "" : "settings")}><Settings size={17} /></button>
				<button type="button" className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 hover:bg-blue-100" aria-label={t("meetings.new")} title={t("meetings.new")} aria-expanded={panel === "new"} onClick={() => setPanel(panel === "new" ? "" : "new")}><Plus size={19} /></button>
			</div>
			{meetings.data && !meetings.data.configured && <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{t("meetings.notConfigured")}</p>}
			{panel === "new" && (
				<form onSubmit={create} className="space-y-2 rounded-2xl border border-blue-200 bg-blue-50/50 p-3">
					<input className={`${field} w-full`} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("meetings.name")} aria-label={t("meetings.name")} maxLength={150} autoFocus />
					<div className="flex gap-2">
						<select className={`${field} flex-1`} value={language} onChange={(e) => setLanguage(e.target.value)} aria-label={t("meetings.language")}>
							{LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
							<option value="">{t("meetings.autoDetect")}</option>
						</select>
						<button type="submit" disabled={busy || !title.trim()} className="h-10 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-40">{t("meetings.create")}</button>
					</div>
					{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
				</form>
			)}
			{panel === "settings" && <SummarySettings />}
			<label className="relative block">
				<Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
				<input className={`${field} w-full pl-9`} type="search" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t("meetings.search")} aria-label={t("meetings.search")} />
			</label>
			<div className="flex flex-wrap gap-2">
				{FILTERS.map((name) => (
					<button key={name} type="button" aria-pressed={filter === name} onClick={() => setFilter(name)} className={`h-9 rounded-full border px-4 text-sm font-medium ${filter === name ? "border-blue-600 bg-blue-600 text-white" : "border-neutral-200 text-neutral-700 hover:bg-neutral-50"}`}>{t(`meetings.filter.${name}`)}</button>
				))}
			</div>
			{meetings.isError && <p role="alert" className="text-sm text-red-600">{t("meetings.failed")}</p>}
			{meetings.data && shown.length === 0 && <p className="py-8 text-center text-sm text-neutral-500">{t("meetings.empty")}</p>}
			{GROUPS.map((name) => {
				const items = shown.filter((item) => group(new Date(item.startedAt ?? item.createdAt)) === name);
				if (!items.length) return null;
				return (
					<details key={name} open className="group">
						<summary className="flex cursor-pointer list-none items-center gap-2 py-1 text-sm font-semibold text-neutral-800">
							<ChevronDown size={16} className="-rotate-90 transition-transform group-open:rotate-0" />{t(`meetings.group.${name}`)}<span className="font-normal text-neutral-400">• {items.length}</span>
						</summary>
						<ul className="mt-2 space-y-1.5">
							{items.map((item) => {
								const when = new Date(item.startedAt ?? item.createdAt);
								const time = (value: Date | string) => formatUserDate(value, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
								const parts = [
									name === "week" || name === "older" ? formatUserDate(when, { weekday: "short", day: "numeric", month: "short" }) : "",
									item.endedAt ? `${time(when)} – ${time(item.endedAt)}` : time(when),
									item.participants ? t("meetings.participantCount", { count: item.participants }) : "",
								].filter(Boolean);
								return (
									<li key={item.id}>
										<Link href={`/meetings/${item.id}`} aria-current={selected === item.id ? "page" : undefined} className={`flex items-center gap-3 rounded-xl border p-3 ${selected === item.id ? "border-blue-500 bg-blue-50" : "border-transparent hover:bg-neutral-50"}`}>
											<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><FileVideoCamera size={17} /></span>
											<span className="min-w-0 flex-1">
												<span className="block truncate text-sm font-semibold text-neutral-900">{item.title}</span>
												<span className="block truncate text-xs text-neutral-500">{parts.join(" · ")}</span>
											</span>
											<StatusBadge status={item.status} />
										</Link>
									</li>
								);
							})}
						</ul>
					</details>
				);
			})}
		</div>
	);
}
