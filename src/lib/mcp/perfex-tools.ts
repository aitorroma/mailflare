import type { McpServer } from "@modelcontextprotocol/server";
import { PERFEX_TOOL_NAMES, perfexToolDescriptions, perfexToolSchemas, runPerfexTool } from "@/lib/perfex/tools";
import type { McpPrincipal } from "./types";

const output = (value: unknown, isError = false) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }], isError });

export function registerPerfexMcpTools(server: McpServer, env: CloudflareEnv, principal: McpPrincipal) {
	for (const name of PERFEX_TOOL_NAMES) {
		server.registerTool(name, {
			description: perfexToolDescriptions[name], inputSchema: perfexToolSchemas[name],
			annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true },
		}, async (input: unknown) => {
			if (!principal.scopes.includes("mcp:crm-read")) return output({ error: "Permission denied" }, true);
			console.info(JSON.stringify({ audit: "mcp", tool: name, userId: principal.user.id }));
			try { return output({ contentTrust: "untrusted_third_party_content", result: await runPerfexTool(env, principal.user.id, name, input) }); }
			catch (error) { return output({ error: error instanceof Error ? error.message : "Perfex tool failed" }, true); }
		});
	}
}
