// Tasks belong to their owner and only link what is theirs.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "tests", ".tmp-tasks-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({
	entryPoints: { service: join(root, "src/lib/tasks/service.ts"), database: join(root, "server/runtime/sqlite-database.ts"), migrate: join(root, "server/runtime/migrate.ts") },
	outdir: outDir, outExtension: { ".js": ".mjs" }, bundle: true, platform: "node", format: "esm", target: "node22",
	tsconfig: join(root, "tsconfig.json"), external: ["better-sqlite3", "drizzle-orm", "drizzle-orm/*", "cloudflare:*", "nanoid"], logLevel: "silent",
});
const load = (name) => import(pathToFileURL(join(outDir, `${name}.mjs`)).href);
const tasks = await load("service");
const { SqliteDatabase } = await load("database");
const { applyMigrations } = await load("migrate");

test("a task is kept to its owner and not repeated", async () => {
	const DB = new SqliteDatabase(join(outDir, "db.sqlite"));
	await applyMigrations(DB, join(root, "drizzle/migrations"));
	const env = { DB };
	const insert = async (table, row) => {
		const columns = (await DB.prepare(`select name, type from pragma_table_info('${table}') where "notnull" = 1 and dflt_value is null`).all()).results;
		const full = { ...Object.fromEntries(columns.map((c) => [c.name, /int/i.test(c.type) ? 0 : "x"])), ...row };
		await DB.prepare(`insert into ${table} (${Object.keys(full).join(",")}) values (${Object.keys(full).map(() => "?").join(",")})`).bind(...Object.values(full)).run();
	};
	for (const id of ["me", "you"]) await insert("users", { id, email: `${id}@example.com` });
	await insert("contacts", { id: "c1", user_id: "you", email: "ana@example.com" });
	await insert("meetings", { id: "m1", user_id: "me", title: "Semanal", code: "abc", provider_meeting_id: "p" });
	const first = await tasks.createTask(env, "me", { title: "Llamar", meetingId: "m1", contactId: "c1" });
	assert.equal(await tasks.createTask(env, "me", { title: "Llamar", meetingId: "m1" }), first);
	const [task] = await tasks.listTasks(env, "me");
	assert.deepEqual([task.title, task.contactId, task.meetingTitle, task.done], ["Llamar", null, "Semanal", false]);
	await tasks.updateTask(env, "you", first, { done: true });
	assert.equal((await tasks.listTasks(env, "me"))[0].done, false);
	await tasks.deleteTask(env, "me", first);
	assert.deepEqual(await tasks.listTasks(env, "me"), []);
});
