"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useCompose } from "@/components/compose/compose-context";
import { ArrowLeft, Ban, Edit04, MailSend01, Trash2 } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { crmFetch, money, shortDate } from "@/components/crm/api";
import { contactLabel } from "@/lib/contacts/name-format";
import { dealValue } from "@/lib/crm/types";
import { formatEmailAddress } from "@/lib/email/address";
import { ContactAvatar } from "./contact-avatar";
import { ContactEnrich } from "./contact-enrich";
import { fetchContactDetails } from "./contact-details-utils";
import type { ContactDetailsRecord } from "./contact-details-types";
import { ContactImportedDetails } from "./contact-imported-details";
import type { ContactListItem } from "./contacts-page-types";

type Activity = {
	opportunities: { id: string; title: string; stage: string; color: string; amount: number; monthly: number }[];
	emails: { id: string; subject: string | null; direction: "inbound" | "outbound"; createdAt: string }[];
};

const action = "inline-flex h-10 items-center gap-2 rounded-xl border border-neutral-200 px-4 text-sm font-semibold text-neutral-800 hover:bg-neutral-50";

/** Everything about one person, beside the list. */
export function ContactPane({ mailboxId, contact, onBack, onEdit, onDelete }: {
	mailboxId: string; contact: ContactListItem; onBack: () => void; onEdit: () => void; onDelete: () => void;
}) {
	const { t } = useLanguage();
	const { openComposer } = useCompose();
	const [details, setDetails] = useState<ContactDetailsRecord["details"] | null>(null);
	const [activity, setActivity] = useState<Activity | null>(null);
	const [title, setTitle] = useState("");
	const [failed, setFailed] = useState(false);
	const [copied, setCopied] = useState(false);
	const label = contactLabel(contact);
	const domain = contact.email.split("@")[1] ?? "";

	useEffect(() => {
		let current = true;
		setDetails(null);
		setActivity(null);
		setCopied(false);
		setFailed(false);
		void fetchContactDetails(mailboxId, contact.email).then((loaded) => current && setDetails(loaded.details ?? null)).catch(() => undefined);
		// Someone else's shared mailbox has no CRM here, so a refusal just leaves these sections out.
		void crmFetch<Activity>(`/api/crm/contact?${new URLSearchParams({ contactId: contact.id })}`).then((loaded) => current && setActivity(loaded)).catch(() => undefined);
		return () => { current = false; };
	}, [mailboxId, contact.id, contact.email]);

	async function createDeal(event: React.FormEvent) {
		event.preventDefault();
		try {
			await crmFetch("/api/crm/opportunities", { title: title.trim(), contactId: contact.id });
			setTitle("");
			setActivity(await crmFetch<Activity>(`/api/crm/contact?${new URLSearchParams({ contactId: contact.id })}`));
		} catch {
			setFailed(true);
		}
	}

	return (
		<div className="space-y-5 p-4 sm:p-6">
			<button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-sm text-neutral-500 lg:hidden"><ArrowLeft size={15} />{t("contacts.title")}</button>
			<header className="flex items-center gap-3 sm:gap-4">
				<ContactAvatar mailboxId={mailboxId} address={contact.email} name={label === contact.email ? "" : label} hasManagedAvatar={contact.hasAvatar} className="h-12 w-12 shrink-0 text-lg sm:h-16 sm:w-16 sm:text-xl" />
				<div className="min-w-0 flex-1">
					<h2 className="line-clamp-2 break-words text-xl font-semibold text-neutral-900 sm:text-2xl">{label}</h2>
					<button type="button" onClick={() => void navigator.clipboard.writeText(contact.email).then(() => setCopied(true))} title={t("contacts.copy")} className="max-w-full break-all text-left text-sm text-neutral-500 hover:text-blue-600">{contact.email}{copied ? ` · ${t("contacts.copied")}` : ""}</button>
					<p className="text-xs text-neutral-400">{domain}{contact.lastSeenAt ? ` · ${t("contact.lastSeen")}: ${shortDate(contact.lastSeenAt)}` : ""}</p>
					{contact.blocked && <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700"><Ban className="h-3 w-3" />{t("contact.blocked")}</span>}
				</div>
			</header>
			<div className="flex flex-wrap gap-2">
				<button type="button" onClick={() => openComposer({ to: [formatEmailAddress(contact.email, contact.displayName)] })} className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-500"><MailSend01 className="h-4 w-4" />{t("crm.write")}</button>
				<button type="button" onClick={onEdit} aria-label={t("contacts.edit")} className={action}><Edit04 className="h-4 w-4" /><span className="hidden sm:inline">{t("contacts.edit")}</span></button>
				<button type="button" onClick={onDelete} aria-label={t("contacts.delete")} className={`${action} text-red-600`}><Trash2 className="h-4 w-4" /><span className="hidden sm:inline">{t("contacts.delete")}</span></button>
			</div>
			{details && <ContactImportedDetails details={details} address={contact.email} />}
			{activity && (
				<>
					<ContactEnrich key={contact.id} contactId={contact.id} details={details ?? null} onSaved={setDetails} />
					<section className="rounded-2xl border border-neutral-200 p-4">
						<h3 className="mb-2 text-sm font-semibold text-neutral-900">{t("crm.deals")}</h3>
						{!activity.opportunities.length && <p className="text-sm text-neutral-500">{t("crm.noDeals")}</p>}
						<ul className="space-y-2">
							{activity.opportunities.map((deal) => (
								<li key={deal.id}>
									<Link href={`/crm?o=${encodeURIComponent(deal.id)}`} className="flex items-center gap-3 rounded-xl border border-neutral-200 px-3 py-2 hover:bg-neutral-50">
										<span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: deal.color }} />
										<span className="min-w-0 flex-1 truncate text-sm font-medium text-neutral-900">{deal.title}</span>
										<span className="shrink-0 text-xs text-neutral-500">{deal.stage}{dealValue(deal) ? ` · ${money(dealValue(deal))}` : ""}</span>
									</Link>
								</li>
							))}
						</ul>
						<form onSubmit={createDeal} className="mt-3 flex gap-2">
							<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("crm.newDeal")} aria-label={t("crm.newDeal")} maxLength={200} className="min-w-0 flex-1 rounded-xl border border-neutral-200 px-3 py-1.5 text-sm" />
							<button type="submit" disabled={!title.trim()} className="rounded-xl border border-neutral-200 px-3 text-sm font-medium disabled:opacity-40">{t("crm.create")}</button>
						</form>
						{failed && <p role="alert" className="mt-2 text-sm text-red-600">{t("crm.failed")}</p>}
					</section>
					<section className="rounded-2xl border border-neutral-200 p-4">
						<h3 className="mb-2 text-sm font-semibold text-neutral-900">{t("crm.history")}</h3>
						{!activity.emails.length && <p className="text-sm text-neutral-500">{t("crm.noHistory")}</p>}
						<ul className="divide-y divide-neutral-100">
							{activity.emails.map((mail) => (
								<li key={mail.id} className="flex gap-2 py-2 text-sm">
									<span className="text-neutral-400">{mail.direction === "outbound" ? "↗" : "↙"}</span>
									<span data-private className="min-w-0 flex-1 truncate text-neutral-700">{mail.subject || t("crm.noSubject")}</span>
									<span className="shrink-0 text-xs text-neutral-400">{shortDate(mail.createdAt)}</span>
								</li>
							))}
						</ul>
					</section>
				</>
			)}
		</div>
	);
}
