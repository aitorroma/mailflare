import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { contactDetails, contacts, crmCompanies, crmEnrollments, crmOpportunities, crmOpportunityContacts, crmSegments, crmSequences, crmStages, crmUnsubscribes, domains, mailboxes, messages, salesSettings } from "@/db/schema";
import { parseStoredDetails } from "@/lib/contacts/details-utils";
import { normalizeEmailAddress } from "@/lib/email/address";
import { sendEmail } from "@/lib/email/send";
import { newId } from "@/lib/ids";
import { createTask } from "@/lib/tasks/service";
import { domainOf, isIgnored, isProspect, parseDomains } from "./rules";

const DAY = 86_400_000;
const PER_TICK = 3;
const MAX_ENROLL = 200;

export type SegmentRules = { search?: string; domains?: string; excludeDomains?: string; writtenOnly?: boolean; inactiveDays?: number; activeDays?: number; opportunity?: "any" | "none" | "with"; stage?: string };
export type Step = { waitDays: number; subject: string; body: string };
type Person = { email: string; name: string; company: string; lastSeenAt: Date | null };

async function ownDomainSet(env: CloudflareEnv, userId: string) {
	const rows = await getDb(env).select({ hostname: domains.hostname }).from(mailboxes).innerJoin(domains, eq(mailboxes.domainId, domains.id)).where(eq(mailboxes.userId, userId));
	return new Set(rows.map((row) => row.hostname.toLowerCase()));
}

/** The contacts a segment holds today. Blocked people, unsubscribed people, machines and our own domains never are. */
export async function segmentPeople(env: CloudflareEnv, userId: string, rules: SegmentRules, now = new Date()): Promise<Person[]> {
	const db = getDb(env);
	const own = await ownDomainSet(env, userId);
	const [settings] = await db.select({ ignored: salesSettings.ignoredDomains }).from(salesSettings).where(eq(salesSettings.userId, userId)).limit(1);
	const excluded = parseDomains(`${settings?.ignored ?? ""} ${rules.excludeDomains ?? ""}`);
	const wanted = parseDomains(rules.domains ?? "");
	const left = new Set((await db.select({ email: crmUnsubscribes.email }).from(crmUnsubscribes).where(eq(crmUnsubscribes.userId, userId))).map((row) => row.email));
	const rows = await db.select({ id: contacts.id, email: contacts.email, name: contacts.displayName, source: contacts.source, blocked: contacts.blocked, lastSeenAt: contacts.lastSeenAt })
		.from(contacts).where(eq(contacts.userId, userId)).orderBy(desc(contacts.lastSeenAt)).limit(5000);
	const details = new Map((await db.select({ id: contactDetails.contactId, details: contactDetails.details }).from(contactDetails).innerJoin(contacts, eq(contactDetails.contactId, contacts.id)).where(eq(contacts.userId, userId)))
		.map((row) => [row.id, parseStoredDetails(row.details)]));
	const links = await db.select({ contactId: crmOpportunityContacts.contactId, stage: crmStages.name }).from(crmOpportunityContacts)
		.innerJoin(crmOpportunities, eq(crmOpportunityContacts.opportunityId, crmOpportunities.id)).innerJoin(crmStages, eq(crmOpportunities.stageId, crmStages.id))
		.where(eq(crmOpportunityContacts.userId, userId));
	const companies = new Map((await db.select({ name: crmCompanies.name, domain: crmCompanies.domain }).from(crmCompanies).where(eq(crmCompanies.userId, userId))).flatMap((item) => (item.domain ? [[item.domain.toLowerCase(), item.name]] : [])));
	const search = rules.search?.trim().toLowerCase();
	return rows.flatMap((row) => {
		const domain = domainOf(row.email);
		const company = details.get(row.id)?.organization ?? companies.get(domain) ?? "";
		const stages = links.filter((link) => link.contactId === row.id).map((link) => link.stage.toLowerCase());
		const idle = row.lastSeenAt ? (now.getTime() - row.lastSeenAt.getTime()) / DAY : Number.POSITIVE_INFINITY;
		if (row.blocked || left.has(row.email) || !isProspect(row.email, own, excluded)) return [];
		if (wanted.length && !isIgnored(domain, wanted)) return [];
		if (rules.writtenOnly && row.source !== "outbound" && row.source !== "manual") return [];
		if (search && !`${row.name ?? ""} ${row.email} ${company}`.toLowerCase().includes(search)) return [];
		if (rules.inactiveDays && idle < rules.inactiveDays) return [];
		if (rules.activeDays && idle > rules.activeDays) return [];
		if (rules.opportunity === "none" && stages.length) return [];
		if (rules.opportunity === "with" && !stages.length) return [];
		if (rules.stage && !stages.includes(rules.stage.toLowerCase())) return [];
		return [{ email: row.email, name: row.name ?? "", company, lastSeenAt: row.lastSeenAt }];
	});
}

export const readSteps = (value: string): Step[] => { try { return JSON.parse(value) as Step[]; } catch { return []; } };

export async function listAll(env: CloudflareEnv, userId: string) {
	const db = getDb(env);
	const segments = await db.select().from(crmSegments).where(eq(crmSegments.userId, userId)).orderBy(asc(crmSegments.name));
	const sequences = await db.select().from(crmSequences).where(eq(crmSequences.userId, userId)).orderBy(desc(crmSequences.createdAt));
	const counts = await db.select({ sequenceId: crmEnrollments.sequenceId, status: crmEnrollments.status, total: sql<number>`count(*)` }).from(crmEnrollments).where(eq(crmEnrollments.userId, userId)).groupBy(crmEnrollments.sequenceId, crmEnrollments.status);
	const boxes = await db.select({ id: mailboxes.id, localPart: mailboxes.localPart, hostname: domains.hostname }).from(mailboxes).innerJoin(domains, eq(mailboxes.domainId, domains.id)).where(eq(mailboxes.userId, userId));
	return {
		segments: segments.map((item) => ({ id: item.id, name: item.name, rules: JSON.parse(item.rules) as SegmentRules })),
		sequences: sequences.map((item) => ({ id: item.id, name: item.name, mailboxId: item.mailboxId, status: item.status, dailyLimit: item.dailyLimit, steps: readSteps(item.steps), counts: Object.fromEntries(counts.filter((row) => row.sequenceId === item.id).map((row) => [row.status, Number(row.total)])) })),
		mailboxes: boxes.map((box) => ({ id: box.id, address: `${box.localPart}@${box.hostname}` })),
	};
}

export async function saveSegment(env: CloudflareEnv, userId: string, name: string, rules: SegmentRules): Promise<string> {
	const id = newId("seg");
	await getDb(env).insert(crmSegments).values({ id, userId, name: name.trim().slice(0, 200), rules: JSON.stringify(rules) });
	return id;
}

export async function deleteSegment(env: CloudflareEnv, userId: string, id: string): Promise<void> {
	await getDb(env).delete(crmSegments).where(and(eq(crmSegments.id, id), eq(crmSegments.userId, userId)));
}

const mine = (userId: string, id: string) => and(eq(crmSequences.id, id), eq(crmSequences.userId, userId));

export async function saveSequence(env: CloudflareEnv, userId: string, input: { id?: string; name: string; mailboxId: string; dailyLimit: number; steps: Step[] }): Promise<string | null> {
	const db = getDb(env);
	const [box] = await db.select({ id: mailboxes.id }).from(mailboxes).where(and(eq(mailboxes.id, input.mailboxId), eq(mailboxes.userId, userId))).limit(1);
	const steps = input.steps.slice(0, 6).map((step, index) => ({ waitDays: index === 0 ? 0 : Math.min(60, Math.max(1, Math.round(step.waitDays))), subject: step.subject.trim().slice(0, 200), body: step.body.trim().slice(0, 2000) }));
	if (!box || !steps.length || !steps[0].subject || steps.some((step) => !step.body)) return null;
	const values = { name: input.name.trim().slice(0, 200), mailboxId: box.id, dailyLimit: Math.min(100, Math.max(1, Math.round(input.dailyLimit))), steps: JSON.stringify(steps) };
	if (input.id) {
		// Editing stops it, so what goes out is always what was last switched on.
		const [updated] = await db.update(crmSequences).set({ ...values, status: "paused" }).where(mine(userId, input.id)).returning({ id: crmSequences.id });
		return updated?.id ?? null;
	}
	const id = newId("sqn");
	await db.insert(crmSequences).values({ id, userId, ...values });
	return id;
}

export async function deleteSequence(env: CloudflareEnv, userId: string, id: string): Promise<void> {
	await getDb(env).delete(crmSequences).where(mine(userId, id));
}

export async function setSequenceStatus(env: CloudflareEnv, userId: string, id: string, status: "active" | "paused", baseUrl: string): Promise<boolean> {
	const [updated] = await getDb(env).update(crmSequences).set({ status, ...(status === "active" ? { baseUrl } : {}) }).where(mine(userId, id)).returning({ id: crmSequences.id });
	return !!updated;
}

/** Adds the segment's people who are not in this sequence, nor active in another. Nothing is sent while it is off. */
export async function enroll(env: CloudflareEnv, userId: string, sequenceId: string, segmentId: string): Promise<number | null> {
	const db = getDb(env);
	const [sequence] = await db.select({ id: crmSequences.id }).from(crmSequences).where(mine(userId, sequenceId)).limit(1);
	const [segment] = await db.select().from(crmSegments).where(and(eq(crmSegments.id, segmentId), eq(crmSegments.userId, userId))).limit(1);
	if (!sequence || !segment) return null;
	const taken = await db.select({ email: crmEnrollments.email, sequenceId: crmEnrollments.sequenceId, status: crmEnrollments.status }).from(crmEnrollments).where(eq(crmEnrollments.userId, userId));
	const skip = new Set(taken.filter((row) => row.sequenceId === sequenceId || row.status === "active").map((row) => row.email));
	const people = (await segmentPeople(env, userId, JSON.parse(segment.rules) as SegmentRules)).filter((person) => !skip.has(person.email)).slice(0, MAX_ENROLL);
	const now = new Date();
	for (const person of people) {
		await db.insert(crmEnrollments).values({ id: `${sequenceId}|${person.email}`, sequenceId, userId, email: person.email, name: person.name, company: person.company, nextAt: now, createdAt: now, token: `${newId()}${newId()}`.replace(/[^A-Za-z0-9]/g, "").slice(0, 32) }).onConflictDoNothing();
	}
	return people.length;
}

export async function unsubscribe(env: CloudflareEnv, token: string): Promise<boolean> {
	if (!/^[A-Za-z0-9]{16,64}$/.test(token)) return false;
	const db = getDb(env);
	const [row] = await db.select({ userId: crmEnrollments.userId, email: crmEnrollments.email }).from(crmEnrollments).where(eq(crmEnrollments.token, token)).limit(1);
	if (!row) return false;
	await db.insert(crmUnsubscribes).values({ id: `${row.userId}|${row.email}`, userId: row.userId, email: row.email }).onConflictDoNothing();
	await db.update(crmEnrollments).set({ status: "unsubscribed" }).where(and(eq(crmEnrollments.userId, row.userId), eq(crmEnrollments.email, row.email), eq(crmEnrollments.status, "active")));
	return true;
}

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** {{nombre}} is the first name, {{empresa}} the company; unknown ones are left empty without a stray space. */
export function fill(template: string, person: { name: string; company: string }): string {
	const first = person.name.trim().split(/\s+/)[0] ?? "";
	const name = first.includes("@") ? "" : first.charAt(0).toUpperCase() + first.slice(1);
	return template.replace(/[ \t]?\{\{\s*(nombre|name)\s*\}\}/gi, (match) => (name ? `${match.startsWith(" ") ? " " : ""}${name}` : ""))
		.replace(/\{\{\s*(empresa|company)\s*\}\}/gi, person.company);
}

/**
 * Cron: sends the due steps of the sequences that are on, on working days in office hours, a few at a time and under
 * each sequence's daily limit. Someone who wrote back, or left, gets nothing more.
 */
export async function runSequences(env: CloudflareEnv, now: Date, send: typeof sendEmail = sendEmail): Promise<void> {
	if (now.getUTCDay() === 0 || now.getUTCDay() === 6 || now.getUTCHours() < 7 || now.getUTCHours() >= 16) return;
	const db = getDb(env);
	const dayStart = new Date(now.toISOString().slice(0, 10));
	for (const sequence of await db.select().from(crmSequences).where(eq(crmSequences.status, "active")).limit(10)) {
		const steps = readSteps(sequence.steps);
		const [sent] = await db.select({ total: sql<number>`count(*)` }).from(crmEnrollments).where(and(eq(crmEnrollments.sequenceId, sequence.id), gte(crmEnrollments.sentAt, dayStart)));
		const room = Math.min(PER_TICK, sequence.dailyLimit - Number(sent?.total ?? 0));
		if (room <= 0) continue;
		const [box] = await db.select({ localPart: mailboxes.localPart, hostname: domains.hostname, displayName: mailboxes.displayName, signature: mailboxes.signature, userId: mailboxes.userId })
			.from(mailboxes).innerJoin(domains, eq(mailboxes.domainId, domains.id)).where(eq(mailboxes.id, sequence.mailboxId)).limit(1);
		if (!box || box.userId !== sequence.userId || !sequence.baseUrl) continue;
		const address = `${box.localPart}@${box.hostname}`;
		const due = await db.select().from(crmEnrollments).where(and(eq(crmEnrollments.sequenceId, sequence.id), eq(crmEnrollments.status, "active"), lte(crmEnrollments.nextAt, now))).orderBy(asc(crmEnrollments.nextAt)).limit(room);
		for (const person of due) {
			// Claimed before sending, so an overlapping run cannot send the same step twice.
			const [claimed] = await db.update(crmEnrollments).set({ nextAt: new Date(now.getTime() + DAY) }).where(and(eq(crmEnrollments.id, person.id), eq(crmEnrollments.status, "active"), lte(crmEnrollments.nextAt, now))).returning({ id: crmEnrollments.id });
			if (!claimed) continue;
			const replies = await db.select({ fromAddr: messages.fromAddr }).from(messages)
				.where(and(eq(messages.mailboxId, sequence.mailboxId), eq(messages.direction, "inbound"), gte(messages.createdAt, person.createdAt), sql`instr(lower(${messages.fromAddr}), ${person.email}) > 0`)).limit(5);
			if (replies.some((row) => normalizeEmailAddress(row.fromAddr) === person.email)) {
				await db.update(crmEnrollments).set({ status: "replied" }).where(eq(crmEnrollments.id, person.id));
				await createTask(env, sequence.userId, { title: `Ha respondido ${person.name || person.email} (${sequence.name})`, dueDate: now.toISOString().slice(0, 10), priority: "high" });
				continue;
			}
			const [gone] = await db.select({ id: crmUnsubscribes.id }).from(crmUnsubscribes).where(eq(crmUnsubscribes.id, `${sequence.userId}|${person.email}`)).limit(1);
			const step = steps[person.step];
			if (gone || !step) {
				await db.update(crmEnrollments).set({ status: gone ? "unsubscribed" : "done" }).where(eq(crmEnrollments.id, person.id));
				continue;
			}
			const previous = person.messageId ? (await db.select({ subject: messages.subject, providerMessageId: messages.providerMessageId, threadId: messages.threadId }).from(messages).where(eq(messages.id, person.messageId)).limit(1))[0] : undefined;
			const subject = step.subject ? fill(step.subject, person) : previous?.subject ? `Re: ${previous.subject.replace(/^re:\s*/i, "")}` : fill(steps[0].subject, person);
			const body = fill(step.body, person);
			const link = `${sequence.baseUrl}/u/${person.token}`;
			const signature = box.signature?.trim() ? (/<[a-z][\s\S]*>/i.test(box.signature) ? box.signature : escapeHtml(box.signature).replace(/\n/g, "<br>")) : "";
			const footer = `Si no quieres recibir más correos como este, <a href="${link}">date de baja aquí</a>.`;
			try {
				const result = await send(env, {
					userId: sequence.userId, mailboxId: sequence.mailboxId, from: box.displayName ? `"${box.displayName.replace(/"/g, "")}" <${address}>` : address, to: person.email, subject,
					text: `${body}\n\n--\nSi no quieres recibir más correos como este: ${link}`,
					html: `<div>${escapeHtml(body).replace(/\n/g, "<br>")}</div>${signature ? `<br><div>${signature}</div>` : ""}<p style="font-size:12px;color:#888">${footer}</p>`,
					headers: { "List-Unsubscribe": `<${sequence.baseUrl}/api/public/unsubscribe/${person.token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
					inReplyTo: previous?.providerMessageId ?? null, references: previous?.providerMessageId ?? null, threadId: previous?.threadId ?? null,
				});
				const next = steps[person.step + 1];
				await db.update(crmEnrollments).set({ step: person.step + 1, status: next ? "active" : "done", sentAt: now, messageId: result.messageId, nextAt: new Date(now.getTime() + (next?.waitDays ?? 0) * DAY) }).where(eq(crmEnrollments.id, person.id));
			} catch (error) {
				// Not retried: an address that fails once should not be hammered.
				console.error("Sequence send failed", error);
				await db.update(crmEnrollments).set({ status: "failed" }).where(eq(crmEnrollments.id, person.id));
			}
		}
	}
}
