// The sales agent only chases real people, never repeats a dismissed suggestion and stays within one user.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "tests", ".tmp-sales-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({
	entryPoints: { agent: join(root, "src/lib/sales/agent.ts"), rules: join(root, "src/lib/sales/rules.ts"), rooms: join(root, "src/lib/crm/rooms.ts"), sequences: join(root, "src/lib/sales/sequences.ts"), crm: join(root, "src/lib/crm/service.ts"), database: join(root, "server/runtime/sqlite-database.ts"), migrate: join(root, "server/runtime/migrate.ts") },
	outdir: outDir, outExtension: { ".js": ".mjs" }, bundle: true, platform: "node", format: "esm", target: "node22", splitting: false,
	tsconfig: join(root, "tsconfig.json"), external: ["better-sqlite3", "drizzle-orm", "drizzle-orm/*", "cloudflare:*", "nanoid", "ai", "@ai-sdk/*", "workers-ai-provider", "postal-mime"], logLevel: "silent",
});
const load = (name) => import(pathToFileURL(join(outDir, `${name}.mjs`)).href);
const agent = await load("agent");
const rules = await load("rules");
const rooms = await load("rooms");
const seq = await load("sequences");
const crm = await load("crm");
const { SqliteDatabase } = await load("database");
const { applyMigrations } = await load("migrate");

test("machines, own domains and left-out domains are not prospects", () => {
	const own = new Set(["mine.example"]);
	assert.equal(rules.isProspect("eva@client.example", own, []), true);
	for (const email of ["no-reply@client.example", "notifications+x@client.example", "me@mine.example", "a@old.example", "a@mail.old.example"]) {
		assert.equal(rules.isProspect(email, own, rules.parseDomains("Old.example, nonsense")), false, email);
	}
});

test("suggestions follow the mail", async () => {
	const DB = new SqliteDatabase(join(outDir, "db.sqlite"));
	await applyMigrations(DB, join(root, "drizzle/migrations"));
	const env = { DB };
	const insert = async (table, row) => {
		const columns = (await DB.prepare(`select name, type from pragma_table_info('${table}') where "notnull" = 1 and dflt_value is null`).all()).results;
		const full = { ...Object.fromEntries(columns.map((c) => [c.name, /int/i.test(c.type) ? 0 : "x"])), ...row };
		await DB.prepare(`insert into ${table} (${Object.keys(full).join(",")}) values (${Object.keys(full).map(() => "?").join(",")})`).bind(...Object.values(full)).run();
	};
	const now = new Date("2026-03-20T10:00:00Z");
	const ago = (days) => Math.floor(now.getTime() / 1000) - days * 86400;
	await insert("users", { id: "me", email: "me@mine.example" });
	await insert("domains", { id: "d", user_id: "me", hostname: "mine.example" });
	await insert("mailboxes", { id: "mb", user_id: "me", domain_id: "d", local_part: "me" });
	await insert("contacts", { id: "c1", user_id: "me", email: "eva@client.example", source: "outbound", last_seen_at: ago(6) });
	await insert("contacts", { id: "c2", user_id: "me", email: "leo@other.example", source: "outbound", last_seen_at: ago(3) });
	const mail = (id, thread, direction, from, to, days) => insert("messages", { id, user_id: "me", mailbox_id: "mb", thread_id: thread, direction, status: direction === "inbound" ? "received" : "sent", from_addr: from, to_addr: to, subject: id, created_at: ago(days) });
	await mail("m1", "t1", "outbound", "me@mine.example", "Eva <eva@client.example>", 6);
	await mail("m2", "t2", "inbound", "leo@other.example", "me@mine.example", 3);
	await mail("m3", "t3", "inbound", "news@spam.example", "me@mine.example", 3);
	await mail("m4", "t4", "outbound", "me@mine.example", "leo@other.example", 1);

	const kinds = async () => (await agent.today(env, "me", "2026-03-20")).suggestions.map((item) => `${item.kind}:${item.ref}`).sort();
	await agent.refreshSuggestions(env, "me", now);
	assert.deepEqual(await kinds(), ["company:client.example", "company:other.example", "followup:m1", "reply:m2"]);

	const company = (await agent.today(env, "me", "2026-03-20")).suggestions.find((item) => item.ref === "other.example");
	await agent.resolveSuggestion(env, "someone-else", company.id, "dismissed");
	assert.equal((await kinds()).includes("company:other.example"), true);
	await agent.resolveSuggestion(env, "me", company.id, "dismissed");
	assert.equal(await agent.acceptCompany(env, "me", (await agent.today(env, "me", "2026-03-20")).suggestions.find((item) => item.kind === "company").id), true);
	// Answering closes the pending reply; the dismissed company does not come back.
	await mail("m5", "t2", "outbound", "me@mine.example", "leo@other.example", 0);
	await agent.refreshSuggestions(env, "me", now);
	assert.deepEqual(await kinds(), ["followup:m1"]);
	assert.equal(await agent.saveSettings(env, "me", { mailboxId: "not-mine", enabled: true, drafts: true, waitDays: 4, ignoredDomains: "" }), false);
	assert.equal(await agent.saveSettings(env, "me", { mailboxId: "mb", enabled: true, drafts: false, waitDays: 4, ignoredDomains: "client.example" }), true);
	await agent.refreshSuggestions(env, "me", now);
	assert.deepEqual(await kinds(), []);

	// A proposal room: only its own files, one call task, the stage rules, and accepting once.
	const board = await crm.getBoard(env, "me");
	const deal = await crm.createOpportunity(env, "me", { title: "Acme" });
	for (const [id, owner] of [["f1", "me"], ["f2", "me"], ["f3", "other"]]) {
		if (owner === "other") await insert("users", { id: "other", email: "other@x.example" });
		await insert("drive_items", { id, owner_id: owner, kind: "file", name: `${id}.pdf`, content_type: "application/pdf", updated_at: ago(1), created_at: ago(1) });
	}
	const stage = (kind) => board.stages.find((item) => item.kind === kind).id;
	assert.equal(await rooms.createRoom(env, "other", deal, { title: "x", files: [] }), null);
	const token = await rooms.createRoom(env, "me", deal, { title: "Oferta", files: ["f1", "f3"], stageOnOpen: board.stages[3].id, stageOnAccept: stage("won"), days: 5 });
	assert.deepEqual((await rooms.publicRoom(env, token)).files.map((file) => file.id), ["f1"]);
	assert.equal(await rooms.roomFile(env, token, "f2"), null);
	for (let i = 0; i < 3; i += 1) await rooms.recordRoomEvent(env, token, { kind: "view", visitor: "visitor-1" });
	await rooms.recordRoomEvent(env, token, { kind: "file", fileId: "f1", visitor: "visitor-1" });
	let [room] = await rooms.listRooms(env, "me", deal);
	assert.deepEqual([room.views, room.score], [1, 28]);
	assert.equal((await crm.getOpportunity(env, "me", deal)).opportunity.stageId, board.stages[3].id);
	assert.equal((await DB.prepare("select count(*) n from crm_tasks where opportunity_id = ?").bind(deal).first()).n, 1);
	assert.equal(await rooms.recordRoomEvent(env, token, { kind: "accept", visitor: "visitor-1", name: "  " }), false);
	assert.equal(await rooms.recordRoomEvent(env, token, { kind: "accept", visitor: "visitor-1", name: "Eva" }), true);
	[room] = await rooms.listRooms(env, "me", deal);
	assert.deepEqual([room.status, room.acceptedBy, room.score], ["accepted", "Eva", 100]);
	assert.equal((await crm.getOpportunity(env, "me", deal)).opportunity.stageId, stage("won"));
	await rooms.closeRoom(env, "me", room.id);
	assert.equal(await rooms.publicRoom(env, token), null);

	// Sequences: nothing goes out until switched on; a reply or an unsubscribe stops it.
	await agent.saveSettings(env, "me", { mailboxId: "mb", enabled: false, drafts: false, waitDays: 4, ignoredDomains: "" });
	assert.equal(seq.fill("Hola {{nombre}}, de {{empresa}}", { name: "", company: "Acme" }), "Hola, de Acme");
	assert.equal(seq.fill("Hola {{nombre}}", { name: "eva ruiz", company: "" }), "Hola Eva");
	const segment = await seq.saveSegment(env, "me", "Clientes", { writtenOnly: true });
	assert.deepEqual((await seq.segmentPeople(env, "me", { domains: "other.example" })).map((person) => person.email), ["leo@other.example"]);
	assert.equal(await seq.saveSequence(env, "me", { name: "x", mailboxId: "not-mine", dailyLimit: 5, steps: [{ waitDays: 0, subject: "a", body: "b" }] }), null);
	const id = await seq.saveSequence(env, "me", { name: "Alta", mailboxId: "mb", dailyLimit: 10, steps: [{ waitDays: 0, subject: "Hola {{nombre}}", body: "Uno" }, { waitDays: 3, subject: "", body: "Dos" }] });
	assert.equal(await seq.enroll(env, "me", id, segment), 2);
	assert.equal(await seq.enroll(env, "me", id, segment), 0);
	const sent = [];
	const send = async (_env, mail) => { sent.push(mail); return { messageId: `s${sent.length}` }; };
	const monday = new Date(Date.now() + 86_400_000 * 30);
	while (monday.getUTCDay() !== 1) monday.setUTCDate(monday.getUTCDate() + 1);
	monday.setUTCHours(9, 0, 0, 0);
	await seq.runSequences(env, monday, send);
	assert.equal(sent.length, 0);
	await seq.setSequenceStatus(env, "me", id, "active", "https://mail.mine.example");
	await seq.runSequences(env, monday, send);
	await seq.runSequences(env, monday, send);
	assert.equal(sent.length, 2);
	assert.match(sent[0].headers["List-Unsubscribe"], /^<https:\/\/mail\.mine\.example\/api\/public\/unsubscribe\//);
	const unsubToken = (await DB.prepare("select token from crm_enrollments where email = 'eva@client.example'").first()).token;
	assert.equal(await seq.unsubscribe(env, unsubToken), true);
	await insert("messages", { id: "r1", user_id: "me", mailbox_id: "mb", direction: "inbound", status: "received", from_addr: "Leo <leo@other.example>", to_addr: "me@mine.example", created_at: Math.floor(Date.now() / 1000) + 60 });
	await seq.runSequences(env, new Date(monday.getTime() + 86_400_000 * 7), send);
	assert.equal(sent.length, 2);
	assert.deepEqual((await seq.listAll(env, "me")).sequences[0].counts, { replied: 1, unsubscribed: 1 });
	assert.equal((await seq.segmentPeople(env, "me", {})).some((person) => person.email === "eva@client.example"), false);
});

