"use client";

import { SettingsHeading } from "@/components/settings/settings-heading";
import { PerfexSettings } from "@/components/settings/perfex-settings";
import { useLanguage } from "@/components/language-provider";

export default function PerfexSettingsPage() {
	const { t } = useLanguage();
	return <div className="space-y-4 pb-4">
		<SettingsHeading title="PerfexCRM" description={t("perfex.description")} />
		<PerfexSettings />
	</div>;
}
