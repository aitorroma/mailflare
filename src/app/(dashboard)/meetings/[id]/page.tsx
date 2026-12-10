"use client";

import Link from "next/link";
import ReactMarkdown from "react-markdown";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useBranding } from "@/components/branding-provider";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { formatOffset } from "@/lib/meetings/transcript-utils";
import { formatUserDate } from "@/lib/time/utils";
import { copyInvite, meetingRequest, type MeetingCall, type MeetingDetail } from "../utils";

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
	const path = `/api/meetings/${encodeURIComponent(id)}`;

	const load = useCallback(async () => {
		setBusy(true);
		try {
			setMeeting((await meetingRequest<{ meeting: MeetingDetail }>(path)).meeting);
			setError("");
		} catch {
			setError(t("meetings.failed"));
		} finally {
			setBusy(false);
		}
	}, [path, t]);

	useEffect(() => { void load(); }, [load]);

	async function change(method: "PATCH" | "DELETE") {
		if (method === "DELETE" && !window.confirm(t("meetings.deleteConfirm"))) return;
		try {
			await meetingRequest(path, { method });
			if (method === "DELETE") router.push("/meetings");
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

	return (
		<div className="mx-auto w-full max-w-3xl space-y-5 p-4 sm:p-8">
			<Link href="/meetings" className="text-sm text-neutral-500">← {t("meetings.back")}</Link>
			{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
			{meeting && (
				<>
					{newTitle === null ? (
						<div className="flex flex-wrap items-center gap-3">
							<h1 className="text-2xl font-semibold text-neutral-900">{meeting.title}</h1>
							<button type="button" className="text-sm text-blue-600 hover:underline" onClick={() => setNewTitle(meeting.title)}>{t("meetings.rename")}</button>
						</div>
					) : (
						<form onSubmit={rename} className="flex flex-wrap items-center gap-2">
							<input className="h-10 min-w-48 flex-1 rounded-xl border border-neutral-200 px-3 text-lg" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} aria-label={t("meetings.name")} maxLength={150} autoFocus />
							<Button type="submit" size="sm" disabled={!newTitle.trim()}>{t("meetings.save")}</Button>
							<Button type="button" size="sm" variant="outline" onClick={() => setNewTitle(null)}>{t("meetings.cancel")}</Button>
						</form>
					)}
					<div className="flex flex-wrap gap-2">
						{!meeting.closed && <a href={meeting.path} target="_blank" rel="noopener" className="inline-flex items-center rounded-full bg-blue-600 px-5 py-1.5 text-sm font-semibold text-white hover:bg-blue-500">{t("meetings.join")}</a>}
						{!meeting.closed && <Button size="sm" variant="outline" onClick={() => void copyInvite(meeting.path).then(() => setCopied(true))}>{copied ? t("meetings.copied") : t("meetings.copyLink")}</Button>}
						<Button size="sm" variant="outline" disabled={busy} onClick={() => void load()}>{t("meetings.refresh")}</Button>
						{!meeting.closed && <Button size="sm" variant="outline" onClick={() => void change("PATCH")}>{t("meetings.close")}</Button>}
						<Button size="sm" variant="outline" onClick={() => void change("DELETE")}>{t("meetings.delete")}</Button>
					</div>
					{meeting.sessions.length === 0 && <p className="text-sm text-neutral-500">{t("meetings.noCalls")}</p>}
					{meeting.sessions.map((call) => (
						<section key={call.id} className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-5">
							<h2 className="font-medium text-neutral-900">
								{call.startedAt ? formatUserDate(call.startedAt, { dateStyle: "full", timeStyle: "short", hourCycle: "h23" }) : ""}
								{!call.endedAt && <span className="ml-2 text-xs text-green-700">{t("meetings.live")}</span>}
							</h2>
							{call.participants.length > 0 && <p className="text-sm text-neutral-600">{t("meetings.participants")}: {call.participants.join(", ")}</p>}
							{call.endedAt && (
								<div className="flex flex-wrap gap-2">
									<Button size="sm" variant="outline" disabled={!call.summary && !call.transcript?.length} onClick={() => void exportPdf(call, false)}>PDF</Button>
									<Button size="sm" variant="outline" disabled={!call.transcript?.length} onClick={() => void exportPdf(call, true)}>{t("meetings.pdfWithTranscript")}</Button>
									<Button size="sm" variant="outline" disabled={!!rewriting || !call.transcript?.length} onClick={() => void rewrite(call.id)}>{rewriting === call.id ? t("meetings.rewriting") : t("meetings.rewrite")}</Button>
								</div>
							)}
							<h3 className="text-sm font-semibold text-neutral-800">{t("meetings.summary")}</h3>
							<div className="space-y-2 rounded-xl bg-neutral-50 p-4 text-sm text-neutral-700 [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_strong]:font-semibold">
								{/* Written from what participants said: no links or images are made clickable. */}
								{call.summary === null ? <p className="text-neutral-500">{t("meetings.pending")}</p> : call.summary === "" ? <p className="text-neutral-500">{t("meetings.noSpeech")}</p> : <ReactMarkdown disallowedElements={["a", "img"]} unwrapDisallowed>{call.summary}</ReactMarkdown>}
							</div>
							{!!call.chat?.length && (
								<>
									<h3 className="text-sm font-semibold text-neutral-800">Chat</h3>
									{/* Typed by participants: shown as plain text, never as links. */}
									<div className="max-h-[30vh] space-y-1.5 overflow-y-auto break-words text-sm text-neutral-700">
										{call.chat.map((line, index) => (
											<p key={index}>{line.at && <span className="mr-2 text-xs tabular-nums text-neutral-400">{formatUserDate(line.at, { timeStyle: "short", hourCycle: "h23" })}</span>}<span className="font-medium">{line.speaker}:</span> {line.text}</p>
										))}
									</div>
								</>
							)}
							<h3 className="text-sm font-semibold text-neutral-800">{t("meetings.transcript")}</h3>
							{call.transcript === null && <p className="text-sm text-neutral-500">{t("meetings.pending")}</p>}
							{call.transcript?.length === 0 && <p className="text-sm text-neutral-500">{t("meetings.noSpeech")}</p>}
							<div className="max-h-[50vh] space-y-1.5 overflow-y-auto text-sm text-neutral-700">
								{call.transcript?.map((line, index) => (
									<p key={index}><span className="mr-2 text-xs tabular-nums text-neutral-400">{formatOffset(line.ms)}</span><span className="font-medium">{line.speaker}:</span> {line.text}</p>
								))}
							</div>
						</section>
					))}
				</>
			)}
		</div>
	);
}
