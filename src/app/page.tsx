import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/cookies";
import { getEnv } from "@/lib/cloudflare";
import { getHomeBranding } from "./home-server-utils";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
	const branding = await getHomeBranding();
	return { title: branding.appName };
}

/** Fork: no public landing page. Visitors sign in; a fresh install is sent on to setup from there. */
export default async function HomePage() {
	// A session lookup failure still leads to the sign-in page.
	const user = await getCurrentUser(getEnv()).catch(() => null);
	redirect(user && !user.disabled ? "/inbox" : "/login");
}
