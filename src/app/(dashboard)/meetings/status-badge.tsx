"use client";

import { useLanguage } from "@/components/language-provider";

const STYLES = { ended: "bg-green-100 text-green-800", live: "bg-blue-100 text-blue-700", archived: "bg-neutral-200 text-neutral-600", idle: "bg-amber-100 text-amber-800" };

export default function StatusBadge({ status }: { status: keyof typeof STYLES }) {
	const { t } = useLanguage();
	return (
		<span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${STYLES[status]}`}>
			{status === "live" && <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />}
			{t(`meetings.status.${status}`)}
		</span>
	);
}
