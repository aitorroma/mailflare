import type { MetadataRoute } from "next";

/** Fork: what the app is called once added to a home screen. */
export const APP_NAME = "NimMail";

/** The logo set in Branding is the app's icon; without one, the packaged icons. */
export function appManifest(customIcon: boolean): MetadataRoute.Manifest {
	return {
		name: APP_NAME,
		short_name: APP_NAME,
		description: "Email, anywhere.",
		id: "/",
		scope: "/",
		start_url: "/inbox",
		display: "standalone",
		background_color: "#ffffff",
		theme_color: "#f6f8fc",
		icons: customIcon
			? [{ src: "/api/branding/icon", sizes: "192x192", type: "image/webp" }]
			: [
				{ src: "/icon-192.png", sizes: "192x192", type: "image/png" },
				{ src: "/icon-512.png", sizes: "512x512", type: "image/png" },
				{ src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
			],
	};
}
