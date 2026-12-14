import "server-only";
import { notFound } from "next/navigation";
import { getCurrentUser, type AppUser } from "@/lib/auth/session";

/** Admin pages 404 for everyone else, so their existence isn't revealed. */
export async function requireAdmin(): Promise<AppUser> {
  const user = await getCurrentUser();
  if (!user?.isAdmin) notFound();
  return user;
}
