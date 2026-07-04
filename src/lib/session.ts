import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";

// Server-side guard for pages and actions. The middleware only checks that a
// session cookie exists (fast, optimistic); this is the real check.
export async function requireSession() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/login");
  }
  return session;
}
