import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "tests", ".tmp-meetings-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
await build({
	entryPoints: { service: join(root, "src/lib/meetings/service.ts"), transcript: join(root, "src/lib/meetings/transcript-utils.ts"), database: join(root, "server/runtime/sqlite-database.ts"), migrate: join(root, "server/runtime/migrate.ts") },
	outdir: outDir, outExtension: { ".js": ".mjs" }, bundle: true, platform: "node", format: "esm", target: "node22",
	tsconfig: join(root, "tsconfig.json"), plugins: [{ name: "summary-stub", setup(b) {
		b.onResolve({ filter: /^\.\/summary$/ }, () => ({ path: "summary", namespace: "stub" }));
		b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "export const canSummarize=async()=>!!globalThis.meetingAi; export const summarizeTranscript=async(...a)=>globalThis.meetingAi(...a);" }));
	} }],
	external: ["better-sqlite3", "drizzle-orm", "drizzle-orm/*", "cloudflare:*", "nanoid"], logLevel: "silent",
});
const load = (name) => import(pathToFileURL(join(outDir, `${name}.mjs`)).href);
const service = await load("service");
const { parseTranscript, formatOffset, groupTranscript } = await load("transcript");
const { SqliteDatabase } = await load("database");
const { applyMigrations } = await load("migrate");

test("transcripts are read from CSV and JSON", () => {
	const csv = '"3000","p2","u2","c2","Bob","Hola, ""Alice"""\n"1000","p1","u1","c1","Alice","Buenas"\n';
	assert.deepEqual(parseTranscript(csv), [{ ms: 1000, speaker: "Alice", text: "Buenas" }, { ms: 3000, speaker: "Bob", text: 'Hola, "Alice"' }]);
	assert.deepEqual(parseTranscript('[{"startTime":5,"sentence":"Hi","peerData":{"displayName":"Ana"}}]'), [{ ms: 5, speaker: "Ana", text: "Hi" }]);
	assert.equal(formatOffset(3_725_000), "01:02:05");
	const clock = parseTranscript('"1796931372.758","p","u","c","Ana","uno"\n"1796931377.258","p","u","c","Ana","dos"');
	assert.deepEqual(clock.map((line) => line.ms), [0, 4500]);
	assert.equal(clock[0].at, 1796931372758);
	assert.deepEqual(groupTranscript([...clock, { ms: 120_000, speaker: "Ana", text: "tres" }]).map((line) => line.text), ["uno dos", "tres"]);
});

test("a room is created, joined, synced and searched; others cannot read it", async (t) => {
	const database = new SqliteDatabase(join(outDir, "db.sqlite"));
	t.after(() => database.db.close());
	await applyMigrations(database, join(root, "drizzle/migrations"));
	for (const id of ["owner", "other"]) database.db.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, 'n', 'x', 1)").run(id, `${id}@example.com`);
	const env = { DB: database, REALTIMEKIT_ACCOUNT_ID: "acc", REALTIMEKIT_APP_ID: "app", REALTIMEKIT_API_TOKEN: "token" };
	const calls = [];
	const original = globalThis.fetch;
	t.after(() => { globalThis.fetch = original; });
	globalThis.fetch = async (url, init = {}) => {
		const path = String(url).replace("https://api.cloudflare.com/client/v4/accounts/acc/realtime/kit/app", "");
		calls.push({ path, method: init.method ?? "GET", body: init.body ? JSON.parse(init.body) : null });
		if (String(url) === "https://files.test/t.csv") return new Response('"0","p","u","c","Ana","Presupuesto aprobado"');
		if (String(url) === "https://files.test/c.csv") return new Response('id,displayName,payload,createdAt\n1,Ana,"{""message"":""https://example.com/doc""}",2026-12-10T10:05:00Z');
		if (String(url) === "https://files.test/s.txt") return new Response("Se aprueba el presupuesto.");
		if (path.startsWith("/presets?")) return Response.json({ success: true, data: [{ id: "g", name: "group_call_participant" }, { id: "h", name: "group_call_host" }] });
		if (path.startsWith("/presets/")) return Response.json({ success: true, data: { permissions: { waiting_room_type: "SKIP", accept_waiting_requests: true } } });
		const data = path === "/meetings" ? { id: "rtk1" }
			: path === "/meetings/rtk1/participants" ? { token: "join-token" }
			: path.startsWith("/sessions?") ? { sessions: [{ id: "s1", associated_id: "rtk1", started_at: "2026-12-10T10:00:00Z", ended_at: "2026-12-10T10:30:00Z", status: "ENDED" }] }
			: path.includes("/participants") ? { participants: [{ display_name: "Ana" }] }
			: path.endsWith("/chat") ? { chat_download_url: "https://files.test/c.csv" }
			: path.endsWith("/transcript") ? { transcript_download_url: "https://files.test/t.csv" }
			: { summaryDownloadUrl: "https://files.test/s.txt" };
		return Response.json({ success: true, data });
	};
	const created = await service.createMeeting(env, "owner", { title: " Semanal ", language: "es" });
	assert.equal(created.title, "Semanal");
	assert.match(created.path, /^\/meet\/[a-z2-9]{20}$/);
	assert.equal(calls[0].body.transcribe_on_end, true);
	const row = await service.findMeetingByCode(env, created.path.slice("/meet/".length));
	for (const [userId, preset] of [["owner", "group_call_host"], [null, "group_call_participant"]]) {
		await service.joinMeeting(env, row, { name: "x", userId });
		assert.equal(calls.at(-1).body.preset_name, preset);
	}
	// Guests must be let in; the host's preset already allows it and is left alone.
	const patches = calls.filter((c) => c.method === "PATCH");
	assert.deepEqual(patches.map((c) => c.path), ["/presets/g"]);
	assert.equal(patches[0].body.permissions.waiting_room_type, "SKIP_ON_ACCEPT");
	const meeting = await service.getMeeting(env, "owner", created.id, { refresh: true });
	assert.deepEqual(meeting.sessions[0].participants, ["Ana"]);
	assert.equal(meeting.sessions[0].transcript[0].text, "Presupuesto aprobado");
	const [listed] = await service.listMeetings(env, "owner");
	assert.deepEqual([listed.status, listed.participants], ["ended", 1]);
	assert.equal(await service.setTaskDone(env, "other", created.id, "s1", "Llamar", true), false);
	assert.equal(await service.setTaskDone(env, "owner", created.id, "s1", "Llamar", true), true);
	assert.deepEqual((await service.getMeeting(env, "owner", created.id)).sessions[0].tasksDone, ["Llamar"]);
	assert.deepEqual(meeting.sessions[0].chat, [{ at: "2026-12-10T10:05:00.000Z", speaker: "Ana", text: "https://example.com/doc" }]);
	assert.equal(meeting.sessions[0].summary, "Se aprueba el presupuesto.");
	// With an AI configured the summary is written here, in the room's language.
	const asked = [];
	globalThis.meetingAi = async (_env, lines, language) => { asked.push({ lines, language }); return "Presupuesto aceptado."; };
	t.after(() => { delete globalThis.meetingAi; });
	database.db.prepare("UPDATE meeting_sessions SET summary = NULL").run();
	const again = await service.getMeeting(env, "owner", created.id, { refresh: true });
	assert.equal(again.sessions[0].summary, "Presupuesto aceptado.");
	assert.equal(asked[0].language, "es");
	await service.saveSummarySettings(env, "owner", { model: " otro ", prompt: "Solo tareas" });
	globalThis.meetingAi = async (_env, _lines, _language, settings) => `${settings.model}: ${settings.prompt}`;
	assert.equal(await service.rewriteSummary(env, "owner", created.id, "s1"), "otro: Solo tareas");
	assert.equal(await service.rewriteSummary(env, "other", created.id, "s1"), null);
	database.db.prepare("UPDATE meeting_sessions SET summary = 'Se aprueba el presupuesto.'").run();
	assert.equal((await service.listMeetings(env, "owner", { query: "aprobado" })).length, 1);
	assert.equal((await service.listMeetings(env, "owner", { query: "100%" })).length, 0);
	assert.equal(await service.getMeeting(env, "other", created.id), null);
	assert.equal(await service.deleteMeeting(env, "other", created.id), false);
	assert.equal((await service.listMeetings(env, "other")).length, 0);
});
