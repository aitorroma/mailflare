import { NextResponse } from "next/server";
import { z } from "zod";
import { crmRequest, invalid, notFound } from "@/lib/crm/http";
import { closeRoom, createRoom, listRooms, ownFiles } from "@/lib/crm/rooms";
import { readJsonObject } from "@/lib/http/request";

const create = z.object({ opportunityId: z.string().min(1), title: z.string().trim().min(1).max(200), message: z.string().max(4000).optional(), files: z.array(z.string()).max(20), callOnOpen: z.boolean().optional(), stageOnOpen: z.string().nullish(), stageOnAccept: z.string().nullish(), days: z.number().int().min(1).max(365).nullish() });

export async function GET(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const opportunityId = new URL(request.url).searchParams.get("opportunityId") ?? "";
	const files = (await ownFiles(env, userId)).map((file) => ({ id: file.id, name: file.name }));
	return NextResponse.json({ rooms: await listRooms(env, userId, opportunityId), files });
}

export async function POST(request: Request) {
	const { env, userId, error } = await crmRequest(request);
	if (error) return error;
	const body = await readJsonObject<{ close?: string }>(request);
	if (typeof body?.close === "string") {
		await closeRoom(env, userId, body.close);
		return NextResponse.json({ ok: true });
	}
	const parsed = create.safeParse(body);
	if (!parsed.success) return invalid();
	const token = await createRoom(env, userId, parsed.data.opportunityId, parsed.data);
	return token ? NextResponse.json({ token }) : notFound();
}
