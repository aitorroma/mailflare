"use client";

import { FileVideoCamera } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";

export default function MeetingsPage() {
	const { t } = useLanguage();
	return (
		<div className="flex h-full min-h-64 flex-col items-center justify-center gap-3 p-8 text-center">
			<span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600"><FileVideoCamera size={26} /></span>
			<p className="max-w-xs text-sm text-neutral-500">{t("meetings.choose")}</p>
		</div>
	);
}
