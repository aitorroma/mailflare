import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { mailgunTarget, readMailgunEnv, readMailgunProxy, type MailgunConfig, type MailgunSettings } from "@/lib/email/mailgun";

async function readStored(env: CloudflareEnv): Promise<MailgunSettings | null> {
	const [row] = await getDb(env).select({ mailgunConfig: appSettings.mailgunConfig }).from(appSettings).where(eq(appSettings.id, "default")).limit(1);
	if (!row?.mailgunConfig) return null;
	try {
		const stored = JSON.parse(row.mailgunConfig) as Partial<MailgunSettings>;
		return stored.apiKey ? { apiKey: stored.apiKey, region: stored.region === "eu" ? "eu" : "us", webhookUrl: stored.webhookUrl || undefined } : null;
	} catch { return null; }
}

/** The MAILGUN_* variables, falling back to the saved settings. */
export async function getMailgunSettings(env: CloudflareEnv): Promise<MailgunSettings | null> {
	const settings = readMailgunEnv(env) ?? await readStored(env);
	return settings && { ...settings, proxy: readMailgunProxy(env) };
}

export async function requireMailgunSettings(env: CloudflareEnv): Promise<MailgunSettings> {
	const settings = await getMailgunSettings(env);
	if (!settings) throw new Error("Mailgun is selected but no API key is configured");
	return settings;
}

export async function requireMailgunConfig(env: CloudflareEnv, hostname: string): Promise<MailgunConfig> {
	const settings = await requireMailgunSettings(env);
	return { apiKey: settings.apiKey, ...mailgunTarget(settings.region, settings.proxy), domain: hostname };
}

/** What the screen may know: never the key itself. */
export async function getMailgunKeyStatus(env: CloudflareEnv) {
	const fromEnvironment = !!readMailgunEnv(env);
	const settings = await getMailgunSettings(env);
	return {
		configured: !!settings,
		source: settings ? (fromEnvironment ? ("environment" as const) : ("settings" as const)) : null,
		region: settings?.region ?? ("eu" as const),
		webhookUrl: settings?.webhookUrl ?? "",
	};
}

export async function saveMailgunSettings(env: CloudflareEnv, settings: MailgunSettings): Promise<void> {
	const values = { mailgunConfig: JSON.stringify(settings), updatedAt: new Date() };
	await getDb(env).insert(appSettings).values({ id: "default", ...values }).onConflictDoUpdate({ target: appSettings.id, set: values });
}

export async function clearMailgunSettings(env: CloudflareEnv): Promise<void> {
	await getDb(env).update(appSettings).set({ mailgunConfig: null, updatedAt: new Date() }).where(eq(appSettings.id, "default"));
}
