"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/design-system";

type Status = { available: boolean; url: string | null; importedAt: string | null };
type Client = { id: string; name: string; taxId: string; exists: boolean; people: { email: string; name: string; exists: boolean }[] };
type Result = { companies: number; contacts: number; updated: number };

async function api<T>(body?: object): Promise<T> {
	const response = await fetch("/api/perfex", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
	const data = (await response.json().catch(() => ({}))) as T & { error?: string };
	if (!response.ok) throw new Error(data.error ?? "");
	return data;
}

export function PerfexSettings() {
	const { t } = useLanguage();
	const [status, setStatus] = useState<Status | null>(null);
	const [url, setUrl] = useState("");
	const [token, setToken] = useState("");
	const [clients, setClients] = useState<Client[] | null>(null);
	const [chosen, setChosen] = useState<Set<string>>(new Set());
	const [result, setResult] = useState<Result | null>(null);
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");

	async function run(name: string, work: () => Promise<void>) {
		setBusy(name);
		setError("");
		try { await work(); } catch (cause) { setError((cause instanceof Error && cause.message) || t("perfex.failed")); }
		setBusy("");
	}

	useEffect(() => { void api<Status>().then(setStatus).catch(() => setError(t("perfex.failed"))); }, [t]);

	const connect = (event: React.FormEvent) => {
		event.preventDefault();
		void run("connect", async () => { setStatus(await api<Status>({ action: "connect", url, token })); setToken(""); setClients(null); setResult(null); });
	};
	const preview = () => run("preview", async () => {
		const found = (await api<{ clients: Client[] }>({ action: "preview" })).clients;
		setClients(found);
		setChosen(new Set(found.map((client) => client.id)));
		setResult(null);
	});
	const importChosen = () => run("import", async () => {
		setResult(await api<Result>({ action: "import", ids: [...chosen] }));
		setClients(null);
		setStatus(await api<Status>());
	});
	const disconnect = () => {
		if (!window.confirm(t("perfex.disconnectConfirm"))) return;
		void run("disconnect", async () => { setStatus(await api<Status>({ action: "disconnect" })); setClients(null); setResult(null); });
	};
	const toggle = (id: string) => setChosen((current) => {
		const next = new Set(current);
		if (!next.delete(id)) next.add(id);
		return next;
	});

	if (!status) return error ? <p role="alert" className="text-sm text-red-600">{error}</p> : null;
	if (!status.available) return <p className="text-sm text-fg-muted">{t("perfex.noKey")}</p>;

	return (
		<div className="space-y-4">
			{status.url && (
				<div className="flex flex-wrap items-center gap-3 rounded-xl border border-neutral-200 p-3">
					<p className="min-w-0 flex-1 break-all text-sm"><span className="font-medium">{t("perfex.connected")}</span> {status.url}</p>
					<Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={disconnect}>{t("perfex.disconnect")}</Button>
				</div>
			)}
			{!status.url && (
				<form onSubmit={connect} className="space-y-3">
					<label className="block space-y-1 text-sm font-medium">{t("perfex.url")}
						<Input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://crm.example.com" autoCapitalize="none" spellCheck={false} required />
					</label>
					<label className="block space-y-1 text-sm font-medium">{t("perfex.token")}
						<Input type="password" value={token} onChange={(event) => setToken(event.target.value)} autoComplete="off" required />
					</label>
					<p className="text-xs text-fg-muted">{t("perfex.tokenHelp")}</p>
					<Button type="submit" size="sm" disabled={!!busy}>{busy === "connect" ? t("perfex.working") : t("perfex.connect")}</Button>
				</form>
			)}
			{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
			{status.url && (
				<section className="space-y-3">
					<h3 className="text-sm font-semibold">{t("perfex.import")}</h3>
					<p className="text-sm text-fg-muted">{t("perfex.importHelp")}</p>
					<Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => void preview()}>{busy === "preview" ? t("perfex.working") : t("perfex.preview")}</Button>
					{result && <p role="status" className="text-sm text-green-700">{t("perfex.done", { companies: result.companies, contacts: result.contacts })}</p>}
					{clients && (
						<>
							<ul className="max-h-80 divide-y divide-neutral-100 overflow-y-auto rounded-xl border border-neutral-200">
								{clients.map((client) => (
									<li key={client.id}>
										<label className="flex cursor-pointer items-start gap-3 p-3 text-sm">
											<input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600" checked={chosen.has(client.id)} onChange={() => toggle(client.id)} />
											<span className="min-w-0 flex-1">
												<span className="block break-words font-medium">{client.name}</span>
												<span className="block text-xs text-fg-muted">{client.exists ? t("perfex.exists") : t("perfex.new")} · {t("perfex.people", { count: client.people.length, fresh: client.people.filter((person) => !person.exists).length })}</span>
											</span>
										</label>
									</li>
								))}
							</ul>
							<Button type="button" size="sm" disabled={!!busy || !chosen.size} onClick={() => void importChosen()}>{busy === "import" ? t("perfex.working") : t("perfex.importChosen", { count: chosen.size })}</Button>
						</>
					)}
				</section>
			)}
		</div>
	);
}
