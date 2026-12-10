import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "tests", ".tmp-spam-jev-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
	entryPoints: {
		engine: join(root, "src/lib/spam/engine.ts"),
		jev: join(root, "src/lib/spam/providers/jev.ts"),
		classify: join(root, "src/lib/promotions/classify-utils.ts"),
		database: join(root, "server/runtime/sqlite-database.ts"),
		migrate: join(root, "server/runtime/migrate.ts"),
		db: join(root, "src/db/index.ts"),
	},
	outdir: outDir,
	outExtension: { ".js": ".mjs" },
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node22",
	tsconfig: join(root, "tsconfig.json"),
	external: ["better-sqlite3", "drizzle-orm", "drizzle-orm/*"],
	logLevel: "silent",
});

const load = (name) => import(pathToFileURL(join(outDir, `${name}.mjs`)).href);
const { analyzeSpam } = await load("engine");
const { createJevJudge, maskPersonalData } = await load("jev");
const { decideCategory } = await load("classify");
const { SqliteDatabase } = await load("database");
const { applyMigrations } = await load("migrate");
const { createDb } = await load("db");

const seconds = (date) => Math.floor(date.getTime() / 1000);
const PASS = { spf: "pass", dkim: "pass", dmarc: "pass" };

async function createFixture(t) {
	const database = new SqliteDatabase(join(outDir, `${crypto.randomUUID()}.sqlite`));
	t.after(() => database.db.close());
	await applyMigrations(database, join(root, "drizzle/migrations"));
	const now = seconds(new Date());
	database.db.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES ('u1', 'kevin@example.com', 'Kevin', 'x', ?)").run(now);
	database.db.prepare("INSERT INTO domains (id, user_id, hostname, zone_id, created_at) VALUES ('d1', 'u1', 'example.com', 'zone', ?)").run(now);
	database.db.prepare("INSERT INTO mailboxes (id, user_id, domain_id, local_part, created_at) VALUES ('mb1', 'u1', 'd1', 'kevin', ?)").run(now);
	const addContact = (email, source) => database.db.prepare("INSERT INTO contacts (id, user_id, email, source, created_at) VALUES (?, 'u1', ?, ?, ?)").run(crypto.randomUUID(), email, source, now);
	const addReputation = (type, key, spamCount, hamCount, seen = spamCount + hamCount) => database.db.prepare(
		"INSERT INTO spam_reputation (mailbox_id, type, key, messages_seen, spam_count, ham_count, first_seen_at, last_seen_at) VALUES ('mb1', ?, ?, ?, ?, ?, ?, ?)",
	).run(type, key, seen, spamCount, hamCount, now, now);
	const analyze = (from, overrides = {}, verdicts = PASS, intelligenceProvider, headers, strictness, contentJudge) => analyzeSpam(createDb(database), {
		contentJudge,
		mailboxId: "mb1", userId: "u1", envelopeFrom: from, verdicts, intelligenceProvider, headers, strictness,
		message: {
			subject: "Hello", text: "Plain note.", html: null, messageId: null, fromAddr: from, toAddr: "kevin@example.com",
			ccAddr: null, bccAddr: null, replyTo: null, inReplyTo: null, references: [], date: null, attachments: [],
			...overrides,
		},
	});
	return { addContact, addReputation, analyze };
}

const ids = (result) => result.signals.map((signal) => signal.id);
// Three weak structural signals (5 + 10 + 8) that sit well under the thresholds on their own.
const pitchy = {
	html: '<p>See <a href="https://tracker.example.net/x">https://shop.example.org</a> or http://10.0.0.1/deal</p>',
	replyTo: "someone@elsewhere.example",
};


const message = { subject: "Pago 12345678901", text: "Escribe a ana.perez@empresa.es o entra en https://mal.example/login?u=ana", html: null, fromAddr: '"Banco" <aviso@mal.example>' };
const judging = (opinion) => {
	const calls = [];
	const judge = async (input) => { calls.push(input); return opinion; };
	return { calls, judge };
};
const run = (analyze, judge, from = "new@stranger.example", strictness = "strict") => analyze(from, {}, PASS, undefined, undefined, strictness, judge);

test("an almost certain phishing opinion raises the score but never files the message by itself", async (t) => {
	const { analyze } = await createFixture(t);
	const result = await run(analyze, judging({ phishing: 0.99, unsolicited: 0.2 }).judge);
	assert.equal(result.signals.find((signal) => signal.id === "jev_phishing").score, 45);
	assert.notEqual(result.verdict, "spam");
	assert.equal(result.promotional, false);
});

test("familiar senders are never sent to the judge", async (t) => {
	const { analyze, addContact } = await createFixture(t);
	for (const [email, source] of [["a@known.example", "manual"], ["b@known.example", "outbound"], ["c@known.example", "import"]]) {
		addContact(email, source);
		const { calls, judge } = judging({ phishing: 1, unsolicited: 1 });
		await run(analyze, judge, email);
		assert.equal(calls.length, 0, source);
	}
});

test("unsolicited mail is marked promotional, not spam; a failing judge changes nothing", async (t) => {
	const { analyze } = await createFixture(t);
	const result = await run(analyze, judging({ phishing: 0.1, unsolicited: 0.95 }).judge);
	assert.equal(result.promotional, true);
	assert.ok(!ids(result).includes("jev_phishing"));
	assert.equal(result.signals.find((signal) => signal.id === "jev_opinion").reason, "Jev: phishing 10%, unsolicited 95% (filed as promotions)");
	const failed = await run(analyze, async () => { throw new Error("down"); });
	assert.equal(failed.score, (await run(analyze, undefined)).score);
	assert.equal(decideCategory({ verdict: { kind: null }, unsolicited: true }), "promotions");
	assert.equal(decideCategory({ verdict: { kind: "list" }, unsolicited: true }), null);
	assert.equal(decideCategory({ verdict: { kind: null }, unsolicited: true, correspondent: true }), null);
	assert.equal(decideCategory({ verdict: { kind: null }, unsolicited: true, override: "inbox" }), null);
});

test("the request masks addresses and long numbers and is off without a key or outside the allowed domains", async (t) => {
	assert.equal(createJevJudge({}, "example.com"), undefined);
	assert.equal(createJevJudge({ TYPESAFE_API_KEY: "k", TYPESAFE_DOMAINS: "other.com" }, "example.com"), undefined);
	assert.equal(maskPersonalData("IBAN ES91 2100 0418 4502 0005 1332"), "IBAN [number]");
	const sent = [];
	t.mock.method(globalThis, "fetch", async (url, init) => { sent.push(JSON.parse(init.body)); return Response.json({ answers: { phishing: { noul: 0.8 }, unsolicited: { noul: 0.1 } } }); });
	const judge = createJevJudge({ TYPESAFE_API_KEY: "k", TYPESAFE_DOMAINS: "Example.com" }, "example.com");
	assert.deepEqual(await judge({ message, urlDomains: ["mal.example"], envelopeFrom: "aviso@mal.example" }), { phishing: 0.8, unsolicited: 0.1 });
	const state = JSON.stringify(sent[0].state);
	for (const secret of ["ana.perez", "12345678901", "login?u=ana"]) assert.ok(!state.includes(secret), secret);
	assert.equal(sent[0].state.sender_domain, "mal.example");
});

test("an error answer or an unexpected shape means no opinion", async (t) => {
	const judge = createJevJudge({ TYPESAFE_API_KEY: "k" }, "example.com");
	const responses = [new Response("no", { status: 429 }), Response.json({ answers: { phishing: { noul: 7 } } })];
	t.mock.method(globalThis, "fetch", async () => responses.shift());
	t.mock.method(console, "warn", () => {});
	assert.equal(await judge({ message, urlDomains: [], envelopeFrom: "a@b.example" }), null);
	assert.equal(await judge({ message, urlDomains: [], envelopeFrom: "a@b.example" }), null);
});
