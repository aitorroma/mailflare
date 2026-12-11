"use client";

import { useState } from "react";
import { Edit04 } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import type { ContactDetailsData } from "@/lib/contacts/details-types";

type Values = { title: string; organization: string; phones: string; website: string; address: string; note: string };
type Answer = { suggestion?: ContactDetailsData; problem?: "no-mail" | "no-ai"; details?: ContactDetailsData; error?: string };
const FIELDS = ["title", "organization", "phones", "website", "address", "note"] as const;

const toValues = (details: ContactDetailsData | null | undefined): Values => ({
	title: details?.title ?? "", organization: details?.organization ?? "", website: details?.website ?? "", note: details?.note ?? "",
	phones: (details?.phones ?? []).map((phone) => phone.value).join(", "), address: details?.addresses?.[0]?.formatted ?? "",
});

async function send(method: "POST" | "PUT", body: unknown): Promise<Answer> {
	const response = await fetch("/api/crm/contact/details", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
	const data = (await response.json().catch(() => ({}))) as Answer;
	if (!response.ok) throw new Error(data.error ?? "");
	return data;
}

/** Fill in a contact by hand, or let the AI propose it from their signatures and review it before saving. */
export function ContactEnrich({ contactId, details, onSaved }: { contactId: string; details: ContactDetailsData | null; onSaved: (details: ContactDetailsData) => void }) {
	const { t } = useLanguage();
	const [values, setValues] = useState<Values | null>(null);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const before = toValues(details);

	async function run(work: () => Promise<void>) {
		setBusy(true);
		setMessage("");
		try {
			await work();
		} catch (error) {
			setMessage((error instanceof Error && error.message) || t("crm.failed"));
		} finally {
			setBusy(false);
		}
	}

	const suggest = () => run(async () => {
		const answer = await send("POST", { contactId });
		if (answer.problem) return setMessage(t(answer.problem === "no-ai" ? "contacts.enrich.noAi" : "contacts.enrich.noMail"));
		const found = toValues(answer.suggestion);
		if (!Object.values(found).some(Boolean)) return setMessage(t("contacts.enrich.nothing"));
		// Phones are added to the ones already there; every other field shows the new value next to the old one.
		const digits = (value: string) => value.replace(/\D/g, "");
		const known = before.phones.split(",").map(digits).filter(Boolean);
		const added = found.phones.split(", ").filter((phone) => phone && !known.includes(digits(phone)));
		setValues({
			title: found.title || before.title, organization: found.organization || before.organization, website: found.website || before.website,
			address: found.address || before.address, note: before.note, phones: [before.phones, ...added].filter(Boolean).join(", "),
		});
		setMessage(t("contacts.enrich.review"));
	});

	const save = (event: React.FormEvent) => {
		event.preventDefault();
		if (!values) return;
		void run(async () => {
			const address = values.address.trim();
			const answer = await send("PUT", {
				contactId,
				details: {
					title: values.title, organization: values.organization, website: values.website, note: values.note,
					phones: values.phones.split(",").map((value) => ({ type: details?.phones?.find((phone) => phone.value === value.trim())?.type ?? "", value: value.trim() })),
					addresses: [...(address ? [{ type: details?.addresses?.[0]?.type ?? "work", formatted: address }] : []), ...(details?.addresses?.slice(1) ?? [])],
				},
			});
			onSaved(answer.details ?? {});
			setValues(null);
		});
	};

	return (
		<section className="space-y-3">
			{!values && (
				<div className="flex flex-wrap gap-2">
					<button type="button" disabled={busy} onClick={() => void suggest()} className="inline-flex h-9 items-center rounded-xl bg-blue-50 px-3 text-sm sm:px-4 font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50">✨ {busy ? t("contacts.enrich.reading") : t("contacts.enrich.button")}</button>
					<button type="button" onClick={() => { setMessage(""); setValues(before); }} className="inline-flex h-9 items-center gap-2 rounded-xl border border-neutral-200 px-3 text-sm font-medium text-neutral-700 sm:px-4 hover:bg-neutral-50"><Edit04 className="h-4 w-4" />{t("contacts.enrich.manual")}</button>
				</div>
			)}
			{message && <p role="status" className="text-sm text-neutral-600">{message}</p>}
			{values && (
				<form onSubmit={save} className="grid gap-3 rounded-2xl border border-neutral-200 p-4 sm:grid-cols-2">
					{FIELDS.map((field) => (
						<label key={field} className={`block text-xs font-medium text-neutral-500 ${field === "address" || field === "note" ? "sm:col-span-2" : ""}`}>
							{t(`contacts.enrich.${field}`)}
							<input value={values[field]} onChange={(event) => setValues({ ...values, [field]: event.target.value })} className={`mt-1 block w-full rounded-xl border px-3 py-1.5 text-sm font-normal text-neutral-900 ${values[field] !== before[field] ? "border-blue-500 bg-blue-50" : "border-neutral-200"}`} />
							{values[field] !== before[field] && before[field] && <span className="mt-1 block font-normal text-neutral-400">{t("contacts.enrich.before")}: {before[field]}</span>}
						</label>
					))}
					<div className="flex gap-2 sm:col-span-2">
						<button type="submit" disabled={busy} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{t("contacts.enrich.save")}</button>
						<button type="button" onClick={() => { setValues(null); setMessage(""); }} className="rounded-xl border border-neutral-200 px-4 py-2 text-sm">{t("contacts.enrich.cancel")}</button>
					</div>
				</form>
			)}
		</section>
	);
}
