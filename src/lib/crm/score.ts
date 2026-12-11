/** Fork: how interested a proposal's visitors look, from 0 to 100. */
export type RoomEvent = { kind: "view" | "file" | "download" | "accept"; createdAt: Date; visitor: string; fileId: string };

export function roomScore(events: RoomEvent[], now = new Date()): number {
	if (events.some((event) => event.kind === "accept")) return 100;
	const days = new Set(events.map((event) => event.createdAt.toISOString().slice(0, 10)));
	const visitors = new Set(events.map((event) => event.visitor));
	const files = new Set(events.filter((event) => event.kind === "file").map((event) => event.fileId));
	const downloads = new Set(events.filter((event) => event.kind === "download").map((event) => event.fileId));
	if (!events.length) return 0;
	// Coming back another day, and passing it to someone else, say more than one long visit.
	const raw = 20 + (days.size - 1) * 15 + (visitors.size - 1) * 15 + files.size * 8 + downloads.size * 10;
	const quiet = (now.getTime() - Math.max(...events.map((event) => event.createdAt.getTime()))) / 86_400_000;
	const cooled = quiet > 14 ? 0.5 : quiet > 7 ? 0.75 : 1;
	return Math.min(95, Math.round(raw * cooled));
}
