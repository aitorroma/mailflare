import { redirect } from "next/navigation";

/** Fork: there is no sign-up. The login page sends a fresh install on to setup. */
export default function RegisterPage() {
	redirect("/login");
}
