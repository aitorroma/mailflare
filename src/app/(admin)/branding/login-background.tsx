"use client";

import { useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { authFetch } from "@/lib/auth/client";
import { BRANDING_ICON_ACCEPT } from "./utils";

export function LoginBackground() {
	const { t } = useLanguage();
	const input = useRef<HTMLInputElement>(null);
	const [version, setVersion] = useState(0);
	const [missing, setMissing] = useState(false);
	const [status, setStatus] = useState("");
	const [busy, setBusy] = useState(false);

	async function send(init: RequestInit) {
		setBusy(true);
		setStatus("");
		try {
			const response = await authFetch("/api/branding/background", init);
			if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error);
			setMissing(false);
			setVersion(Date.now());
			setStatus(t("branding.updated"));
		} catch (error) {
			setStatus((error instanceof Error && error.message) || t("branding.saveFailed"));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Card className="rounded-3xl border-0 bg-white p-6">
			<CardHeader className="py-0">
				<CardTitle>{t("branding.background")}</CardTitle>
				<CardDescription>{t("branding.backgroundNote")}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-4 pt-6">
				{!missing && <img key={version} src={`/api/branding/background?v=${version}`} onError={() => setMissing(true)} alt="" className="h-40 w-full max-w-md rounded-2xl object-cover" />}
				<input ref={input} type="file" accept={BRANDING_ICON_ACCEPT} className="hidden" onChange={(event) => {
					const file = event.target.files?.[0];
					event.target.value = "";
					if (!file) return;
					const form = new FormData();
					form.set("image", file, file.name);
					void send({ method: "PUT", body: form });
				}} />
				<div className="flex flex-wrap gap-2">
					<Button type="button" disabled={busy} onClick={() => input.current?.click()}>{busy ? t("common.saving") : t("branding.chooseImage")}</Button>
					{!missing && <Button type="button" variant="outline" disabled={busy} onClick={() => void send({ method: "DELETE" })}>{t("branding.removeBackground")}</Button>}
				</div>
				{status && <p role="status" className="text-sm text-neutral-600">{status}</p>}
			</CardContent>
		</Card>
	);
}
