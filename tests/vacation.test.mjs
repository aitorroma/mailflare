// Vacation mode sets the reply on the user's own mailboxes, blocks the days on the calendar, and undoes only that.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "tests", ".tmp-vacation-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({
	entryPoints: { service: join(root, "src/lib/vacation/service.ts"), database: join(root, "server/runtime/sqlite-database.ts"), migrate: join(root, "server/runtime/migrate.ts") },
	outdir: outDir, outExtension: { ".js": ".mjs" }, bundle: true, platform: "node", format: "esm", target: "node22",
	tsconfig: join(root, "tsconfig.json"), external: ["better-sqlite3", "drizzle-orm", "drizzle-orm/*", "cloudflare:*", "nanoid"], logLevel: "silent",
});
const load = (name) => import(pathToFileURL(join(outDir, `${name}.mjs`)).href);
const service = await load("service");
const { SqliteDatabase } = await load("database");
const { applyMigrations } = await load("migrate");

test("turning vacation mode on and off", async () => {
	const DB = new SqliteDatabase(join(outDir, "db.sqlite"));
	await applyMigrations(DB, join(root, "drizzle/migrations"));
	const env = { DB };
	const run = (sql) => DB.prepare(sql).run();
	// Drizzle fills the timestamps in the app; here every required column is given a value.
	const insert = async (table, row) => {
		const columns = (await DB.prepare(`select name, type from pragma_table_info('${table}') where "notnull" = 1 and dflt_value is null`).all()).results;
		const full = { ...Object.fromEntries(columns.map((c) => [c.name, /int/i.test(c.type) ? 0 : "x"])), ...row };
		await DB.prepare(`insert into ${table} (${Object.keys(full).join(",")}) values (${Object.keys(full).map(() => "?").join(",")})`).bind(...Object.values(full)).run();
	};
	for (const id of ["me", "you"]) await insert("users", { id, email: `${id}@example.com` });
	await insert("domains", { id: "d", user_id: "me", hostname: "example.com" });
	for (const [id, owner] of [["mine", "me"], ["theirs", "you"]]) await insert("mailboxes", { id, user_id: owner, domain_id: "d", local_part: owner, type: "personal" });
	const now = new Date("2026-07-01T10:00:00Z");
	const input = { from: "2026-08-01", to: "2026-08-15", subject: "Fuera", message: "Vuelvo pronto", timeZone: "Europe/Madrid" };
	await assert.rejects(service.startVacation(env, "me", { ...input, to: "2026-07-31" }, now));
	await service.startVacation(env, "me", input, now);
	const state = await service.getVacation(env, "me", now);
	assert.deepEqual([state.active, state.from, state.to, state.addresses], [true, "2026-08-01", "2026-08-15", ["me@example.com"]]);
	const event = await DB.prepare("select starts_at s, ends_at e, all_day a from calendar_events where user_id = 'me'").first();
	assert.deepEqual([new Date(event.s * 1000).toISOString(), new Date(event.e * 1000).toISOString(), event.a], ["2026-07-31T22:00:00.000Z", "2026-08-15T22:00:00.000Z", 1]);
	const enabled = async () => (await DB.prepare("select id from mailboxes where auto_reply_enabled = 1").all()).results.map((row) => row.id);
	assert.deepEqual(await enabled(), ["mine"]);
	await service.endVacation(env, "me");
	assert.deepEqual(await enabled(), []);
	assert.equal((await service.getVacation(env, "me", now)).active, false);
});
