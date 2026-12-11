"use client";

import { Mail, X } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { MessageUnsubscribeButton } from "./unsubscribe-button";

/**
 * Gmail-style notice pinned to the top of an open message that carries a
 * List-Unsubscribe header. Closing it hides the banner for that message; the
 * small inline unsubscribe button next to the sender takes its place.
 */
export function MailingListBanner({ messageId, onDismiss }: { messageId: string; onDismiss: () => void }) {
	const { t } = useLanguage();
	return (
		<div className="mx-4 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 sm:flex-nowrap rounded-lg border border-neutral-200 bg-neutral-100 px-4 py-2.5 text-sm text-neutral-700 sm:mx-0 sm:ml-[var(--reader-indent,30px)]">
			<Mail className="h-4 w-4 shrink-0 text-neutral-500" aria-hidden="true" />
			<span className="min-w-0 flex-1">{t("message.mailingListNotice")}</span>
			{/* Fork: on a phone the button goes under the text, which otherwise got a column one word wide. */}
			<div className="order-last w-full pl-7 sm:order-none sm:w-auto sm:pl-0">
				<MessageUnsubscribeButton messageId={messageId} variant="row" />
			</div>
			<Button
				type="button"
				aria-label={t("navigation.close")}
				onClick={onDismiss}
				variant="round"
				size="round"
				className="text-neutral-500 before:bg-neutral-200 hover:text-neutral-700"
			>
				<X className="h-4 w-4" aria-hidden="true" />
			</Button>
		</div>
	);
}
