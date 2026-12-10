import type { McpServer } from "@modelcontextprotocol/server";
import { CRM_TOOL_NAMES, CRM_WRITE_TOOLS, crmToolDescriptions, crmToolSchemas, runCrmTool } from "@/lib/crm/tools";
import type { McpPrincipal } from "./types";

const output = (value: unknown, isError = false) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }], isError });

export function registerCrmMcpTools(server: McpServer, env: CloudflareEnv, principal: McpPrincipal) {
	for (const name of CRM_TOOL_NAMES) {
		const write = CRM_WRITE_TOOLS.includes(name);
		server.registerTool(name, {
			description: crmToolDescriptions[name], inputSchema: crmToolSchemas[name],
			annotations: { readOnlyHint: !write, destructiveHint: false, openWorldHint: false },
		}, async (input: unknown) => {
			if (!principal.scopes.includes(write ? "mcp:crm-write" : "mcp:crm-read")) return output({ error: "Permission denied" }, true);
			console.info(JSON.stringify({ audit: "mcp", tool: name, userId: principal.user.id }));
			// Notes, subjects and names come from other people.
			try { return output({ contentTrust: "untrusted_third_party_content", result: await runCrmTool(env, principal.user.id, name, input) }); }
			catch (error) { return output({ error: error instanceof Error ? error.message : "CRM tool failed" }, true); }
		});
	}
}
