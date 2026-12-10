import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({ entryPoints: ["src/lib/contacts/enrich-utils.ts"], bundle: true, write: false, format: "esm" });
const { signatureOf, readSuggestion } = await import(`data:text/javascript,${encodeURIComponent(outputFiles[0].text)}`);

test("the signature is the sender's own, never one quoted from earlier mail", () => {
	const text = "Hola,\n\nTe paso el dato.\n\nEva Ruiz\nDirectora de Compras · Acme S.L.\n+34 600 11 22 33\n\nEl lun, 7 dic 2026, Otro <otro@x.example> escribió:\n> Otro\n> 699 999 999";
	const signature = signatureOf(text, null);
	assert.match(signature, /Directora de Compras/);
	assert.doesNotMatch(signature, /699/);
	assert.match(signatureOf(null, "<div>Eva<br>Acme &amp; Co</div><blockquote>699 999 999</blockquote>"), /^Eva\nAcme & Co$/);
});

test("only values written in the signatures are proposed", () => {
	const source = "Eva Ruiz\nDirectora de Compras · Acme S.L.\nTel. +34 600 11 22 33\nwww.acme.example";
	const answer = '<think>{no}</think>```json\n{"title":"Directora de Compras","organization":"Acme S.L.","phones":["+34600112233","911 000 000"],"website":"www.acme.example","address":"Calle Inventada 1, Madrid"}\n```';
	assert.deepEqual(readSuggestion(answer, source), { title: "Directora de Compras", organization: "Acme S.L.", website: "www.acme.example", phones: [{ type: "", value: "+34600112233" }] });
	assert.deepEqual(readSuggestion("no lo sé", source), {});
});
