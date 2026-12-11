// PerfexCRM: the token stays encrypted and is never followed elsewhere; importing only adds what is missing.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "tests", ".tmp-perfex-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({
	entryPoints: { client: join(root, "src/lib/perfex/client.ts"), service: join(root, "src/lib/perfex/service.ts"), tools: join(root, "src/lib/perfex/tools.ts"), database: join(root, "server/runtime/sqlite-database.ts"), migrate: join(root, "server/runtime/migrate.ts") },
	outdir: outDir, outExtension: { ".js": ".mjs" }, bundle: true, platform: "node", format: "esm", target: "node22", splitting: false,
	tsconfig: join(root, "tsconfig.json"), external: ["better-sqlite3", "drizzle-orm", "drizzle-orm/*", "cloudflare:*", "nanoid"], logLevel: "silent",
});
const load = (name) => import(pathToFileURL(join(outDir, `${name}.mjs`)).href);
const { SqliteDatabase } = await load("database");
const { applyMigrations } = await load("migrate");
const client = await load("client");
const service = await load("service");
const tools = await load("tools");

test("the address is cleaned and must be public https", () => {
	assert.equal(client.normalizePerfexUrl("crm.example.com/admin/"), "https://crm.example.com");
	assert.equal(client.normalizePerfexUrl("https://example.com/crm/index.php"), "https://example.com/crm");
	for (const bad of ["http://crm.example.com", "https://127.0.0.1", "https://localhost"]) assert.equal(client.normalizePerfexUrl(bad), null, bad);
});

test("connect, preview, import and read", async (t) => {
	client.perfexTiming.gap = 0;
	const DB = new SqliteDatabase(join(outDir, "db.sqlite"));
	t.after(() => DB.db.close());
	await applyMigrations(DB, join(root, "drizzle/migrations"));
	DB.db.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES ('u', 'u@example.com', 'n', 'x', 1)").run();
	DB.db.prepare("INSERT INTO crm_companies (id, user_id, name, tax_id, phone, created_at, updated_at) VALUES ('c1', 'u', 'Acme', 'B-123', '999', 1, 1)").run();
	DB.db.prepare("INSERT INTO contacts (id, user_id, email, display_name, source, created_at) VALUES ('p1', 'u', 'ana@acme.example', 'Ana propia', 'manual', 1)").run();
	const env = { DB, MCP_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef" };
	const data = {
		customers: [{ userid: "1", company: "Acme SL", vat: "B123", phonenumber: "111", active: "1" }, { userid: "2", company: "Nueva", vat: "", active: "1", country: "209" }, { userid: "3", company: "Baja", active: "0" }],
		"contacts/1": [{ email: "ANA@acme.example", firstname: "Ana", lastname: "Perfex" }],
		"contacts/2": [{ email: "luis@nueva.example", firstname: "Luis", lastname: "Gil", phonenumber: "222" }],
		estimates: [{ id: "9", clientid: "2", prefix: "PRE", number: "1", date: "2026-11-01", status: "5", total: "477.00", clientnote: "Proyecto<br />web" }],
		invoices: [{ id: "1", clientid: "2", status: "2", total: "10" }, { id: "2", clientid: "2", status: "4", total: "25.5" }],
	};
	const seen = [];
	let reply = null;
	const original = globalThis.fetch;
	t.after(() => { globalThis.fetch = original; });
	globalThis.fetch = async (url, init = {}) => {
		const address = String(url);
		if (address.includes("dns-query")) return Response.json({ Status: 0, Answer: address.includes("type=AAAA") ? [] : [{ type: 1, data: "93.184.216.34" }] });
		seen.push({ address, redirect: init.redirect });
		if (reply) return reply();
		assert.equal(init.headers.authtoken, "secret-token");
		const path = address.replace("https://crm.example.com/api/", "");
		return data[path] ? Response.json(data[path]) : Response.json({ status: false, message: "No data were found" }, { status: 404 });
	};

	reply = () => new Response(null, { status: 302, headers: { Location: "https://elsewhere.example" } });
	await assert.rejects(service.connectPerfex(env, "u", "crm.example.com", "secret-token"), /redirige/);
	reply = () => Response.json({ message: "Wrong number of segments" }, { status: 404 });
	await assert.rejects(service.connectPerfex(env, "u", "crm.example.com", "bad"), /token/);
	assert.equal((await service.perfexStatus(env, "u")).url, null);
	reply = null;

	await service.connectPerfex(env, "u", "https://crm.example.com/admin", "secret-token");
	assert.ok(!DB.db.prepare("SELECT token FROM perfex_connections").get().token.includes("secret-token"));
	assert.ok(seen.every((call) => call.redirect === "manual"));

	const preview = await service.previewPerfexImport(env, "u");
	assert.deepEqual(preview.map((item) => [item.name, item.exists, item.people[0].exists]), [["Acme SL", true, true], ["Nueva", false, false]]);
	assert.deepEqual(await service.importPerfexClients(env, "u", ["1", "2"]), { companies: 1, contacts: 1, updated: 0 });
	assert.deepEqual(await service.importPerfexClients(env, "u", ["1", "2"]), { companies: 0, contacts: 0, updated: 0 });
	assert.deepEqual(DB.db.prepare("SELECT name, phone, country FROM crm_companies ORDER BY name").all(), [{ name: "Acme", phone: "999", country: "" }, { name: "Nueva", phone: "", country: "España" }]);
	assert.equal(DB.db.prepare("SELECT display_name FROM contacts WHERE id = 'p1'").get().display_name, "Ana propia");
	assert.match(DB.db.prepare("SELECT details FROM contact_details d JOIN contacts c ON c.id = d.contact_id WHERE c.email = 'luis@nueva.example'").get().details, /"organization":"Nueva"/);

	const estimates = await tools.runPerfexTool(env, "u", "perfex_estimates", { status: "expired" });
	assert.deepEqual([estimates.total, estimates.estimates[0].client, estimates.estimates[0].note], [1, "Nueva", "Proyecto web"]);
	const invoices = await tools.runPerfexTool(env, "u", "perfex_invoices", { unpaidOnly: true });
	assert.deepEqual([invoices.unpaidCount, invoices.unpaidTotal, invoices.invoices.length], [1, 25.5, 1]);
	await assert.rejects(tools.runPerfexTool(env, "other", "perfex_invoices", {}), /no está conectado/);
});
