import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { contactDetails, contacts, domains, mailboxes, messages } from "@/db/schema";
import { getMailboxAccessLevel } from "@/lib/mailboxes/access";
import { parseStoredDetails } from "@/lib/contacts/details-utils";
import { normalizeEmailAddress, splitEmailAddressList } from "@/lib/email/address";
import { createTask } from "@/lib/tasks/service";
import { addActivity, createOpportunity, linkContactByEmail, listOpportunities } from "./service";

type User = Parameters<typeof getMailboxAccessLevel>[1];

const PUBLIC_MAIL = /^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|mac|aol|gmx|proton|protonmail|pm|zoho|telefonica|movistar|orange|terra|wanadoo|ono)\./;

/** The email, only if this user can read its mailbox. */
async function readable(env: CloudflareEnv, user: User, messageId: string) {
	const db = getDb(env);
	const [message] = await db.select({ id: messages.id, mailboxId: messages.mailboxId, userId: messages.userId, privateDraft: messages.privateDraft, status: messages.status, direction: messages.direction, fromAddr: messages.fromAddr, toAddr: messages.toAddr, subject: messages.subject, createdAt: messages.createdAt })
		.from(messages).where(eq(messages.id, messageId)).limit(1);
	if (!message?.mailboxId || (message.status === "draft" && message.userId !== user.id)) return null;
	return (await getMailboxAccessLevel(db, user, message.mailboxId))?.canRead ? message : null;
}

/** Who the email is with: the sender, or for sent mail the first recipient who is not one of our own addresses. */
async function otherPerson(env: CloudflareEnv, message: NonNullable<Awaited<ReturnType<typeof readable>>>): Promise<string> {
	if (message.direction === "inbound") return normalizeEmailAddress(message.fromAddr);
	const to = splitEmailAddressList(message.toAddr).map(normalizeEmailAddress);
	const ours = await getDb(env).select({ localPart: mailboxes.localPart, hostname: domains.hostname }).from(mailboxes).innerJoin(domains, eq(mailboxes.domainId, domains.id))
		.where(inArray(domains.hostname, [...new Set(to.slice(0, 50).map((address) => address.split("@")[1] ?? ""))]));
	const own = new Set(ours.map((row) => `${row.localPart}@${row.hostname}`.toLowerCase()));
	return to.find((address) => !own.has(address)) ?? to[0] ?? "";
}

/** What the "add to CRM" dialog starts with. */
export async function emailContext(env: CloudflareEnv, user: User, messageId: string) {
	const message = await readable(env, user, messageId);
	if (!message) return null;
	const email = await otherPerson(env, message);
	const db = getDb(env);
	const [contact] = await db.select({ id: contacts.id, displayName: contacts.displayName }).from(contacts).where(and(eq(contacts.userId, user.id), eq(contacts.email, email))).limit(1);
	const [stored] = contact ? await db.select({ details: contactDetails.details }).from(contactDetails).where(eq(contactDetails.contactId, contact.id)).limit(1) : [];
	const domain = email.split("@")[1] ?? "";
	const label = domain.split(".")[0] ?? "";
	const company = parseStoredDetails(stored?.details).organization ?? (PUBLIC_MAIL.test(domain) ? "" : label.charAt(0).toUpperCase() + label.slice(1));
	const [mine, all] = await Promise.all([contact ? listOpportunities(env, user.id, contact.id) : [], listOpportunities(env, user.id)]);
	const theirs = new Set(mine.map((deal) => deal.id));
	return {
		email, name: contact?.displayName ?? null, subject: (message.subject ?? "").replace(/^\s*((re|rv|fwd?)\s*:\s*)+/i, ""), company,
		opportunities: [...mine, ...all.filter((deal) => !theirs.has(deal.id))].map((deal) => ({ id: deal.id, title: deal.title, theirs: theirs.has(deal.id) })),
	};
}

export type EmailAction =
	| { action: "deal"; title: string; company?: string; amount?: number }
	| { action: "link"; opportunityId: string }
	| { action: "task"; title: string; dueDate?: string | null; priority?: "low" | "normal" | "high"; opportunityId?: string | null };

export async function applyEmailAction(env: CloudflareEnv, user: User, messageId: string, input: EmailAction): Promise<{ opportunityId?: string; taskId?: string } | null> {
	const message = await readable(env, user, messageId);
	if (!message) return null;
	const email = await otherPerson(env, message);
	const note = `Correo del ${message.createdAt.toLocaleDateString("es-ES")} con ${email}: ${message.subject || "(sin asunto)"}`;
	if (input.action === "task") {
		const [contact] = await getDb(env).select({ id: contacts.id }).from(contacts).where(and(eq(contacts.userId, user.id), eq(contacts.email, email))).limit(1);
		const taskId = await createTask(env, user.id, { title: input.title, dueDate: input.dueDate, priority: input.priority, opportunityId: input.opportunityId, contactId: contact?.id, messageId });
		return taskId ? { taskId } : null;
	}
	const opportunityId = input.action === "deal" ? await createOpportunity(env, user.id, { title: input.title, companyName: input.company, amount: input.amount }) : input.opportunityId;
	// addActivity refuses an opportunity that is not the user's own, so it goes first.
	if (!opportunityId || !(await addActivity(env, user.id, opportunityId, "note", note))) return null;
	await linkContactByEmail(env, user.id, opportunityId, email);
	return { opportunityId };
}
