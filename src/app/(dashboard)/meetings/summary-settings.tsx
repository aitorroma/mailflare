"use client";

import { useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { meetingRequest } from "./utils";

type Settings = { model: string | null; prompt: string | null; models: string[]; assistantModel: string; defaultPrompt: string };

/** Which model writes the minutes and what it is asked for. Loaded only when opened. */
export default function SummarySettings() {
	const { t } = useLanguage();
	const [settings, setSettings] = useState<Settings | null>(null);
	const [model, setModel] = useState("");
	const [prompt, setPrompt] = useState("");
	const [state, setState] = useState<"" | "saving" | "saved" | "failed">("");

	async function open(event: React.SyntheticEvent<HTMLDetailsElement>) {
		if (!event.currentTarget.open || settings) return;
		try {
			const data = await meetingRequest<Settings>("/api/meetings/settings");
			setSettings(data);
			setModel(data.model ?? "");
			setPrompt(data.prompt ?? data.defaultPrompt);
		} catch {
			setState("failed");
		}
	}

	async function save(event: React.FormEvent) {
		event.preventDefault();
		setState("saving");
		try {
			// The built-in text is stored as "none", so later improvements to it still apply.
			await meetingRequest("/api/meetings/settings", { method: "PUT", body: { model: model || null, prompt: prompt.trim() === settings?.defaultPrompt.trim() ? null : prompt } });
			setState("saved");
		} catch {
			setState("failed");
		}
	}

	return (
		<details onToggle={open} className="rounded-2xl border border-neutral-200 bg-white p-4">
			<summary className="cursor-pointer text-sm font-semibold text-neutral-800">{t("meetings.summarySettings")}</summary>
			{settings && (
				<form onSubmit={save} className="mt-4 space-y-3">
					<label className="block text-sm text-neutral-600">
						{t("meetings.model")}
						<select className="mt-1 block h-10 w-full rounded-xl border border-neutral-200 bg-white px-3 text-sm" value={model} onChange={(e) => { setModel(e.target.value); setState(""); }}>
							<option value="">{t("meetings.assistantModel", { model: settings.assistantModel })}</option>
							{settings.models.map((id) => <option key={id} value={id}>{id}</option>)}
						</select>
					</label>
					<label className="block text-sm text-neutral-600">
						{t("meetings.prompt")}
						<textarea className="mt-1 block min-h-64 w-full rounded-xl border border-neutral-200 p-3 font-mono text-xs leading-5" value={prompt} onChange={(e) => { setPrompt(e.target.value); setState(""); }} maxLength={6000} />
					</label>
					<div className="flex flex-wrap items-center gap-2">
						<Button type="submit" size="sm" disabled={state === "saving"}>{t("meetings.save")}</Button>
						<Button type="button" size="sm" variant="outline" onClick={() => { setPrompt(settings.defaultPrompt); setState(""); }}>{t("meetings.restorePrompt")}</Button>
						{state === "saved" && <span className="text-xs text-green-700">{t("meetings.saved")}</span>}
					</div>
				</form>
			)}
			{state === "failed" && <p role="alert" className="mt-2 text-sm text-red-600">{t("meetings.failed")}</p>}
		</details>
	);
}
