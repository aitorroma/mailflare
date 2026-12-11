"use client";

import Link from "next/link";
import ReactMarkdown from "react-markdown";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, CheckSquare2, Clock, FileText, FileVideoCamera, Link2, List, MoreHorizontal, Pencil, Sparkles, UsersRound } from "@/components/icons";
import { readSummary } from "@/lib/meetings/summary-sections";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useBranding } from "@/components/branding-provider";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { formatOffset, groupTranscript } from "@/lib/meetings/transcript-utils";
import { formatUserDate } from "@/lib/time/utils";
import { copyInvite, meetingRequest, type MeetingCall, type MeetingDetail, MEETINGS_KEY, minutes } from "../utils";
import StatusBadge from "../status-badge";

/** The branding icon may be WebP, JPEG or SVG, and a PDF only takes the browser's PNG of it. */
async function loadAsPng(url: string): Promise<Uint8Array | null> {
	const image = new Image();
	image.src = url;
	await image.decode();
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 192;
	const scale = Math.min(192 / (image.naturalWidth || 192), 192 / (image.naturalHeight || 192));
	const width = (image.naturalWidth || 192) * scale;
	const height = (image.naturalHeight || 192) * scale;
	canvas.getContext("2d")?.drawImage(image, (192 - width) / 2, (192 - height) / 2, width, height);
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
	return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

export default function MeetingPage() {
	const { t } = useLanguage();
	const { appName, iconUrl } = useBranding();
	const router = useRouter();
	const { id } = useParams<{ id: string }>();
	const [meeting, setMeeting] = useState<MeetingDetail | null>(null);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const [copied, setCopied] = useState(false);
	const [newTitle, setNewTitle] = useState<string | null>(null);
	const [rewriting, setRewriting] = useState("");
	const [chosen, setChosen] = useState("");
	const [sent, setSent] = useState<string[]>([]);
	const [tab, setTab] = useState<"summary" | "transcript" | "tasks" | "participants">("summary");
	const queryClient = useQueryClient();
	const path = `/api/meetings/${encodeURIComponent(id)}`;

	const load = useCallback(async () => {
		setBusy(true);
		try {
			setMeeting((await meetingRequest<{ meeting: MeetingDetail }>(path)).meeting);
			setError("");
			// The list beside it shows the title, status and latest call.
			void queryClient.invalidateQueries({ queryKey: MEETINGS_KEY });
		} catch {
			setError(t("meetings.failed"));
		} finally {
			setBusy(false);
		}
	}, [path, t, queryClient]);

	useEffect(() => { void load(); }, [load]);

	async function change(method: "PATCH" | "DELETE") {
		if (!window.confirm(t(method === "DELETE" ? "meetings.deleteConfirm" : "meetings.archiveConfirm"))) return;
		try {
			await meetingRequest(path, { method });
			if (method === "DELETE") { await queryClient.invalidateQueries({ queryKey: MEETINGS_KEY }); router.push("/meetings"); }
			else await load();
		} catch (err) {
			setError((err instanceof Error && err.message) || t("meetings.failed"));
		}
	}

	async function rewrite(sessionId: string) {
		setRewriting(sessionId);
		setError("");
		try {
			await meetingRequest(`${path}/summary`, { method: "POST", body: { sessionId } });
			await load();
		} catch (err) {
			setError((err instanceof Error && err.message) || t("meetings.failed"));
		} finally {
			setRewriting("");
		}
	}

	async function exportPdf(call: MeetingCall, withTranscript: boolean) {
		if (!meeting) return;
		try {
			// Loaded on demand: the PDF library is only needed here.
			const { buildMinutesPdf, downloadPdf } = await import("../pdf");
			const date = call.startedAt ? formatUserDate(call.startedAt, { dateStyle: "full", timeStyle: "short", hourCycle: "h23" }) : "";
			const logo = await loadAsPng(iconUrl).catch(() => null);
			const labels = { minutes: t("meetings.minutes"), date: t("meetings.date"), duration: t("meetings.duration"), participants: t("meetings.participants"), transcript: t("meetings.transcript") };
			const bytes = await buildMinutesPdf({ title: meeting.title, date, brand: appName, logo, call, withTranscript, labels });
			downloadPdf(bytes, `${meeting.title} ${call.startedAt?.slice(0, 10) ?? ""}`);
		} catch {
			setError(t("meetings.failed"));
		}
	}

	async function toTasks(title: string) {
		try {
			await meetingRequest("/api/tasks", { method: "POST", body: { title, meetingId: id } });
			setSent((current) => [...current, title]);
		} catch {
			setError(t("meetings.failed"));
		}
	}

	async function tick(sessionId: string, task: string, done: boolean) {
		// Shown at once, and put back by the reload if saving fails.
		setMeeting((current) => current && { ...current, sessions: current.sessions.map((call) => call.id !== sessionId ? call : { ...call, tasksDone: done ? [...(call.tasksDone ?? []), task] : (call.tasksDone ?? []).filter((key) => key !== task) }) });
		try {
			await meetingRequest(`${path}/summary`, { method: "PATCH", body: { sessionId, task, done } });
		} catch {
			setError(t("meetings.failed"));
			await load();
		}
	}

	async function rename(event: React.FormEvent) {
		event.preventDefault();
		if (!newTitle?.trim()) return;
		try {
			await meetingRequest(path, { method: "PATCH", body: { title: newTitle.trim() } });
			setNewTitle(null);
			await load();
		} catch (err) {
			setError((err instanceof Error && err.message) || t("meetings.failed"));
		}
	}

	const call = meeting?.sessions.find((item) => item.id === chosen) ?? meeting?.sessions[0];
	const view = readSummary(call?.summary ?? "");
	const action = "inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-200 px-4 text-sm font-semibold text-neutral-800 hover:bg-neutral-50";
	const menuItem = "block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-neutral-50 disabled:opacity-40";
	const small = "rounded-lg border border-neutral-200 px-2 py-1.5 sm:px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40";
	const prose = "space-y-2 text-sm leading-6 text-neutral-700 [&_li]:ml-5 [&_li]:list-disc [&_strong]:font-semibold";
	// Written from what participants said: no links or images are made clickable.
	const markdown = (text: string) => <ReactMarkdown disallowedElements={["a", "img"]} unwrapDisallowed>{text}</ReactMarkdown>;
	const title = (icon: React.ReactNode, text: string) => <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-neutral-900">{icon}{text}</h2>;
	const note = (text: string) => <p className="text-sm text-neutral-500">{text}</p>;

	const tasks = call && view.tasks.length > 0 && (
		<section>
			{title(<CheckSquare2 size={18} />, t("meetings.actions"))}
			<ul className="divide-y divide-neutral-100">
				{view.tasks.map((task, index) => {
					const done = call.tasksDone?.includes(task.key) ?? false;
					return (
						<li key={index} className="flex items-center gap-3 py-2.5">
							<label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-sm">
								<input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600" checked={done} onChange={(e) => void tick(call.id, task.key, e.target.checked)} />
								<span className={done ? "text-neutral-400 line-through" : "text-neutral-800"}>{task.text}</span>
							</label>
							<button type="button" disabled={sent.includes(task.key)} onClick={() => void toTasks(task.key)} className="shrink-0 text-xs font-medium text-blue-600 hover:underline disabled:text-neutral-400 disabled:no-underline">{sent.includes(task.key) ? t("tasks.sent") : t("tasks.send")}</button>
							{task.when && <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 py-1 text-xs text-neutral-600"><CalendarDays size={13} />{task.when}</span>}
						</li>
					);
				})}
			</ul>
		</section>
	);

	return (
		<div className="space-y-4 p-4 sm:p-6">
			<Link href="/meetings" className="inline-flex items-center gap-2 text-sm text-neutral-500 hover:text-neutral-800"><ArrowLeft size={15} />{t("meetings.back")}</Link>
			{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
			{meeting && (
				<>
					<div className="flex flex-wrap items-center gap-3">
						{newTitle === null ? (
							<div className="flex w-full min-w-0 items-center gap-3 sm:w-auto sm:flex-1">
								<h1 className="line-clamp-2 min-w-0 break-words text-2xl font-semibold text-neutral-900">{meeting.title}</h1>
								<button type="button" className="inline-flex shrink-0 items-center gap-1.5 p-1 text-sm font-medium text-blue-600 hover:underline" aria-label={t("meetings.rename")} onClick={() => setNewTitle(meeting.title)}><Pencil size={14} /><span className="hidden sm:inline">{t("meetings.rename")}</span></button>
							</div>
						) : (
							<form onSubmit={rename} className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:flex-1">
								<input className="h-10 min-w-48 flex-1 rounded-xl border border-neutral-200 px-3 text-lg" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} aria-label={t("meetings.name")} maxLength={150} autoFocus />
								<Button type="submit" size="sm" disabled={!newTitle.trim()}>{t("meetings.save")}</Button>
								<Button type="button" size="sm" variant="outline" onClick={() => setNewTitle(null)}>{t("meetings.cancel")}</Button>
							</form>
						)}
						{!meeting.closed && (
							<>
								{/* A full page load: only /meet is served with camera and microphone allowed. */}
								<a href={meeting.path} target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-500"><FileVideoCamera size={16} />{t("meetings.join")}</a>
								<button type="button" className={action} onClick={() => void copyInvite(meeting.path).then(() => setCopied(true))}><Link2 size={16} />{copied ? t("meetings.copied") : t("meetings.share")}</button>
							</>
						)}
						<details className="relative">
							<summary className={`${action} cursor-pointer list-none px-3`} aria-label={t("meetings.more")}><MoreHorizontal size={18} /></summary>
							<div className="absolute right-0 z-20 mt-1 w-48 rounded-xl border border-neutral-200 bg-white p-1 shadow-lg">
								<button type="button" className={menuItem} disabled={busy} onClick={() => void load()}>{t("meetings.refresh")}</button>
								{!meeting.closed && <button type="button" className={menuItem} onClick={() => void change("PATCH")}>{t("meetings.archive")}</button>}
								<button type="button" className={`${menuItem} text-red-600`} onClick={() => void change("DELETE")}>{t("meetings.delete")}</button>
							</div>
						</details>
					</div>

					{!call && note(t("meetings.noCalls"))}
					{call && (
						<>
							<section className="rounded-2xl border border-neutral-200 p-4">
								<div className="mb-3 flex items-center justify-between">
									{title(<Clock size={18} />, t("meetings.history"))}
									<span className="text-xs text-neutral-500">{t("meetings.sessionCount", { count: meeting.sessions.length })}</span>
								</div>
								<ul className="max-h-72 space-y-1.5 overflow-y-auto sm:max-h-44">
									{meeting.sessions.map((item) => (
										<li key={item.id}>
											<button type="button" onClick={() => setChosen(item.id)} aria-pressed={item.id === call.id} className={`flex w-full flex-wrap items-center gap-x-6 gap-y-1 rounded-xl border px-4 py-2.5 text-left text-sm ${item.id === call.id ? "border-blue-500 bg-blue-50" : "border-neutral-200 hover:bg-neutral-50"}`}>
												<span className="flex min-w-48 flex-1 items-center gap-2 font-medium text-neutral-900"><CalendarDays size={15} />{item.startedAt ? formatUserDate(item.startedAt, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : ""}</span>
												<span className="flex items-center gap-2 text-neutral-600"><UsersRound size={15} />{t("meetings.participantCount", { count: item.participants.length })}</span>
												<span className="flex w-20 items-center gap-2 text-neutral-600"><Clock size={15} />{minutes(item.startedAt, item.endedAt) || "—"}</span>
												<StatusBadge status={item.endedAt ? "ended" : "live"} />
											</button>
										</li>
									))}
								</ul>
							</section>

							<div role="tablist" className="grid grid-cols-4 border-b border-neutral-200 sm:flex sm:flex-wrap sm:gap-1">
								{([["summary", FileText], ["transcript", List], ["tasks", CheckSquare2], ["participants", UsersRound]] as const).map(([name, Icon]) => (
									<button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)} className={`-mb-px flex min-w-0 flex-col items-center gap-1 border-b-2 py-2 text-[11px] font-medium sm:flex-row sm:gap-2 sm:px-4 sm:py-3 sm:text-sm ${tab === name ? "border-blue-600 text-blue-600" : "border-transparent text-neutral-600 hover:text-neutral-900"}`}>
										<Icon size={16} />{t(name === "summary" ? "meetings.summary" : name === "transcript" ? "meetings.transcript" : name === "tasks" ? "meetings.tasks" : "meetings.participants")}
									</button>
								))}
							</div>
							{call.endedAt && (
								<div className="grid grid-cols-[auto_1fr_1fr] gap-1.5 sm:flex sm:justify-end sm:gap-2">
									<button type="button" className={small} disabled={!call.summary && !call.transcript?.length} onClick={() => void exportPdf(call, false)}>PDF</button>
									<button type="button" className={small} disabled={!call.transcript?.length} onClick={() => void exportPdf(call, true)}>{t("meetings.pdfWithTranscript")}</button>
									<button type="button" className={small} disabled={!!rewriting || !call.transcript?.length} onClick={() => void rewrite(call.id)}>{rewriting === call.id ? t("meetings.rewriting") : t("meetings.rewrite")}</button>
								</div>
							)}

							{tab === "summary" && (
								call.summary === null ? note(t("meetings.pending")) : call.summary === "" ? note(t("meetings.noSpeech")) : (
									<div className="space-y-5">
										{view.overview && (
											<section className="rounded-2xl bg-blue-50 p-5">
												{title(<Sparkles size={18} className="text-blue-600" />, t("meetings.overview"))}
												<div className={prose}>{markdown(view.overview)}</div>
											</section>
										)}
										{view.sections.map((section, index) => (
											<section key={index} className="border-b border-neutral-100 pb-4">
												{section.title && title(<List size={18} />, section.title)}
												<div className={prose}>{markdown(section.body)}</div>
											</section>
										))}
										{tasks}
									</div>
								)
							)}
							{tab === "tasks" && (tasks || note(call.summary === null ? t("meetings.pending") : t("meetings.noTasks")))}
							{tab === "participants" && (call.participants.length ? (
								<ul className="space-y-2">
									{call.participants.map((name, index) => (
										<li key={index} className="flex items-center gap-3 text-sm text-neutral-800"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 font-semibold text-blue-700">{name.charAt(0).toUpperCase()}</span>{name}</li>
									))}
								</ul>
							) : note(t("meetings.noParticipants")))}
							{tab === "transcript" && (
								<div className="space-y-4">
									{!!call.chat?.length && (
										<section className="rounded-2xl bg-neutral-50 p-4">
											<h2 className="mb-2 text-sm font-semibold text-neutral-800">Chat</h2>
											{/* Typed by participants: shown as plain text, never as links. */}
											<div className="space-y-1.5 break-words text-sm text-neutral-700">
												{call.chat.map((line, index) => (
													<p key={index}>{line.at && <span className="mr-2 text-xs tabular-nums text-neutral-400">{formatUserDate(line.at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}</span>}<span className="font-medium">{line.speaker}:</span> {line.text}</p>
												))}
											</div>
										</section>
									)}
									{call.transcript === null && note(t("meetings.pending"))}
									{call.transcript?.length === 0 && note(t("meetings.noSpeech"))}
									<div className="space-y-1.5 text-sm text-neutral-700">
										{groupTranscript(call.transcript ?? []).map((line, index) => (
											<p key={index}><span className="mr-2 text-xs tabular-nums text-neutral-400">{line.at ? formatUserDate(new Date(line.at), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) : formatOffset(line.ms)}</span><span className="font-medium">{line.speaker}:</span> {line.text}</p>
										))}
									</div>
								</div>
							)}
						</>
					)}
				</>
			)}
		</div>
	);
}
