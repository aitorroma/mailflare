"use client";

import { useParams } from "next/navigation";
import MeetingList from "./meeting-list";

/** List on the left, the chosen meeting on the right; on a phone, one at a time. */
export default function MeetingsLayout({ children }: { children: React.ReactNode }) {
	const { id } = useParams<{ id?: string }>();
	return (
		<div className="flex gap-3 p-2 lg:h-[calc(100dvh-5rem)] lg:p-3">
			<section className={`${id ? "hidden lg:block" : "block"} w-full min-w-0 rounded-2xl bg-white lg:w-[24rem] lg:shrink-0`}>
				<MeetingList selected={id ?? null} />
			</section>
			<section className={`${id ? "block" : "hidden lg:block"} min-w-0 flex-1 overflow-y-auto rounded-2xl bg-white`}>{children}</section>
		</div>
	);
}
