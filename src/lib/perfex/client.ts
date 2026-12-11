import { assertResolvesPublic, isPublicHttpsUrl } from "@/lib/security/public-url";

/**
 * Fork: PerfexCRM through its «REST API» module. Read only: nothing here creates, changes or deletes.
 * The token travels in the `authtoken` header and redirects are refused, so it never reaches another address.
 */
export type PerfexAccess = { url: string; token: string };
export type PerfexRow = Record<string, unknown>;

export class PerfexError extends Error {}

export const text = (value: unknown): string => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");

/** The address as typed in the browser usually ends in /admin or /index.php. */
export function normalizePerfexUrl(value: string): string | null {
	let url = value.trim();
	if (!url.includes("://")) url = `https://${url}`;
	url = url.split(/[?#]/)[0].replace(/\/+$/, "");
	url = url.replace(/\/(admin|api|index\.php)(\/.*)?$/i, "").replace(/\/index\.php$/i, "");
	return isPublicHttpsUrl(url) ? url : null;
}

// Many installs sit behind a web server that blocks bursts, so requests go one at a time and spaced.
export const perfexTiming = { gap: 150, retry: 2000 };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function perfexGet(access: PerfexAccess, path: string): Promise<PerfexRow[]> {
	await assertResolvesPublic(new URL(access.url).hostname).catch(() => { throw new PerfexError("La dirección de Perfex no apunta a un servidor público."); });
	return request(access, path);
}

async function request(access: PerfexAccess, path: string, retried = false): Promise<PerfexRow[]> {
	let response: Response;
	try {
		response = await fetch(`${access.url}/api/${path}`, {
			headers: { authtoken: access.token, Accept: "application/json", "User-Agent": "mailflare (+PerfexCRM REST API)" },
			redirect: "manual",
			signal: AbortSignal.timeout(20_000),
		});
	} catch {
		throw new PerfexError("No se ha podido contactar con Perfex.");
	}
	if (response.status >= 300 && response.status < 400) throw new PerfexError("Perfex redirige a otra dirección. Pon la dirección definitiva, con https.");
	const body = await response.text();
	const html = /<html|<!doctype html/i.test(body.slice(0, 512));
	if ((response.status === 403 || response.status === 429) && html) {
		if (retried) throw new PerfexError("El servidor web de Perfex ha bloqueado la petición (cortafuegos o límite de peticiones). No es el token.");
		await wait(perfexTiming.retry);
		return request(access, path, true);
	}
	let data: unknown;
	try {
		// Some servers print PHP notices or a BOM before the JSON.
		const start = body.search(/[[{]/);
		data = JSON.parse(start > 0 ? body.slice(start) : body);
	} catch {
		data = undefined;
	}
	const message = data && !Array.isArray(data) && typeof data === "object" ? text((data as PerfexRow).message) : "";
	// The module answers a bad token with a 404.
	if (response.status === 401 || response.status === 403 || /token|segments|signature|expired/i.test(message)) {
		throw new PerfexError("Perfex no acepta el token, o el token no tiene permiso para estos datos (Ajustes → API).");
	}
	if (response.status === 404) {
		// A list with nothing in it is also a 404.
		if (/no data/i.test(message)) return [];
		throw new PerfexError("Ahí no responde la API de Perfex. Revisa la dirección y que el módulo REST API esté activo.");
	}
	if (!response.ok || data === undefined) throw new PerfexError(`Perfex ha respondido algo inesperado (HTTP ${response.status}).`);
	const rows = Array.isArray(data) ? data : [data];
	return rows.filter((row): row is PerfexRow => !!row && typeof row === "object");
}

/** Several paths in turn, spaced. */
export async function perfexEach<T>(items: T[], run: (item: T) => Promise<void>) {
	for (const [index, item] of items.entries()) {
		if (index) await wait(perfexTiming.gap);
		await run(item);
	}
}
