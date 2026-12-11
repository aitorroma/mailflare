"use client";

import { useEffect } from "react";

const KEY = "mailflare:privacy-blur";
const AMOUNT = /[€$£]\s?\d|\d\s?(?:[€$£]|(?:EUR|USD|GBP|euros?)(?![a-z]))/i;

/** Amounts appear in too many places to mark one by one: whatever shows money is tagged. */
function markAmounts() {
	const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const parent = node.parentElement;
		if (parent && !/^(SCRIPT|STYLE)$/.test(parent.tagName)) parent.toggleAttribute("data-private-amount", AMOUNT.test(node.nodeValue ?? "") || [...parent.childNodes].some((child) => child.nodeType === Node.TEXT_NODE && AMOUNT.test(child.nodeValue ?? "")));
	}
}

/**
 * Fork: Ctrl+Shift+. blurs the content of the mail and the amounts, for showing the app to someone.
 * Content is marked with data-private; the styles are in globals.css. The choice survives a reload.
 */
export function PrivacyBlur() {
	useEffect(() => {
		const root = document.documentElement;
		let frame = 0;
		const observer = new MutationObserver(() => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(markAmounts);
		});
		const apply = () => {
			const on = localStorage.getItem(KEY) === "on";
			root.classList.toggle("privacy-blur", on);
			observer.disconnect();
			if (!on) return;
			markAmounts();
			observer.observe(document.body, { childList: true, subtree: true, characterData: true });
		};
		const onKey = (event: KeyboardEvent) => {
			// The physical key: with Shift it types another character on many layouts.
			if (event.code !== "Period" || !event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey) return;
			event.preventDefault();
			event.stopPropagation();
			localStorage.setItem(KEY, root.classList.contains("privacy-blur") ? "off" : "on");
			apply();
		};
		apply();
		window.addEventListener("keydown", onKey, true);
		window.addEventListener("storage", apply);
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
			window.removeEventListener("keydown", onKey, true);
			window.removeEventListener("storage", apply);
		};
	}, []);
	return null;
}
