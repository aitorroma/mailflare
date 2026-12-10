import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "mailflare-mailgun-"));
after(() => rmSync(outDir, { recursive: true, force: true }));
const outfile = join(outDir, "mailgun.mjs");
await build({ entryPoints: [join(root, "src/lib/email/mailgun.ts")], outfile, bundle: true, platform: "node", format: "esm", logLevel: "silent", alias: { "@": join(root, "src") } });
const { getMailgunStatus, requireMailgunConfig, sendWithMailgun } = await import(pathToFileURL(outfile));

function capture(t, response = Response.json({ id: "<sent@example.com>", message: "Queued" })) {
	const calls = [];
	t.mock.method(globalThis, "fetch", async (url, init) => { calls.push({ url, init }); return response; });
	return calls;
}

test("the region and an optional domain override pick where Mailgun is called", () => {
	assert.deepEqual(requireMailgunConfig({ MAILGUN_API_KEY: " key " }, "example.com"), { apiKey: "key", baseUrl: "https://api.mailgun.net", domain: "example.com" });
	assert.deepEqual(requireMailgunConfig({ MAILGUN_API_KEY: "key", MAILGUN_REGION: "EU", MAILGUN_DOMAIN: "mg.example.com" }, "example.com"), { apiKey: "key", baseUrl: "https://api.eu.mailgun.net", domain: "mg.example.com" });
	assert.equal(getMailgunStatus({}, "example.com").configured, false);
	assert.throws(() => requireMailgunConfig({}, "example.com"), /MAILGUN_API_KEY/);
});

test("a message is posted as a form with recipients, headers and files", async (t) => {
	const calls = capture(t);
	const bytes = new TextEncoder().encode("file").buffer;
	const result = await sendWithMailgun({ apiKey: "key", baseUrl: "https://api.eu.mailgun.net", domain: "example.com" }, {
		from: "Ana <ana@example.com>", to: ["a@x.test", "b@x.test"], cc: ["c@x.test"], bcc: ["d@x.test"], subject: "Hi",
		html: "<p>Hi</p>", headers: { "In-Reply-To": "<1@x.test>", "Message-ID": "<mine@example.com>" },
		attachments: [
			{ filename: "a.txt", type: "text/plain", content: bytes, disposition: "attachment" },
			{ filename: "logo.png", type: "image/png", content: bytes, disposition: "inline", contentId: "logo-1" },
		],
	});
	assert.equal(result.messageId, "<sent@example.com>");
	const [{ url, init }] = calls;
	assert.equal(url, "https://api.eu.mailgun.net/v3/example.com/messages");
	assert.equal(init.headers.Authorization, `Basic ${btoa("api:key")}`);
	const form = init.body;
	assert.deepEqual(form.getAll("to"), ["a@x.test", "b@x.test"]);
	assert.deepEqual([form.get("cc"), form.get("bcc"), form.get("html"), form.get("text")], ["c@x.test", "d@x.test", "<p>Hi</p>", null]);
	assert.deepEqual([form.get("h:In-Reply-To"), form.get("h:Message-ID"), form.get("o:tracking")], ["<1@x.test>", "<mine@example.com>", "no"]);
	assert.equal(form.get("attachment").name, "a.txt");
	assert.equal(form.get("inline").name, "logo-1");
});

test("a refused send reports Mailgun's reason", async (t) => {
	capture(t, Response.json({ message: "Domain not found" }, { status: 404 }));
	await assert.rejects(sendWithMailgun({ apiKey: "key", baseUrl: "https://api.mailgun.net", domain: "example.com" }, { from: "a@example.com", to: ["b@x.test"], subject: "Hi" }), /Mailgun: Domain not found/);
});
