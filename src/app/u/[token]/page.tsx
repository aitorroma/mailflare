"use client";

import { use, useState } from "react";
import { useBranding } from "@/components/branding-provider";
import { useLanguage } from "@/components/language-provider";

export default function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
	const { token } = use(params);
	const { t } = useLanguage();
	const branding = useBranding();
	const [state, setState] = useState<"ask" | "done" | "failed">("ask");
	return (
		<main className="safe-area flex min-h-dvh items-center justify-center bg-[#f6f8fc] p-6">
			<div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-8 text-center">
				<img src={branding.iconUrl} alt={branding.appName} className="mx-auto h-16 max-w-48 object-contain" />
				{state === "done" ? <p className="text-sm text-neutral-700">{t("seq.unsubscribed")}</p> : (
					<>
						<p className="text-sm text-neutral-700">{t("seq.unsubscribeAsk", { name: branding.appName })}</p>
						<button type="button" onClick={() => void fetch(`/api/public/unsubscribe/${encodeURIComponent(token)}`, { method: "POST" }).then((response) => setState(response.ok ? "done" : "failed")).catch(() => setState("failed"))} className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white">{t("seq.unsubscribe")}</button>
						{state === "failed" && <p role="alert" className="text-sm text-red-600">{t("crm.failed")}</p>}
					</>
				)}
			</div>
		</main>
	);
}
