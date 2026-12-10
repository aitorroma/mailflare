import type { AppDatabase } from "@/db";

/** This fork allows shared mailboxes without a Team license. */
export async function isTeamMailboxSharingEnabled(_db: AppDatabase): Promise<boolean> {
	return true;
}
