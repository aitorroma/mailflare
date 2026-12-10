// The minutes are split into the opening summary, other sections and tickable tasks.
import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({ entryPoints: ["src/lib/meetings/summary-sections.ts"], bundle: true, format: "esm", write: false });
const { readSummary } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`);

test("minutes are read into their parts", () => {
	const view = readSummary("## Resumen\nSe habló.\n\n## Temas\n**Correo**\n- Migrado\n\n## Tareas\n- Enviar propuesta — Ana — viernes\n- Revisar bloqueos — Luis");
	assert.equal(view.overview, "Se habló.");
	assert.deepEqual(view.sections.map((section) => section.title), ["Temas"]);
	assert.deepEqual(view.tasks.map((item) => [item.text, item.when]), [["Enviar propuesta — Ana", "viernes"], ["Revisar bloqueos — Luis", null]]);
	assert.equal(readSummary("Solo una frase.").overview, "Solo una frase.");
});
