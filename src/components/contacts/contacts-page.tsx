"use client";

import { useEffect, useState } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Plus, Search, UsersRound } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { contactLabel } from "@/lib/contacts/name-format";
import { ContactAvatar } from "./contact-avatar";
import { ContactDeleteDialog } from "./contact-delete-dialog";
import { ContactEditDialog } from "./contact-edit-dialog";
import { ContactPane } from "./contact-pane";
import type { ContactListItem } from "./contacts-page-types";
import { CONTACTS_PAGE_SIZE, fetchContacts } from "./contacts-page-utils";

const SEARCH_DEBOUNCE_MS = 250;
const FILTERS = ["name", "recent", "blocked"] as const;

/** The address book: the list on the left, the chosen person on the right. */
export function ContactsPage() {
	const { t } = useLanguage();
	const queryClient = useQueryClient();
	const { selectedMailbox } = useSelectedMailbox();
	const mailboxId = selectedMailbox?.id ?? "";
	const [input, setInput] = useState("");
	const [query, setQuery] = useState("");
	const [filter, setFilter] = useState<(typeof FILTERS)[number]>("name");
	const [selected, setSelected] = useState<ContactListItem | null>(null);
	const [editOpen, setEditOpen] = useState(false);
	const [editing, setEditing] = useState<ContactListItem | null>(null);
	const [deleting, setDeleting] = useState<ContactListItem | null>(null);

	useEffect(() => {
		const timer = setTimeout(() => setQuery(input.trim()), SEARCH_DEBOUNCE_MS);
		return () => clearTimeout(timer);
	}, [input]);
	useEffect(() => setSelected(null), [mailboxId]);

	const contacts = useInfiniteQuery({
		queryKey: ["contacts", mailboxId, query, filter],
		enabled: !!mailboxId,
		initialPageParam: 0,
		queryFn: ({ pageParam }) => fetchContacts(mailboxId, query, { offset: pageParam, sort: filter === "recent" ? "recent" : "name", blocked: filter === "blocked" }),
		getNextPageParam: (last, pages) => (last.length === CONTACTS_PAGE_SIZE ? pages.length * CONTACTS_PAGE_SIZE : undefined),
	});
	const items = contacts.data?.pages.flat() ?? [];
	const refresh = () => void queryClient.invalidateQueries({ queryKey: ["contacts", mailboxId] });

	// Alphabetical lists are broken up by initial.
	const initial = (item: ContactListItem) => (filter === "name" ? contactLabel(item).charAt(0).normalize("NFD").charAt(0).toUpperCase().replace(/[^A-Z]/, "#") : "");

	return (
		<div className="flex gap-3 p-2 lg:h-[calc(100dvh-5rem)] lg:p-3">
			<section className={`${selected ? "hidden lg:flex" : "flex"} w-full min-w-0 flex-col gap-3 rounded-2xl bg-white p-4 lg:w-[24rem] lg:shrink-0`}>
				<div className="flex items-center gap-2">
					<h1 className="flex-1 text-2xl font-semibold text-neutral-900">{t("contacts.title")}</h1>
					<button type="button" disabled={!mailboxId} onClick={() => { setEditing(null); setEditOpen(true); }} aria-label={t("contacts.add")} title={t("contacts.add")} className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 hover:bg-blue-100 disabled:opacity-40"><Plus size={19} /></button>
				</div>
				<label className="relative block">
					<Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
					<input type="search" value={input} onChange={(event) => setInput(event.target.value)} placeholder={t("contacts.search")} aria-label={t("contacts.search")} className="h-10 w-full rounded-xl border border-neutral-200 bg-white pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none" />
				</label>
				<div className="flex gap-2">
					{FILTERS.map((name) => <button key={name} type="button" aria-pressed={filter === name} onClick={() => setFilter(name)} className={`h-9 rounded-full border px-4 text-sm font-medium ${filter === name ? "border-blue-600 bg-blue-600 text-white" : "border-neutral-200 text-neutral-700 hover:bg-neutral-50"}`}>{t(`contacts.filter.${name}`)}</button>)}
				</div>
				<div className="min-h-0 flex-1 overflow-y-auto">
					{contacts.isLoading && <p className="p-3 text-sm text-neutral-500">{t("crm.loading")}</p>}
					{contacts.isError && <p role="alert" className="p-3 text-sm text-red-600">{t("contacts.loadFailed")}</p>}
					{contacts.isSuccess && !items.length && <p className="p-6 text-center text-sm text-neutral-500">{query || filter === "blocked" ? t("contacts.emptySearch") : t("contacts.empty")}</p>}
					<ul>
						{items.map((item, index) => {
							const label = contactLabel(item);
							const letter = initial(item);
							return (
								<li key={item.id}>
									{letter && (index === 0 || initial(items[index - 1]) !== letter) && <p className="sticky top-0 bg-white px-3 py-1 text-xs font-semibold text-neutral-400">{letter}</p>}
									<button type="button" onClick={() => setSelected(item)} aria-current={selected?.id === item.id} className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left ${selected?.id === item.id ? "border-blue-500 bg-blue-50" : "border-transparent hover:bg-neutral-50"}`}>
										<ContactAvatar mailboxId={mailboxId} address={item.email} name={label === item.email ? "" : label} hasManagedAvatar={item.hasAvatar} />
										<span className="min-w-0 flex-1">
											<span className="block truncate text-sm font-semibold text-neutral-900">{label}</span>
											<span className="block truncate text-xs text-neutral-500">{item.email}</span>
										</span>
										{item.blocked && <Ban className="h-3.5 w-3.5 shrink-0 text-red-600" />}
									</button>
								</li>
							);
						})}
					</ul>
					{contacts.hasNextPage && <button type="button" disabled={contacts.isFetchingNextPage} onClick={() => void contacts.fetchNextPage()} className="w-full py-3 text-sm font-medium text-blue-600 hover:underline">{t("contacts.more")}</button>}
				</div>
			</section>
			<section className={`${selected ? "block" : "hidden lg:block"} min-w-0 flex-1 overflow-y-auto rounded-2xl bg-white`}>
				{selected ? (
					<ContactPane mailboxId={mailboxId} contact={selected} onBack={() => setSelected(null)} onEdit={() => { setEditing(selected); setEditOpen(true); }} onDelete={() => setDeleting(selected)} />
				) : (
					<div className="flex h-full min-h-64 flex-col items-center justify-center gap-3 p-8 text-center">
						<span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600"><UsersRound className="h-7 w-7" /></span>
						<p className="max-w-xs text-sm text-neutral-500">{t("contacts.choose")}</p>
					</div>
				)}
			</section>

			<ContactEditDialog mailboxId={mailboxId} contact={editing} open={editOpen} onOpenChange={setEditOpen} onSaved={(saved) => { refresh(); setSelected(saved); }} />
			<ContactDeleteDialog mailboxId={mailboxId} contact={deleting} onOpenChange={(open) => { if (!open) setDeleting(null); }} onDeleted={() => { refresh(); setSelected(null); }} />
		</div>
	);
}
