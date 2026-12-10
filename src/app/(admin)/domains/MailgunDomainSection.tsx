"use client";

import { useEffect, useState } from "react";
import { confirmDestructive } from "@/components/ui/confirm-dialog";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import type { MailgunDomainView } from "@/lib/domains/mailgun-domain-types";
import { requestJson } from "./api";
import CredentialRow from "./CredentialRow";
import DnsRecordTable from "./DnsRecordTable";
import { StatusRow } from "./status-row";

type KeyStatus = { configured: boolean; source: "settings" | "environment" | null; region: "eu" | "us"; webhookUrl: string };
type DomainResponse = { keyConfigured?: boolean; mailgun?: MailgunDomainView | null };

export default function MailgunDomainSection({ domainId, hostname, onStatus }: { domainId: string; hostname: string; onStatus?: (status: string | null) => void }) {
	const { t } = useLanguage();
	const [key, setKey] = useState<KeyStatus | null>(null);
	const [view, setView] = useState<MailgunDomainView | null>(null);
	const [apiKey, setApiKey] = useState("");
	const [region, setRegion] = useState<"eu" | "us">("eu");
	const [webhook, setWebhook] = useState("");
	const [reload, setReload] = useState(0);
	const [loading, setLoading] = useState(true);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");

	useEffect(() => {
		let active = true;
		setLoading(true);
		// Only the primary administrator can read the key settings.
		requestJson<KeyStatus>("/api/admin/mailgun-key", "GET")
			.then((data) => { if (active) { setKey(data); setRegion(data.region); setWebhook(data.webhookUrl); } })
			.catch(() => undefined);
		requestJson<DomainResponse>(`/api/domains/${domainId}/mailgun`, "GET")
			.then((data) => { if (active) { setView(data.mailgun ?? null); onStatus?.(data.keyConfigured === false ? "no_key" : data.mailgun?.status ?? null); } })
			.catch((err) => { if (active) setError(err instanceof Error ? err.message : t("domains.requestFailed")); })
			.finally(() => { if (active) setLoading(false); });
		return () => { active = false; };
	}, [domainId, reload, t, onStatus]);

	async function run(action: () => Promise<void>) {
		setBusy(true);
		setError("");
		setNotice("");
		try { await action(); }
		catch (err) { setError(err instanceof Error ? err.message : t("domains.requestFailed")); }
		finally { setBusy(false); }
	}

	const save = (nextRegion = region) => run(async () => {
		await requestJson("/api/admin/mailgun-key", "PUT", { apiKey, region: nextRegion, webhookUrl: webhook });
		setApiKey("");
		setReload((value) => value + 1);
	});
	const remove = () => run(async () => {
		if (!await confirmDestructive(t("mailgun.removeConfirm"))) return;
		await requestJson("/api/admin/mailgun-key", "DELETE", {});
		setView(null);
		setReload((value) => value + 1);
	});
	const domainAction = (action: "setup" | "verify") => run(async () => {
		const data = await requestJson<DomainResponse>(`/api/domains/${domainId}/mailgun`, "POST", { action });
		setView(data.mailgun ?? null);
		onStatus?.(data.mailgun?.status ?? null);
	});
	const sendTest = () => run(async () => {
		const data = await requestJson<{ to: string }>(`/api/domains/${domainId}/mailgun`, "POST", { action: "test" });
		setNotice(t("mailgun.testSent", { to: data.to }));
	});

	const fromEnvironment = key?.source === "environment";
	const verified = view?.status === "verified";
	const needsSetup = !!view && (!view.registered || (view.dnsManaged && view.missingDns !== 0));

	return (
		<>
			<ul className="space-y-2">
				{key && (
					<>
						<CredentialRow
							ok={key.configured && !apiKey.trim()}
							label={t("mailgun.key")}
							envName="MAILGUN_API_KEY"
							value={apiKey}
							savedText={key.configured ? "••••••••" : ""}
							placeholder="••••••••"
							secret
							fromEnvironment={fromEnvironment}
							editing={!!apiKey.trim()}
							busy={busy}
							onChange={setApiKey}
							onSave={() => void save()}
							note={fromEnvironment ? undefined : (
								<Select aria-label={t("mailgun.region")} value={region} disabled={busy} onChange={(event) => { const next = event.target.value as "eu" | "us"; setRegion(next); if (key.configured) void save(next); }}>
									<option value="eu">{t("mailgun.regionEu")}</option>
									<option value="us">{t("mailgun.regionUs")}</option>
								</Select>
							)}
							extra={key.configured && !fromEnvironment ? <Button size="sm" variant="outline" className="bg-white" disabled={busy} onClick={() => void remove()}>{t("mailgun.remove")}</Button> : undefined}
						/>
						{key.configured && (
							<CredentialRow
								ok={!!key.webhookUrl && webhook === key.webhookUrl}
								label={t("mailgun.webhook")}
								hint={t("mailgun.webhookHint")}
								envName="MAILGUN_WEBHOOK_URL"
								value={webhook}
								resetValue={key.webhookUrl}
								savedText={key.webhookUrl}
								placeholder="https://..."
								fromEnvironment={fromEnvironment}
								editing={webhook !== key.webhookUrl}
								busy={busy}
								onChange={setWebhook}
								onSave={() => void save()}
							/>
						)}
					</>
				)}
				{view && (
					<StatusRow
						ok={verified}
						title={t("mailgun.domain")}
						hint={hostname}
						action={(
							<span className="flex gap-2">
								<Button size="sm" variant="outline" className="bg-white" disabled={busy} onClick={() => void domainAction(needsSetup ? "setup" : "verify")}>
									{busy ? t("domains.working") : needsSetup ? t("domains.setup") : t("mailgun.verify")}
								</Button>
								{verified && !needsSetup && <Button size="sm" variant="outline" className="bg-white" disabled={busy} onClick={() => void sendTest()}>{t("mailgun.test")}</Button>}
							</span>
						)}
					>
						{!view.registered ? t("mailgun.notAdded") : view.missingDns ? t("mailgun.missingDns", { count: view.missingDns }) : verified ? t("mailgun.verified") : t("mailgun.pending")}
					</StatusRow>
				)}
			</ul>
			{loading && <p className="text-xs text-neutral-500">{t("domains.checking")}</p>}
			{key?.configured === false && <p className="text-xs text-neutral-500">{t("mailgun.keyInstructions")}</p>}
			{view?.registered && !verified && !view.dnsManaged && <p className="text-xs text-neutral-500">{t("mailgun.addRecords")}</p>}
			{view && view.records.length > 0 && !verified && <DnsRecordTable hostname={hostname} records={view.records} />}
			{view?.warning && <p role="alert" className="text-xs text-warning">{view.warning}</p>}
			{notice && <p role="status" className="text-xs text-green-700">{notice}</p>}
			{error && <p role="alert" className="text-xs text-red-600">{error}</p>}
		</>
	);
}
