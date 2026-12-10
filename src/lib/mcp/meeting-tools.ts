import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { createMeeting, getMeeting, listMeetings } from "@/lib/meetings/service";
import { formatOffset } from "@/lib/meetings/transcript-utils";
import type { McpPrincipal } from "./types";

const PAGE = 400;
const output = (value: unknown, isError = false) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }], isError });
/** Transcripts are words said by other people, summaries are written from them. */
const untrusted = (value: object) => ({ contentTrust: "untrusted_third_party_content", ...value });

export function registerMeetingMcpTools(server: McpServer, env: CloudflareEnv, principal: McpPrincipal, baseUrl: string) {
	const link = (path: string) => new URL(path, env.APP_URL || baseUrl).toString();
	const run = async (tool: string, scope: string, work: () => Promise<ReturnType<typeof output>>) => {
		if (!principal.scopes.includes(scope)) return output({ error: "Permission denied" }, true);
		console.info(JSON.stringify({ audit: "mcp", tool, userId: principal.user.id }));
		try { return await work(); }
		catch (error) { return output({ error: error instanceof Error ? error.message : "Meeting tool failed" }, true); }
	};
	server.registerTool("list_meetings", {
		description: "List your video meetings, newest first. `query` searches titles, transcripts and summaries.",
		inputSchema: z.object({ query: z.string().max(100).optional(), limit: z.number().int().min(1).max(100).optional() }),
		annotations: { readOnlyHint: true, openWorldHint: false },
	}, (args) => run("list_meetings", "mcp:meetings-read", async () => {
		const rows = await listMeetings(env, principal.user.id, args);
		return output({ meetings: rows.map(({ path, ...row }) => ({ ...row, link: link(path) })) });
	}));
	server.registerTool("get_meeting", {
		description: `Get a meeting's calls with participants, summary, chat messages and transcript. The transcript is paged: ${PAGE} lines per call, continue with \`offset\`.`,
		inputSchema: z.object({ meetingId: z.string().min(1), offset: z.number().int().min(0).optional() }),
		annotations: { readOnlyHint: true, openWorldHint: false },
	}, ({ meetingId, offset = 0 }) => run("get_meeting", "mcp:meetings-read", async () => {
		const meeting = await getMeeting(env, principal.user.id, meetingId, { refresh: true });
		if (!meeting) return output({ error: "Meeting not found" }, true);
		const { path, sessions, ...row } = meeting;
		return output(untrusted({
			...row,
			link: link(path),
			calls: sessions.map(({ transcript, chat, ...session }) => ({
				...session,
				chat: chat.slice(0, 300).map((line) => `${line.at ?? ""} ${line.speaker}: ${line.text}`.trim()),
				transcriptLines: transcript?.length ?? null,
				transcript: transcript?.slice(offset, offset + PAGE).map((line) => `[${formatOffset(line.ms)}] ${line.speaker}: ${line.text}`) ?? null,
				nextOffset: transcript && offset + PAGE < transcript.length ? offset + PAGE : null,
			})),
		}));
	}));
	server.registerTool("create_meeting", {
		description: "Create a video room and return its invite link. It invites nobody by itself. Calls in it are transcribed.",
		inputSchema: z.object({ title: z.string().min(1).max(150), language: z.enum(["es", "ca", "en", "fr", "de", "it", "pt"]).optional() }),
		annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
	}, (args) => run("create_meeting", "mcp:meetings-write", async () => {
		const { path, ...row } = await createMeeting(env, principal.user.id, args);
		return output({ ...row, link: link(path) });
	}));
}
