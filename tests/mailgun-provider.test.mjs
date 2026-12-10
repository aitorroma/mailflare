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
const { mailgunBaseUrl, mailgunTarget, readMailgunProxy, readMailgunEnv, sendWithMailgun } = await import(pathToFileURL(outfile));
const recordsFile = join(outDir, "records.mjs");
await build({ entryPoints: [join(root, "src/lib/domains/mailgun-records.ts")], outfile: recordsFile, bundle: true, platform: "node", format: "esm", logLevel: "silent" });
const { mergeSpf, sendingDnsRecords, spfCovers } = await import(pathToFileURL(recordsFile));

function capture(t, response = Response.json({ id: "<sent@example.com>", message: "Queued" })) {
	const calls = [];
	t.mock.method(globalThis, "fetch", async (url, init) => { calls.push({ url, init }); return response; });
	return calls;
}

test("the environment key picks its region and webhook", () => {
	assert.deepEqual(readMailgunEnv({ MAILGUN_API_KEY: " key ", MAILGUN_REGION: "EU" }), { apiKey: "key", region: "eu", webhookUrl: undefined });
	assert.equal(readMailgunEnv({ MAILGUN_API_KEY: "key" }).region, "us");
	assert.equal(readMailgunEnv({}), null);
	assert.equal(mailgunBaseUrl("eu"), "https://api.eu.mailgun.net");
});

test("Mailgun's include joins the existing SPF record instead of adding a second one", () => {
	const required = "v=spf1 include:mailgun.org ~all";
	assert.equal(mergeSpf('"v=spf1 include:_spf.example.com ~all"', required), "v=spf1 include:_spf.example.com include:mailgun.org ~all");
	assert.equal(mergeSpf("v=spf1 mx", required), "v=spf1 mx include:mailgun.org");
	assert.equal(mergeSpf("v=spf1 include:mailgun.org -all", required), null);
});

test("an include nested in another record counts as already published", async () => {
	const zone = { "_spf.example.com": ["v=spf1 ip4:192.0.2.1 include:mailgun.org ~all"] };
	const lookup = async (name) => zone[name] ?? [];
	const required = "v=spf1 include:mailgun.org ~all";
	assert.equal(await spfCovers("v=spf1 include:_spf.example.com ~all", required, lookup), true);
	assert.equal(await spfCovers("v=spf1 include:_spf.other.test ~all", required, lookup), false);
});

test("only SPF and DKIM are published, never Mailgun's MX or tracking records", () => {
	const records = [
		{ record_type: "TXT", name: "example.com", value: "v=spf1 include:mailgun.org ~all" },
		{ record_type: "CNAME", name: "pdk1._domainkey.example.com", value: "k.dkim.mailgun.com" },
		{ record_type: "CNAME", name: "email.example.com", value: "eu.mailgun.org" },
		{ record_type: "MX", name: "example.com", value: "mxa.eu.mailgun.org" },
	];
	assert.deepEqual(sendingDnsRecords(records).map((record) => record.name), ["example.com", "pdk1._domainkey.example.com"]);
});

test("a proxy takes the region in its path and requires https and a token", () => {
	const proxy = readMailgunProxy({ MAILGUN_PROXY_URL: "https://proxy.example.com/", MAILGUN_PROXY_TOKEN: "secret" });
	assert.deepEqual(mailgunTarget("eu", proxy), { baseUrl: "https://proxy.example.com/eu", headers: { "X-Proxy-Token": "secret" } });
	assert.equal(readMailgunProxy({}), undefined);
	assert.throws(() => readMailgunProxy({ MAILGUN_PROXY_URL: "http://proxy.example.com", MAILGUN_PROXY_TOKEN: "s" }), /https/);
	assert.throws(() => readMailgunProxy({ MAILGUN_PROXY_URL: "https://proxy.example.com" }), /TOKEN/);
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
