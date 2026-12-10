"use client";

import { useParams } from "next/navigation";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { FileVideoCamera } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";

const Room = lazy(() => import("./room"));

type RoomInfo = { title: string; closed: boolean; name: string; host: boolean; hostPresent: boolean };

// Guests have no language preference in the app, so the browser's decides between these two.
const TEXT = {
	es: { name: "Tu nombre", join: "Entrar a la reunión", joining: "Entrando…", gone: "Esta sala no existe o se ha cerrado.", failed: "Algo ha fallado. Inténtalo de nuevo.", notice: "Las llamadas de esta sala se transcriben.", hostIn: "El anfitrión ya está dentro" },
	en: { name: "Your name", join: "Join the meeting", joining: "Joining…", gone: "This room does not exist or has been closed.", failed: "Something went wrong. Try again.", notice: "Calls in this room are transcribed.", hostIn: "The host is already in" },
};

export default function MeetPage() {
	const { locale } = useLanguage();
	const { code } = useParams<{ code: string }>();
	const path = `/api/meetings/join/${encodeURIComponent(code)}`;
	const [inSpanish, setInSpanish] = useState(true);
	const [room, setRoom] = useState<RoomInfo | null | "gone">(null);
	const [name, setName] = useState("");
	const [authToken, setAuthToken] = useState("");
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const text = TEXT[inSpanish ? "es" : "en"];

	useEffect(() => {
		setInSpanish(locale.startsWith("es") || /^(es|ca|gl|eu)\b/i.test(navigator.language));
	}, [locale]);

	// Asked again while waiting, so the page notices when the host comes in.
	useEffect(() => {
		if (authToken) return;
		let first = true;
		const load = () => fetch(path, { cache: "no-store" })
			.then(async (response) => {
				const info = response.ok ? ((await response.json()) as RoomInfo) : null;
				if (!info || info.closed) return setRoom("gone");
				setRoom(info);
				if (first) setName((typed) => typed || info.name);
				first = false;
			})
			.catch(() => setFailed(true));
		void load();
		const timer = setInterval(() => void load(), 10_000);
		return () => clearInterval(timer);
	}, [path, authToken]);

	const dropped = useCallback(() => { setAuthToken(""); setFailed(true); }, []);

	async function join(event: React.FormEvent) {
		event.preventDefault();
		setBusy(true);
		setFailed(false);
		try {
			const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim() }) });
			const data = (await response.json()) as { authToken?: string };
			if (!response.ok || !data.authToken) throw new Error("join");
			setAuthToken(data.authToken);
		} catch {
			setFailed(true);
		} finally {
			setBusy(false);
		}
	}

	if (authToken) {
		return (
			<Suspense fallback={<p className="flex min-h-dvh items-center justify-center bg-neutral-950 text-sm text-neutral-400">{text.joining}</p>}>
				<Room authToken={authToken} inSpanish={inSpanish} onError={dropped} />
			</Suspense>
		);
	}

	return (
		<main className="flex min-h-dvh items-center justify-center bg-neutral-950 p-4">
			<div className="w-full max-w-sm rounded-3xl border border-white/10 bg-neutral-900 p-8 text-center shadow-2xl">
				<span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-300"><FileVideoCamera size={28} /></span>
				{room === "gone" && <p className="text-sm text-neutral-300">{text.gone}</p>}
				{room && room !== "gone" && (
					<form onSubmit={join} className="space-y-4">
						<h1 className="break-words text-xl font-semibold text-white">{room.title}</h1>
						{room.hostPresent && !room.host && <p className="text-xs text-green-400">● {text.hostIn}</p>}
						<input className="h-11 w-full rounded-xl border border-white/10 bg-neutral-800 px-4 text-center text-sm text-white placeholder:text-neutral-500 focus:border-blue-500 focus:outline-none" value={name} onChange={(e) => setName(e.target.value)} placeholder={text.name} aria-label={text.name} maxLength={80} autoFocus />
						<button type="submit" disabled={busy || !name.trim()} className="h-11 w-full rounded-xl bg-blue-600 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-40">{busy ? text.joining : text.join}</button>
						{/* A guest alone in the room is told; with the host taking part there is no notice. */}
						{!room.host && !room.hostPresent && <p className="text-[11px] text-neutral-500">{text.notice}</p>}
					</form>
				)}
				{failed && <p role="alert" className="mt-3 text-sm text-red-400">{text.failed}</p>}
			</div>
		</main>
	);
}
