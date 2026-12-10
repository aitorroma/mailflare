import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "tests", ".tmp-domain-delegation-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({
	entryPoints: { service: join(root, "src/lib/domains/service.ts"), database: join(root, "server/runtime/sqlite-database.ts"), migrate: join(root, "server/runtime/migrate.ts") },
	outdir: outDir, outExtension: { ".js": ".mjs" }, bundle: true, platform: "node", format: "esm", target: "node22",
	tsconfig: join(root, "tsconfig.json"), external: ["better-sqlite3", "drizzle-orm", "drizzle-orm/*", "cloudflare:*"], logLevel: "silent",
});
const load = (name) => import(pathToFileURL(join(outDir, `${name}.mjs`)).href);
const { getDomainForUser } = await load("service");
const { SqliteDatabase } = await load("database");
const { applyMigrations } = await load("migrate");

test("a domain is visible to its owner and to an admin its owner created and granted domain management", async (t) => {
	const database = new SqliteDatabase(join(outDir, "db.sqlite"));
	t.after(() => database.db.close());
	await applyMigrations(database, join(root, "drizzle/migrations"));
	const add = (id, role, canManage, createdBy, disabled = 0) => database.db.prepare(
		"INSERT INTO users (id, email, name, password_hash, role, can_manage_domains, created_by_user_id, disabled, created_at) VALUES (?, ?, 'n', 'x', ?, ?, ?, ?, 1)",
	).run(id, `${id}@example.com`, role, canManage, createdBy, disabled);
	add("owner", "admin", 0, null);
	add("delegate", "admin", 1, "owner");
	add("ungranted", "admin", 0, "owner");
	add("member", "user", 1, "owner");
	add("blocked", "admin", 1, "owner", 1);
	add("other", "admin", 1, null);
	database.db.prepare("INSERT INTO domains (id, user_id, hostname, zone_id, created_at) VALUES ('d1', 'owner', 'example.com', 'zone', 1)").run();
	const env = { DB: database };
	for (const user of ["owner", "delegate"]) assert.equal((await getDomainForUser(env, user, "d1"))?.id, "d1", user);
	for (const user of ["ungranted", "member", "blocked", "other", "nobody"]) assert.equal(await getDomainForUser(env, user, "d1"), null, user);
	assert.equal(await getDomainForUser(env, "owner", "missing"), null);
});
