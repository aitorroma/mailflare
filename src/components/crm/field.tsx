"use client";

import { useEffect, useState } from "react";

export const inputClass = "mt-1 block w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-500 focus:outline-none";

/** A field that saves itself when it is left, if it changed. */
export function Field({ label, value, onSave, type = "text", multiline, maxLength = 200, placeholder, inputMode }: {
	label: string; value: string; onSave: (value: string) => void; type?: string; multiline?: boolean; maxLength?: number; placeholder?: string; inputMode?: "decimal";
}) {
	const [draft, setDraft] = useState(value);
	useEffect(() => setDraft(value), [value]);
	const common = {
		value: draft,
		maxLength,
		placeholder,
		className: inputClass,
		onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(event.target.value),
		onBlur: () => { if (draft !== value) onSave(draft); },
	};
	return (
		<label className="block min-w-0 text-xs font-medium text-neutral-500">
			{label}
			{multiline ? <textarea {...common} rows={4} /> : <input {...common} type={type} inputMode={inputMode} onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()} />}
		</label>
	);
}
