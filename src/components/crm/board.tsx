"use client";

import { useState } from "react";
import { CalendarDays, Plus } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { contactLabel } from "@/lib/contacts/name-format";
import { dealValue, type OpportunityCard, type Stage } from "@/lib/crm/types";
import { isStale, money, shortDate } from "./api";

export function Board({ stages, items, selected, onOpen, onMove, onAdd }: {
	stages: Stage[]; items: OpportunityCard[]; selected: string | null;
	onOpen: (id: string) => void; onMove: (id: string, stageId: string) => void; onAdd: (stageId: string) => void;
}) {
	const { t } = useLanguage();
	const [over, setOver] = useState("");
	return (
		<div className="flex min-h-0 flex-1 gap-3 overflow-x-auto pb-2">
			{stages.map((stage) => {
				const column = items.filter((item) => item.stageId === stage.id);
				return (
					<section
						key={stage.id}
						aria-label={stage.name}
						onDragOver={(event) => { event.preventDefault(); setOver(stage.id); }}
						onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(""); }}
						onDrop={(event) => { event.preventDefault(); setOver(""); const id = event.dataTransfer.getData("text/plain"); if (id) onMove(id, stage.id); }}
						className={`flex min-w-56 flex-1 basis-56 flex-col rounded-2xl ${over === stage.id ? "ring-2 ring-blue-400" : ""}`}
						style={{ backgroundColor: `${stage.color}12` }}
					>
						<header className="px-3 pb-2 pt-3">
							<div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
								<span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: stage.color }} />
								<span className="truncate">{stage.name}</span>
								<span className="ml-auto rounded-full bg-white px-2 text-xs text-neutral-600">{column.length}</span>
							</div>
							<p className="mt-1 text-sm text-neutral-600">{money(column.reduce((sum, item) => sum + dealValue(item), 0))}</p>
						</header>
						<div className="min-h-24 flex-1 space-y-2 overflow-y-auto px-2">
							{column.map((item) => (
								<button
									key={item.id}
									type="button"
									draggable
									onDragStart={(event) => event.dataTransfer.setData("text/plain", item.id)}
									onClick={() => onOpen(item.id)}
									className={`block w-full cursor-grab rounded-xl border bg-white p-3 text-left shadow-sm hover:shadow ${selected === item.id ? "border-blue-500" : "border-transparent"}`}
								>
									<span className="flex items-start gap-2">
										<span className="min-w-0 flex-1">
											<span className="block truncate text-sm font-semibold text-neutral-900">{item.title}</span>
											<span className="block truncate text-xs text-neutral-500">{item.companyName ?? (item.contact ? contactLabel(item.contact) : "—")}</span>
										</span>
										<span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-neutral-800" style={{ backgroundColor: `${stage.color}30` }}>{(item.companyName ?? item.title).charAt(0).toUpperCase()}</span>
									</span>
									{item.companyName && item.contact && <span className="mt-1 block truncate text-xs text-neutral-500">{contactLabel(item.contact)}</span>}
									{item.tags.length > 0 && <span className="mt-2 flex flex-wrap gap-1">{item.tags.slice(0, 3).map((tag) => <span key={tag} className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] text-blue-700">{tag}</span>)}</span>}
									{item.nextStep && <span className="mt-2 block truncate text-xs text-neutral-700">→ {item.nextStep}</span>}
									<span className="mt-2 flex items-center justify-between gap-2 text-xs">
										<span className="font-semibold text-neutral-900">{dealValue(item) ? money(dealValue(item), item.currency) : "—"}</span>
										<span className="flex items-center gap-1 text-neutral-500"><CalendarDays size={12} />{item.closeDate ? shortDate(item.closeDate) : "—"}</span>
									</span>
									<span className="mt-1 flex items-center justify-between gap-2 text-[11px] text-neutral-400">
										<span>{shortDate(item.lastActivityAt)}</span>
										{item.overdueTasks > 0 ? <span className="font-semibold text-red-600">{t("crm.overdue", { count: item.overdueTasks })}</span>
											: stage.kind === "open" && isStale(item.lastActivityAt) ? <span className="font-semibold text-amber-600">{t("crm.stale")}</span>
											: item.openTasks > 0 ? <span>{t("crm.pendingCount", { count: item.openTasks })}</span> : null}
									</span>
								</button>
							))}
						</div>
						<button type="button" onClick={() => onAdd(stage.id)} className="flex items-center gap-1 px-3 py-2 text-sm font-medium text-blue-600 hover:underline"><Plus size={15} />{t("crm.addDeal")}</button>
					</section>
				);
			})}
		</div>
	);
}
