// CRM follow-ups belong to the contact's owner, and imported or typed names are capitalised.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "tests", ".tmp-crm-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({
	entryPoints: { service: join(root, "src/lib/crm/service.ts"), tools: join(root, "src/lib/crm/tools.ts"), tasksService: join(root, "src/lib/tasks/service.ts"), email: join(root, "src/lib/crm/from-email.ts"), names: join(root, "src/lib/contacts/name-format.ts"), database: join(root, "server/runtime/sqlite-database.ts"), migrate: join(root, "server/runtime/migrate.ts") },
	outdir: outDir, outExtension: { ".js": ".mjs" }, bundle: true, platform: "node", format: "esm", target: "node22",
	tsconfig: join(root, "tsconfig.json"), external: ["better-sqlite3", "drizzle-orm", "drizzle-orm/*", "cloudflare:*", "nanoid"], logLevel: "silent",
});
const load = (name) => import(pathToFileURL(join(outDir, `${name}.mjs`)).href);
const crm = await load("service");
const tools = await load("tools");
const tasksService = await load("tasksService");
const fromEmail = await load("email");
const { formatPersonName, contactLabel } = await load("names");
const { SqliteDatabase } = await load("database");
const { applyMigrations } = await load("migrate");

test("names are capitalised without spoiling chosen spellings", () => {
	assert.equal(formatPersonName("ana lópez"), "Ana López");
	assert.equal(formatPersonName("JUAN DE LA CRUZ"), "Juan de la Cruz");
	assert.equal(formatPersonName("'alex'"), "Alex");
	assert.equal(formatPersonName("Ian McKenzie"), "Ian McKenzie");
	assert.equal(formatPersonName("IBM"), "IBM");
	assert.equal(contactLabel({ displayName: null, email: "alex.lopez@example.com" }), "Alex Lopez");
	assert.equal(contactLabel({ displayName: null, email: "info@example.com" }), "info@example.com");
});

test("opportunities move through a pipeline, keep their history and stay with their owner", async () => {
	const DB = new SqliteDatabase(join(outDir, "db.sqlite"));
	await applyMigrations(DB, join(root, "drizzle/migrations"));
	const env = { DB };
	const insert = async (table, row) => {
		const columns = (await DB.prepare(`select name, type from pragma_table_info('${table}') where "notnull" = 1 and dflt_value is null`).all()).results;
		const full = { ...Object.fromEntries(columns.map((c) => [c.name, /int/i.test(c.type) ? 0 : "x"])), ...row };
		await DB.prepare(`insert into ${table} (${Object.keys(full).join(",")}) values (${Object.keys(full).map(() => "?").join(",")})`).bind(...Object.values(full)).run();
	};
	for (const id of ["me", "you"]) await insert("users", { id, email: `${id}@example.com` });
	await insert("contacts", { id: "c1", user_id: "me", email: "ana@example.com" });
	await insert("crm_records", { contact_id: "c1", user_id: "me", stage: "proposal", company: "Acme", notes: "Antiguo", next_step: "Llamar" });
	await insert("messages", { id: "m1", user_id: "me", direction: "outbound", from_addr: "me@example.com", to_addr: "Ana <ana@example.com>", subject: "Presupuesto" });
	await insert("messages", { id: "m2", user_id: "me", direction: "inbound", from_addr: "susana@example.com", to_addr: "me@example.com", subject: "Otra persona" });

	// The earlier CRM comes across once, and its rows stay.
	const first = await crm.getBoard(env, "me");
	await crm.getBoard(env, "me");
	assert.equal(first.stages.length, 7);
	assert.deepEqual(first.opportunities.map((item) => [item.title, item.companyName, item.nextStep]), [["Acme", "Acme", "Llamar"]]);
	assert.equal(first.stages.find((stage) => stage.id === first.opportunities[0].stageId).name, "Propuesta");
	assert.equal((await DB.prepare("select count(*) n from crm_records").first()).n, 1);

	const id = await crm.createOpportunity(env, "me", { title: "Soporte", companyName: "acme", contactId: "c1" });
	const won = first.stages.find((stage) => stage.kind === "won").id;
	assert.equal(await crm.updateOpportunity(env, "me", id, { stageId: won, amount: 120000, monthly: 5000, tags: ["MSP", "MSP", " "] }), true);
	const detail = await crm.getOpportunity(env, "me", id);
	assert.deepEqual([detail.company.name, detail.opportunity.tags, detail.emails.map((mail) => mail.subject)], ["Acme", ["MSP"], ["Presupuesto"]]);
	assert.deepEqual(detail.activities.map((item) => item.kind).sort(), ["amount", "amount", "created", "stage"]);
	assert.equal((await crm.getBoard(env, "me")).companies.length, 1);

	assert.equal(await crm.getOpportunity(env, "you", id), null);
	assert.equal(await crm.updateOpportunity(env, "you", id, { title: "x" }), false);
	assert.equal(await crm.addActivity(env, "you", id, "note", "x"), false);
	const theirs = await crm.getBoard(env, "you");
	assert.deepEqual(theirs.opportunities, []);
	assert.equal(await crm.updateOpportunity(env, "me", id, { stageId: theirs.stages[0].id }), false);

	// The assistant's tools: euros in, no duplicates, stages by name, and only the user's own records.
	const run = (user, name, input) => tools.runCrmTool(env, user, name, input);
	const made = await run("me", "crm_create_opportunity", { title: "ToBeIT", company: "ToBeIT", stage: "propuesta", amountEur: 1200.5, contactEmails: ["Eva <eva@tobeit.example>", "nada"] });
	assert.deepEqual([made.created, made.rejectedEmails], [true, ["nada"]]);
	assert.equal((await run("me", "crm_create_opportunity", { title: "tobeit" })).created, false);
	const [found] = (await run("me", "crm_search", { query: "eva@" })).opportunities;
	assert.deepEqual([found.stage, found.amountEur, found.company], ["Propuesta", 1200.5, "ToBeIT"]);
	await assert.rejects(run("you", "crm_update_opportunity", { opportunityId: made.opportunityId, title: "x" }));
	await assert.rejects(run("me", "crm_update_opportunity", { opportunityId: made.opportunityId, stage: "Inventada" }));
	await run("me", "crm_create_task", { title: "Enviar propuesta", opportunityId: made.opportunityId });
	assert.deepEqual((await run("me", "crm_list_tasks", {})).tasks.map((task) => [task.title, task.opportunity]), [["Enviar propuesta", "ToBeIT"]]);
	// Task manager fields through the same tools: projects, subtasks, statuses, views, history and ownership.
	const project = await tasksService.saveProject(env, "me", { name: "Web", color: "#2563eb" });
	const parent = (await run("me", "crm_create_task", { title: "Lanzar web", priority: "p1", projectId: project, dueDate: "2026-01-10", tags: ["#web"] })).taskId;
	const child = (await run("me", "crm_create_task", { title: "Revisar textos", parentId: parent })).taskId;
	await run("me", "crm_update_task", { taskId: child, status: "waiting", dueDate: "2026-02-01" });
	const listed = (await run("me", "crm_list_tasks", { projectId: project })).tasks;
	assert.deepEqual(listed.map((task) => [task.title, task.priority, task.openSubtasks, task.tags]), [["Lanzar web", "p1", 1, ["web"]], ["Revisar textos", "p3", 0, []]]);
	assert.deepEqual((await run("me", "crm_list_tasks", { view: "overdue", today: "2026-01-15" })).tasks.map((task) => task.title), ["Lanzar web"]);
	assert.deepEqual((await run("me", "crm_list_tasks", { parentId: parent })).tasks.map((task) => [task.title, task.status]), [["Revisar textos", "waiting"]]);
	assert.equal((await run("me", "crm_list_task_projects", {})).projects[0].name, "Web");
	assert.ok((await run("me", "crm_task_history", { taskId: child })).events.some((event) => event.field === "status" && event.newValue === "waiting"));
	await assert.rejects(run("you", "crm_update_task", { taskId: child, status: "done" }));
	await crm.deleteOpportunity(env, "me", made.opportunityId);

	// From an email: an opportunity or a task about its sender, linked back to it.
	await insert("domains", { id: "d1", user_id: "me", hostname: "example.com" });
	await insert("mailboxes", { id: "mb", user_id: "me", domain_id: "d1", local_part: "me" });
	await insert("messages", { id: "m3", user_id: "me", mailbox_id: "mb", direction: "inbound", status: "received", from_addr: "Leo <leo@globex.example>", to_addr: "me@example.com", subject: "RE: Precios" });
	const me = { id: "me", role: "user" };
	const context = await fromEmail.emailContext(env, me, "m3");
	assert.deepEqual([context.email, context.company, context.subject], ["leo@globex.example", "Globex", "Precios"]);
	const fromMail = await fromEmail.applyEmailAction(env, me, "m3", { action: "deal", title: "Globex", company: "Globex", amount: 5000 });
	const saved = await crm.getOpportunity(env, "me", fromMail.opportunityId);
	assert.deepEqual(saved.emails.map((mail) => mail.id), ["m3"]);
	await fromEmail.applyEmailAction(env, me, "m3", { action: "task", title: "Responder", opportunityId: fromMail.opportunityId });
	const linked = await DB.prepare("select message_id, opportunity_id from crm_tasks where title = 'Responder'").first();
	assert.deepEqual([linked.message_id, linked.opportunity_id], ["m3", fromMail.opportunityId]);
	assert.equal(await fromEmail.emailContext(env, { id: "you", role: "user" }, "m3"), null);
	await crm.deleteOpportunity(env, "me", fromMail.opportunityId);

	// Mail in a mailbox the user cannot read gives nothing away and creates nothing.
	assert.equal(await fromEmail.emailContext(env, { id: "you", role: "user" }, "nope"), null);
	assert.equal(await fromEmail.applyEmailAction(env, { id: "you", role: "user" }, "nope", { action: "deal", title: "x" }), null);

	// A stage that still holds opportunities cannot be removed.
	const kept = first.stages.filter((stage) => stage.id !== won);
	assert.equal(await crm.savePipeline(env, "me", first.pipelineId, { name: "Ventas", stages: kept }), "in_use");
	await crm.deleteOpportunity(env, "me", id);
	assert.equal(await crm.savePipeline(env, "me", first.pipelineId, { name: "Ventas", stages: kept }), "ok");
});
