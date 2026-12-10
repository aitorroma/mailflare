"use client";

import { useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { dealValue, type Company, type OpportunityCard, type Stage } from "@/lib/crm/types";
import { crmFetch, money } from "./api";
import { Field } from "./field";

type Key = Parameters<ReturnType<typeof useLanguage>["t"]>[0];
const FIELDS: [keyof Omit<Company, "id" | "notes">, Key, number][] = [
	["name", "crm.companyName", 200], ["legalName", "crm.legalName", 200], ["taxId", "crm.taxId", 40], ["domain", "crm.domain", 190],
	["sector", "crm.sector", 120], ["phone", "crm.phone", 60], ["address", "crm.address", 400], ["country", "crm.country", 80],
];

export function Companies({ companies, items, stages, search, onOpen, onChanged }: {
	companies: Company[]; items: OpportunityCard[]; stages: Stage[]; search: string; onOpen: (id: string) => void; onChanged: () => void;
}) {
	const { t } = useLanguage();
	const [name, setName] = useState("");
	const [failed, setFailed] = useState(false);
	const open = new Set(stages.filter((stage) => stage.kind === "open").map((stage) => stage.id));
	const save = async (body: Record<string, string>) => {
		try {
			await crmFetch("/api/crm/companies", body);
			setFailed(false);
			onChanged();
		} catch {
			setFailed(true);
		}
	};
	const shown = companies.filter((company) => `${company.name} ${company.domain} ${company.taxId}`.toLowerCase().includes(search));
	return (
		<div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
			<form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); if (name.trim()) void save({ name: name.trim() }).then(() => setName("")); }}>
				<input value={name} onChange={(event) => setName(event.target.value)} placeholder={t("crm.newCompany")} aria-label={t("crm.newCompany")} maxLength={200} className="w-64 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm" />
				<button type="submit" className="rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-40" disabled={!name.trim()}>{t("crm.create")}</button>
			</form>
			{failed && <p role="alert" className="text-sm text-red-600">{t("crm.failed")}</p>}
			{!shown.length && <p className="text-sm text-neutral-500">{t("crm.noCompanies")}</p>}
			{shown.map((company) => {
				const deals = items.filter((item) => item.companyId === company.id);
				return (
					<details key={company.id} className="rounded-2xl bg-white p-4">
						<summary className="flex cursor-pointer flex-wrap items-center gap-3 text-sm">
							<span className="min-w-40 flex-1 font-semibold text-neutral-900">{company.name}</span>
							<span className="text-neutral-500">{company.domain}</span>
							<span className="text-neutral-500">{t("crm.dealCount", { count: deals.length })}</span>
							<span className="font-semibold text-neutral-800">{money(deals.filter((deal) => open.has(deal.stageId)).reduce((sum, deal) => sum + dealValue(deal), 0))}</span>
						</summary>
						<div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
							{FIELDS.map(([key, label, max]) => <Field key={key} label={t(label)} value={company[key]} maxLength={max} onSave={(value) => void save({ id: company.id, [key]: value })} />)}
						</div>
						<div className="mt-3"><Field label={t("crm.notes")} value={company.notes} multiline maxLength={5000} onSave={(notes) => void save({ id: company.id, notes })} /></div>
						<ul className="mt-3 space-y-1">
							{deals.map((deal) => <li key={deal.id}><button type="button" onClick={() => onOpen(deal.id)} className="text-sm text-blue-600 hover:underline">{deal.title}</button></li>)}
						</ul>
					</details>
				);
			})}
		</div>
	);
}
