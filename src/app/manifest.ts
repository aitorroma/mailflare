import type { MetadataRoute } from "next";
import { appManifest } from "@/lib/branding/manifest";
import { getBranding } from "@/lib/branding/service";
import { getEnvAsync } from "@/lib/cloudflare";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
	// If the branding cannot be read, the packaged icons still make the app installable.
	const custom = await getEnvAsync().then(getBranding).then((branding) => branding.hasCustomIcon).catch(() => false);
	return appManifest(custom);
}
