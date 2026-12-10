import { useLanguage } from "@/components/language-provider";
import type { SpamScoreDetailsProps } from "./spam-score-details-types";
import { parseSpamSignals } from "./spam-score-details-utils";

export function SpamScoreDetails({ score, verdict, signals, analysisError }: SpamScoreDetailsProps) {
	const { t } = useLanguage();
	if (score == null && !analysisError) return null;
	const parsedSignals = parseSpamSignals(signals);
	return (
		<details className="mb-2 text-[11px] leading-4 text-neutral-400">
			<summary className="w-fit cursor-pointer hover:text-neutral-600">
				{score == null ? t("message.spam.unavailable") : t("message.spam.score", { score, verdict: verdict ?? t("message.spam.inbox") })}
			</summary>
			{analysisError ? (
				<p className="mt-1 text-neutral-500">{t("message.spam.failed")}</p>
			) : parsedSignals.length > 0 ? (
				<div className="mt-1 space-y-0.5 text-neutral-500">
					<p className="font-medium">{t("message.spam.why")}</p>
					{parsedSignals.map((signal) => (
						<p key={signal.id}><span className={signal.score > 0 ? "text-red-600" : signal.score < 0 ? "text-green-700" : "text-neutral-500"}>{signal.score > 0 ? "+" : ""}{signal.score}</span>{" "}{signal.reason}</p>
					))}
				</div>
			) : (
				<p className="mt-1 text-neutral-500">{t("message.spam.none")}</p>
			)}
		</details>
	);
}
