"use client";

import { useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { authFetch } from "@/lib/auth/client";
import { htmlToPlainText, splitSignatureHtml, textToHtml } from "./rich-text-utils";

const IDEAS = ["reply", "yes", "no", "ask"] as const;

/** Writes the message above the signature, from the email being answered and what the user asks for. */
export function AiWritePanel({ mailboxId, subject, to, html, quotedHtml, onWrite, onClose }: {
	mailboxId: string; subject: string; to: string; html: string; quotedHtml: string | null; onWrite: (html: string) => void; onClose: () => void;
}) {
	const { t } = useLanguage();
	const [instruction, setInstruction] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [previous, setPrevious] = useState<string | null>(null);
	const { body, signature } = splitSignatureHtml(html);
	const draft = htmlToPlainText(body).trim();
	const quoted = htmlToPlainText(quotedHtml).slice(0, 8000);

	async function write(wanted: string) {
		setBusy(true);
		setError("");
		try {
			const response = await authFetch("/api/agent/compose", {
				method: "POST", headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ mailboxId, subject: subject.slice(0, 1000), to: to.slice(0, 4000), quoted, draft: draft.slice(0, 8000), instruction: wanted }),
			});
			const data = (await response.json().catch(() => ({}))) as { text?: string; error?: string };
			if (!response.ok || !data.text) throw new Error(data.error ?? "");
			setPrevious((current) => current ?? html);
			onWrite(`${textToHtml(data.text)}${signature}`);
		} catch (failure) {
			setError((failure instanceof Error && failure.message) || t("compose.ai.failed"));
		} finally {
			setBusy(false);
		}
	}

	const chip = "rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50";

	return (
		<div className="my-2 space-y-2 rounded-xl border border-blue-200 bg-blue-50/60 p-3">
			<div className="flex gap-2">
				<input
					autoFocus value={instruction} maxLength={1000} onChange={(event) => setInstruction(event.target.value)}
					// Enter here asks the AI; it must never submit the composer and send the mail.
					onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); if (!busy && (instruction.trim() || quoted || draft)) void write(instruction.trim()); } }}
					placeholder={t("compose.ai.placeholder")} aria-label={t("compose.ai.placeholder")}
					className="min-w-0 flex-1 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-sm text-neutral-900"
				/>
				<button type="button" disabled={busy || !(instruction.trim() || quoted || draft)} onClick={() => void write(instruction.trim())} className="rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? t("compose.ai.writing") : draft ? t("compose.ai.improve") : t("compose.ai.write")}</button>
				<button type="button" onClick={onClose} aria-label={t("common.cancel")} className="px-1 text-neutral-500 hover:text-neutral-900">✕</button>
			</div>
			<div className="flex flex-wrap items-center gap-2">
				{quoted && !draft && IDEAS.map((idea) => <button key={idea} type="button" disabled={busy} onClick={() => void write(t(`compose.ai.idea.${idea}.prompt`))} className={chip}>{t(`compose.ai.idea.${idea}`)}</button>)}
				{previous !== null && <button type="button" disabled={busy} onClick={() => { onWrite(previous); setPrevious(null); }} className={chip}>↩ {t("compose.ai.undo")}</button>}
			</div>
			{error && <p role="alert" className="text-xs text-red-600">{error}</p>}
		</div>
	);
}
