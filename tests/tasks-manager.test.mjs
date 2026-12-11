// States, priorities, projects, subtasks, history and the views of the task manager.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "tests", ".tmp-taskm-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({
	entryPoints: { service: join(root, "src/lib/tasks/service.ts"), model: join(root, "src/lib/tasks/model.ts"), database: join(root, "server/runtime/sqlite-database.ts"), migrate: join(root, "server/runtime/migrate.ts") },
	outdir: outDir, outExtension: { ".js": ".mjs" }, bundle: true, platform: "node", format: "esm", target: "node22",
	tsconfig: join(root, "tsconfig.json"), external: ["better-sqlite3", "drizzle-orm", "drizzle-orm/*", "cloudflare:*", "nanoid"], logLevel: "silent",
});
const load = (name) => import(pathToFileURL(join(outDir, `${name}.mjs`)).href);
const tasks = await load("service");
const model = await load("model");
const { SqliteDatabase } = await load("database");
const { applyMigrations } = await load("migrate");

const DB = new SqliteDatabase(join(outDir, "db.sqlite"));
await applyMigrations(DB, join(root, "drizzle", "migrations"));
const env = { DB };
for (const id of ["me", "you"]) {
	await DB.prepare("insert into users (id, email, name, password_hash, created_at) values (?, ?, ?, 'x', 0)").bind(id, `${id}@example.com`, id).run();
}
const byId = async (id) => (await tasks.listTasks(env, "me")).find((task) => task.id === id);

test("old priority words, states and the done flag stay in step", async () => {
	const id = await tasks.createTask(env, "me", { title: "Enviar", priority: "high", tags: [" #web ", "web", ""], dueTime: "10:00" });
	let task = await byId(id);
	assert.deepEqual([task.priority, task.status, task.done, task.tags, task.dueTime], ["p2", "todo", false, ["web"], null]);
	await tasks.updateTask(env, "me", id, { status: "cancelled", dueDate: "2030-01-02", dueTime: "10:00" });
	task = await byId(id);
	assert.deepEqual([task.status, task.done, task.dueTime], ["cancelled", true, "10:00"]);
	// Ticking what is already closed keeps it cancelled.
	await tasks.updateTask(env, "me", id, { done: true });
	assert.equal((await byId(id)).status, "cancelled");
	await tasks.updateTask(env, "me", id, { done: false, dueDate: null });
	task = await byId(id);
	assert.deepEqual([task.status, task.done, task.dueTime], ["todo", false, null]);
	const history = await tasks.taskHistory(env, "me", id);
	assert.ok(history.some((event) => event.field === "created") && history.some((event) => event.field === "status" && event.newValue === "cancelled"));
	assert.deepEqual(await tasks.taskHistory(env, "you", id), []);
});

test("projects, sections and subtasks belong to their owner", async () => {
	const project = await tasks.saveProject(env, "me", { name: "Web", color: "#2563eb", sections: [{ name: "Diseño" }] });
	const [{ sections }] = await tasks.listProjects(env, "me");
	const other = await tasks.createTask(env, "you", { title: "Ajena", projectId: project });
	assert.equal((await tasks.listTasks(env, "you")).find((task) => task.id === other).projectId, null);
	const parent = await tasks.createTask(env, "me", { title: "Portada", projectId: project, sectionId: sections[0].id });
	const child = await tasks.createTask(env, "me", { title: "Logo", parentId: parent });
	const grandchild = await tasks.createTask(env, "me", { title: "Color", parentId: child });
	assert.deepEqual([(await byId(child)).projectId, (await byId(child)).sectionId], [project, sections[0].id]);
	await tasks.saveProject(env, "me", { id: project, name: "Web", color: "#2563eb", sections: [] });
	assert.equal((await byId(parent)).sectionId, null);
	await tasks.deleteProject(env, "me", project);
	assert.equal((await byId(parent)).projectId, null);
	await tasks.deleteTask(env, "me", parent);
	assert.deepEqual([await byId(parent), await byId(child), await byId(grandchild)], [undefined, undefined, undefined]);
});

test("each view holds what it says", () => {
	const task = { status: "todo", done: false, dueDate: null, startDate: null, projectId: null, parentId: null };
	const day = "2030-05-10";
	assert.ok(model.inView(task, "inbox", day) && !model.inView(task, "today", day));
	assert.ok(model.inView({ ...task, dueDate: "2030-05-01" }, "today", day) && model.inView({ ...task, dueDate: "2030-05-01" }, "overdue", day));
	assert.ok(model.inView({ ...task, startDate: day }, "today", day));
	assert.ok(model.inView({ ...task, dueDate: "2030-05-11", parentId: "x" }, "upcoming", day) && !model.inView({ ...task, parentId: "x" }, "all", day));
	assert.ok(model.inView({ ...task, done: true }, "done", day) && !model.inView({ ...task, done: true }, "all", day));
});
