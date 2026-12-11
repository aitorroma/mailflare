import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { contactDetails, contacts, crmCompanies, perfexConnections } from "@/db/schema";
import { decryptMcpSecret, encryptMcpSecret, isMcpEncryptionAvailable } from "@/lib/agent/mcp/secrets";
import { mergeContactDetails, normalizeContactDetails, parseStoredDetails } from "@/lib/contacts/details-utils";
import { getContactId } from "@/lib/contacts/utils";
import { normalizeEmailAddress } from "@/lib/email/address";
import { newId } from "@/lib/ids";
import { normalizePerfexUrl, perfexEach, perfexGet, PerfexError, text, type PerfexAccess, type PerfexRow } from "./client";

const context = (userId: string, url: string) => `perfex:${userId}:${url}`;

async function stored(env: CloudflareEnv, userId: string) {
	const [row] = await getDb(env).select().from(perfexConnections).where(eq(perfexConnections.userId, userId)).limit(1);
	return row ?? null;
}

export async function perfexStatus(env: CloudflareEnv, userId: string) {
	const row = await stored(env, userId);
	return { available: isMcpEncryptionAvailable(env), url: row?.url ?? null, importedAt: row?.importedAt?.toISOString() ?? null };
}

export async function perfexAccess(env: CloudflareEnv, userId: string): Promise<PerfexAccess> {
	const row = await stored(env, userId);
	if (!row) throw new PerfexError("PerfexCRM no está conectado. Se configura en Ajustes → PerfexCRM.");
	return { url: row.url, token: await decryptMcpSecret(env, row.token, context(userId, row.url)) };
}

/** Saved only once Perfex has answered with it. */
export async function connectPerfex(env: CloudflareEnv, userId: string, address: string, secret: string) {
	if (!isMcpEncryptionAvailable(env)) throw new PerfexError("Falta MCP_ENCRYPTION_KEY en el servidor para guardar el token cifrado.");
	const url = normalizePerfexUrl(address);
	if (!url) throw new PerfexError("La dirección debe ser pública y empezar por https://");
	const token = secret.trim().replace(/^authtoken\s*[:=]\s*/i, "");
	if (!token) throw new PerfexError("Falta el token.");
	await perfexGet({ url, token }, "customers");
	const values = { url, token: await encryptMcpSecret(env, token, context(userId, url)), importedAt: null };
	await getDb(env).insert(perfexConnections).values({ userId, ...values, createdAt: new Date() }).onConflictDoUpdate({ target: perfexConnections.userId, set: values });
}

export async function disconnectPerfex(env: CloudflareEnv, userId: string) {
	await getDb(env).delete(perfexConnections).where(eq(perfexConnections.userId, userId));
}

type PersonRow = { email: string; name: string; phone: string; title: string };
type ClientRow = { id: string; name: string; taxId: string; phone: string; address: string; country: string; domain: string; people: PersonRow[] };

const hostname = (website: string) => {
	if (!website) return "";
	try { return new URL(website.includes("://") ? website : `https://${website}`).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; }
};

const toClient = (row: PerfexRow): ClientRow => ({
	id: text(row.userid), name: text(row.company).slice(0, 200), taxId: text(row.vat).slice(0, 40), phone: text(row.phonenumber).slice(0, 60),
	address: [text(row.address), [text(row.zip), text(row.city)].filter(Boolean).join(" "), text(row.state)].filter(Boolean).join(", ").slice(0, 300),
	// Perfex keeps countries as numbers; 209 is Spain.
	country: text(row.country) === "209" ? "España" : "", domain: hostname(text(row.website)), people: [],
});

/** The active customers and their people. The API only gives contacts one customer at a time. */
async function readClients(access: PerfexAccess, wanted?: Set<string>): Promise<ClientRow[]> {
	const clients = (await perfexGet(access, "customers")).filter((row) => text(row.active) !== "0").map(toClient)
		.filter((client) => /^\d+$/.test(client.id) && client.name && (!wanted || wanted.has(client.id)));
	if (clients.length > 300) throw new PerfexError("Hay más de 300 clientes; elige menos de una vez.");
	await perfexEach(clients, async (client) => {
		for (const row of await perfexGet(access, `contacts/${client.id}`)) {
			const email = normalizeEmailAddress(text(row.email));
			if (!email || client.people.some((person) => person.email === email)) continue;
			client.people.push({ email, name: `${text(row.firstname)} ${text(row.lastname)}`.trim().slice(0, 200), phone: text(row.phonenumber).slice(0, 60), title: text(row.title).slice(0, 120) });
		}
	});
	return clients;
}

const taxKey = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");
const nameKey = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

type Company = typeof crmCompanies.$inferSelect;
/** By tax number first; by name only when the two do not carry different tax numbers. */
function sameCompany(companies: Company[], client: ClientRow) {
	const tax = taxKey(client.taxId);
	return (tax ? companies.find((item) => taxKey(item.taxId) === tax) : undefined)
		?? companies.find((item) => nameKey(item.name) === nameKey(client.name) && (!tax || !taxKey(item.taxId)));
}

export async function previewPerfexImport(env: CloudflareEnv, userId: string) {
	const clients = await readClients(await perfexAccess(env, userId));
	const db = getDb(env);
	const companies = await db.select().from(crmCompanies).where(eq(crmCompanies.userId, userId));
	const known = new Set((await db.select({ email: contacts.email }).from(contacts).where(eq(contacts.userId, userId))).map((row) => row.email));
	return clients.map((client) => ({
		id: client.id, name: client.name, taxId: client.taxId, exists: !!sameCompany(companies, client),
		people: client.people.map((person) => ({ email: person.email, name: person.name, exists: known.has(person.email) })),
	}));
}

/** Adds what is missing. What is already filled in here is never overwritten. */
export async function importPerfexClients(env: CloudflareEnv, userId: string, ids: string[]) {
	const access = await perfexAccess(env, userId);
	const clients = await readClients(access, new Set(ids));
	const db = getDb(env);
	const companies = await db.select().from(crmCompanies).where(eq(crmCompanies.userId, userId));
	const result = { companies: 0, contacts: 0, updated: 0 };
	for (const client of clients) {
		const found = sameCompany(companies, client);
		const values = { taxId: client.taxId, phone: client.phone, address: client.address, country: client.country, domain: client.domain };
		if (found) {
			const missing = Object.fromEntries(Object.entries(values).filter(([key, value]) => value && !found[key as keyof typeof values]));
			if (Object.keys(missing).length) await db.update(crmCompanies).set({ ...missing, updatedAt: new Date() }).where(and(eq(crmCompanies.id, found.id), eq(crmCompanies.userId, userId)));
		} else {
			const row = { id: newId("com"), userId, name: client.name, legalName: client.name, sector: "", notes: "", createdAt: new Date(), updatedAt: new Date(), ...values };
			await db.insert(crmCompanies).values(row);
			companies.push(row);
			result.companies++;
		}
		for (const person of client.people) {
			const [existing] = await db.select({ id: contacts.id, displayName: contacts.displayName }).from(contacts).where(and(eq(contacts.userId, userId), eq(contacts.email, person.email))).limit(1);
			const id = existing?.id ?? getContactId(userId, person.email);
			if (!existing) {
				await db.insert(contacts).values({ id, userId, email: person.email, displayName: person.name || null, source: "import" }).onConflictDoNothing();
				result.contacts++;
			} else if (!existing.displayName && person.name) {
				await db.update(contacts).set({ displayName: person.name }).where(eq(contacts.id, id));
				result.updated++;
			}
			const [detail] = await db.select({ details: contactDetails.details }).from(contactDetails).where(eq(contactDetails.contactId, id)).limit(1);
			const current = parseStoredDetails(detail?.details);
			const phone = person.phone || client.phone;
			const merged = mergeContactDetails(current, normalizeContactDetails({
				organization: current.organization ? undefined : client.name,
				title: current.title ? undefined : person.title,
				phones: !current.phones?.length && phone ? [{ type: "work", value: phone }] : [],
			}));
			const json = JSON.stringify(merged);
			await db.insert(contactDetails).values({ contactId: id, details: json, updatedAt: new Date() })
				.onConflictDoUpdate({ target: contactDetails.contactId, set: { details: json, updatedAt: new Date() } });
		}
	}
	await db.update(perfexConnections).set({ importedAt: new Date() }).where(eq(perfexConnections.userId, userId));
	return result;
}
