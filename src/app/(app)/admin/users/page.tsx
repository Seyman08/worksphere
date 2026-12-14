import type { Metadata } from "next";
import { UserControls } from "@/components/admin/admin-controls";
import { PageHeader } from "@/components/app/page-header";
import { Input } from "@/components/ui/form-controls";
import { getCurrentUser } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admin · Users" };

export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const me = await getCurrentUser();
  const db = createAdminClient();
  let query = db.from("users").select("id, email, full_name, created_at, onboarding_completed_at").order("created_at", { ascending: false }).limit(100);
  const term = q.trim().slice(0, 100);
  if (term) query = query.or(`email.ilike.%${term.replace(/[%_,()\\]/g, "")}%,full_name.ilike.%${term.replace(/[%_,()\\]/g, "")}%`);
  const { data: users } = await query;
  const ids = (users ?? []).map((u) => u.id);
  const [{ data: subs }, { data: roles }] = await Promise.all([
    ids.length ? db.from("subscriptions").select("user_id, provider, provider_subscription_id, status, plan:subscription_plans(code)").in("user_id", ids) : Promise.resolve({ data: [] }),
    ids.length ? db.from("user_roles").select("user_id, role").in("user_id", ids) : Promise.resolve({ data: [] }),
  ]);

  return (
    <>
      <PageHeader title="Users" description="Newest first. Plan changes here are for support and testing; paying customers are managed in Stripe." />
      <form className="mb-4 max-w-sm">
        <Input name="q" defaultValue={q} placeholder="Search by email or name" aria-label="Search users" />
      </form>
      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-ink-faint">
            <tr>
              <th className="px-3 py-2 font-medium">User</th>
              <th className="px-3 py-2 font-medium">Joined</th>
              <th className="px-3 py-2 font-medium">Plan</th>
              <th className="px-3 py-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(users ?? []).map((u) => {
              const sub = (subs ?? []).find((s) => s.user_id === u.id);
              const plan = (Array.isArray(sub?.plan) ? sub?.plan[0]?.code : (sub?.plan as { code: string } | null | undefined)?.code) ?? "free";
              const isAdmin = (roles ?? []).some((r) => r.user_id === u.id && r.role === "admin");
              return (
                <tr key={u.id} className="align-top">
                  <td className="px-3 py-2">
                    <p className="font-medium">
                      {u.full_name ?? "–"} {isAdmin ? <span className="ml-1 rounded bg-danger-50 px-1.5 text-xs text-danger-900">admin</span> : null}
                      {u.id === me?.id ? <span className="ml-1 text-xs text-ink-faint">(you)</span> : null}
                    </p>
                    <p className="text-ink-faint">{u.email}</p>
                    {!u.onboarding_completed_at ? <p className="text-xs text-warning-900">Hasn&apos;t finished onboarding</p> : null}
                  </td>
                  <td className="px-3 py-2 text-ink-soft">{new Date(u.created_at).toLocaleDateString("en-GB", { dateStyle: "medium" })}</td>
                  <td className="px-3 py-2">
                    <span className="capitalize">{plan}</span>
                    {sub && sub.status !== "active" ? <span className="text-xs text-warning-900"> ({sub.status})</span> : null}
                    {sub?.provider ? <span className="block text-xs text-ink-faint">{sub.provider}</span> : null}
                  </td>
                  <td className="px-3 py-2">
                    <UserControls userId={u.id} plan={plan} isAdmin={isAdmin} paysByStripe={sub?.provider === "stripe" && Boolean(sub.provider_subscription_id)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
