"use client";

import { useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { authFetch } from "@/lib/auth/client";
import { PROJECT_COLORS, type TaskProject } from "@/lib/tasks/model";
import { fieldClass } from "./task-ui";

/** Creates a project, or edits the one given. */
export function ProjectForm({ project, onSaved, onDeleted, onCancel }: { project?: TaskProject; onSaved: (id: string) => void; onDeleted: () => void; onCancel: () => void }) {
	const { t } = useLanguage();
	const [name, setName] = useState(project?.name ?? "");
	const [color, setColor] = useState(project?.color ?? PROJECT_COLORS[0]);
	const [sections, setSections] = useState<{ id?: string; name: string }[]>(project?.sections ?? []);
	const [failed, setFailed] = useState(false);

	async function submit(event: React.FormEvent) {
		event.preventDefault();
		const response = await authFetch("/api/tasks/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: project?.id, name, color, sections }) }).catch(() => null);
		if (!response?.ok) return setFailed(true);
		onSaved(((await response.json()) as { id: string }).id);
	}

	async function remove() {
		if (!project || !window.confirm(t("tasks.deleteProjectConfirm"))) return;
		const response = await authFetch(`/api/tasks/projects?${new URLSearchParams({ id: project.id })}`, { method: "DELETE" }).catch(() => null);
		if (!response?.ok) return setFailed(true);
		onDeleted();
	}

	return (
		<form onSubmit={submit} className="max-w-md space-y-3 rounded-2xl bg-white p-4">
			<input value={name} maxLength={100} autoFocus onChange={(event) => setName(event.target.value)} placeholder={t("tasks.projectName")} aria-label={t("tasks.projectName")} className={fieldClass} />
			<div role="group" aria-label={t("tasks.color")} className="flex flex-wrap gap-2">
				{PROJECT_COLORS.map((item) => (
					<button key={item} type="button" aria-label={item} aria-pressed={color === item} onClick={() => setColor(item)} className="h-6 w-6 rounded-full" style={{ background: item, outline: color === item ? `2px solid ${item}` : "none", outlineOffset: 2 }} />
				))}
			</div>
			<div className="space-y-2">
				<span className="block text-xs font-medium text-neutral-500">{t("tasks.sections")}</span>
				{sections.map((section, index) => (
					<div key={section.id ?? index} className="flex gap-2">
						<input value={section.name} maxLength={100} aria-label={t("tasks.field.sectionId")} onChange={(event) => setSections(sections.map((item, at) => (at === index ? { ...item, name: event.target.value } : item)))} className={fieldClass} />
						<button type="button" aria-label={t("tasks.removeSection")} title={t("tasks.removeSection")} onClick={() => setSections(sections.filter((_, at) => at !== index))} className="px-1 text-neutral-400 hover:text-red-600">✕</button>
					</div>
				))}
				<button type="button" onClick={() => setSections([...sections, { name: "" }])} className="text-sm text-blue-600 hover:underline">+ {t("tasks.addSection")}</button>
			</div>
			{failed && <p role="alert" className="text-sm text-red-600">{t("tasks.failed")}</p>}
			<div className="flex flex-wrap items-center gap-2">
				<Button type="submit" size="sm" disabled={!name.trim()}>{t("tasks.save")}</Button>
				<button type="button" onClick={onCancel} className="px-2 py-1 text-sm text-neutral-600">{t("tasks.cancel")}</button>
				{project && <button type="button" onClick={() => void remove()} className="ml-auto text-sm text-red-600 hover:underline">{t("tasks.deleteProject")}</button>}
			</div>
		</form>
	);
}
