"use client";

import { use, useEffect, useState } from "react";
import { useBranding } from "@/components/branding-provider";
import { useLanguage } from "@/components/language-provider";
import { formatDriveSize } from "@/lib/drive/utils";

type Room = { title: string; message: string; accepted: boolean; sender: string; email: string; booking: string | null; files: { id: string; name: string; size: number; contentType: string }[] };

/** A random id kept in this browser, only to tell visits apart. */
function visitorId() {
	try {
		const stored = localStorage.getItem("room-visitor") ?? crypto.randomUUID();
		localStorage.setItem("room-visitor", stored);
		return stored;
	} catch {
		return crypto.randomUUID();
	}
}

/** The proposal as the customer sees it. */
export default function ProposalPage({ params }: { params: Promise<{ token: string }> }) {
	const { token } = use(params);
	const { t } = useLanguage();
	const branding = useBranding();
	const [room, setRoom] = useState<Room | null>(null);
	const [missing, setMissing] = useState(false);
	const [name, setName] = useState("");
	const [accepted, setAccepted] = useState(false);
	const [failed, setFailed] = useState(false);
	const api = `/api/public/room/${encodeURIComponent(token)}`;
	const report = (kind: string, extra: Record<string, string> = {}) =>
		fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, visitor: visitorId(), ...extra }), keepalive: true });

	useEffect(() => {
		void fetch(api).then(async (response) => {
			if (!response.ok) throw new Error();
			setRoom((await response.json()) as Room);
			void report("view");
		}).catch(() => setMissing(true));
		// eslint-disable-next-line react-hooks/exhaustive-deps -- one visit per page load.
	}, [api]);

	if (missing) return <main className="safe-area flex min-h-dvh items-center justify-center bg-[#f6f8fc] p-6 text-center text-neutral-600">{t("room.gone")}</main>;
	if (!room) return <main className="safe-area min-h-dvh bg-[#f6f8fc]" aria-busy="true" />;

	return (
		<main className="safe-area min-h-dvh bg-[#f6f8fc] px-4 py-8 text-neutral-900">
			<div className="mx-auto max-w-2xl space-y-5">
				<header className="rounded-2xl bg-white p-6 text-center">
					<img src={branding.iconUrl} alt={branding.appName} className="mx-auto h-20 max-w-56 object-contain" />
					<h1 className="mt-4 text-2xl font-semibold">{room.title}</h1>
					<p className="mt-1 text-sm text-neutral-500">{room.sender} · {branding.appName}</p>
					{room.message && <p className="mt-4 whitespace-pre-line text-left text-sm leading-6 text-neutral-700">{room.message}</p>}
				</header>
				{!!room.files.length && (
					<ul className="divide-y divide-neutral-100 rounded-2xl bg-white p-2">
						{room.files.map((file) => (
							<li key={file.id} className="flex flex-wrap items-center gap-3 px-3 py-3">
								<span className="min-w-0 flex-1 truncate text-sm font-medium">{file.name}</span>
								<span className="text-xs text-neutral-400">{formatDriveSize(file.size)}</span>
								<a href={`${api}?file=${encodeURIComponent(file.id)}`} target="_blank" rel="noopener noreferrer" onClick={() => void report("file", { fileId: file.id })} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white">{t("room.view")}</a>
								<a href={`${api}?file=${encodeURIComponent(file.id)}&download=1`} onClick={() => void report("download", { fileId: file.id })} className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium">{t("drive.download")}</a>
							</li>
						))}
					</ul>
				)}
				<section className="space-y-3 rounded-2xl bg-white p-6">
					{room.accepted || accepted ? <p className="text-center font-semibold text-emerald-700">✅ {t("room.accepted")}</p> : (
						<form onSubmit={(event) => { event.preventDefault(); setFailed(false); void report("accept", { name: name.trim() }).then((response) => (response.ok ? setAccepted(true) : setFailed(true))).catch(() => setFailed(true)); }} className="flex flex-col gap-2 sm:flex-row">
							<input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder={t("room.yourName")} aria-label={t("room.yourName")} className="min-w-0 flex-1 rounded-xl border border-neutral-200 px-3 py-2 text-sm" />
							<button type="submit" disabled={!name.trim()} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{t("room.accept")}</button>
						</form>
					)}
					{failed && <p role="alert" className="text-sm text-red-600">{t("crm.failed")}</p>}
					<div className="flex flex-wrap justify-center gap-4 text-sm font-medium text-blue-600">
						{room.booking && <a href={`/book/${encodeURIComponent(room.booking)}`} className="hover:underline">{t("room.book")}</a>}
						<a href={`mailto:${room.email}`} className="hover:underline">{t("room.write")}</a>
					</div>
				</section>
				<p className="text-center text-xs text-neutral-400">{t("room.tracking", { name: branding.appName })}</p>
			</div>
		</main>
	);
}
