"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dealValue } from "@/lib/crm/types";
import { crmFetch, money } from "./api";

type Deal = { id: string; title: string; stage: string; color: string; amount: number; monthly: number };

/** From the contacts page: what is open with this person, and a way to start something new. */
export function CrmPanel({ contactId, onClose }: { contactId: string; onClose: () => void }) {
	const { t } = useLanguage();
	const [deals, setDeals] = useState<Deal[] | null>(null);
	const [title, setTitle] = useState("");
	const [failed, setFailed] = useState(false);

	const load = useCallback(async () => {
		try {
			setDeals((await crmFetch<{ opportunities: Deal[] }>(`/api/crm/opportunities?${new URLSearchParams({ contactId })}`)).opportunities);
		} catch {
			setFailed(true);
		}
	}, [contactId]);
	useEffect(() => { void load(); }, [load]);

	async function create(event: React.FormEvent) {
		event.preventDefault();
		try {
			await crmFetch("/api/crm/opportunities", { title: title.trim(), contactId });
			setTitle("");
			await load();
		} catch {
			setFailed(true);
		}
	}

	return (
		<aside aria-label="CRM" className="fixed inset-y-0 right-0 z-50 w-full max-w-sm overflow-y-auto border-l border-neutral-200 bg-white p-5 shadow-xl">
			<div className="flex items-center justify-between">
				<h2 className="text-lg font-semibold text-neutral-900">{t("crm.deals")}</h2>
				<Button type="button" variant="ghost" size="sm" onClick={onClose} aria-label={t("crm.close")}>✕</Button>
			</div>
			<ul className="mt-3 space-y-2">
				{deals?.map((deal) => (
					<li key={deal.id}>
						<Link href={`/crm?o=${encodeURIComponent(deal.id)}`} className="block rounded-xl border border-neutral-200 p-3 hover:bg-neutral-50">
							<span className="block truncate text-sm font-semibold text-neutral-900">{deal.title}</span>
							<span className="text-xs text-neutral-500">{deal.stage}{dealValue(deal) ? ` · ${money(dealValue(deal))}` : ""}</span>
						</Link>
					</li>
				))}
			</ul>
			{deals?.length === 0 && <p className="mt-2 text-sm text-neutral-500">{t("crm.noDeals")}</p>}
			<form onSubmit={create} className="mt-4 flex gap-2">
				<Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("crm.dealName")} aria-label={t("crm.dealName")} maxLength={200} />
				<Button type="submit" size="sm" disabled={!title.trim()}>{t("crm.create")}</Button>
			</form>
			{failed && <p role="alert" className="mt-2 text-sm text-red-600">{t("crm.failed")}</p>}
		</aside>
	);
}
