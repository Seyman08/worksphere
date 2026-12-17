import { NextResponse, type NextRequest } from "next/server";
import { corsHeaders, splitName } from "@/lib/extension";
import { createAdminClient } from "@/lib/supabase/server";
import { authenticateExtension } from "@/server/extension/auth";

export const dynamic = "force-dynamic";

export function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request.headers.get("origin")) });
}

/** Who's connected, plus the profile details the extension can put into application forms. */
export async function GET(request: NextRequest) {
  const headers = corsHeaders(request.headers.get("origin"));
  const auth = await authenticateExtension(request);
  if (!auth) return NextResponse.json({ error: "Not connected. Create a new code in Worksphere → Settings → Browser extension." }, { status: 401, headers });

  const db = createAdminClient();
  const [{ data: user }, { data: profile }, { data: work }, { data: links }] = await Promise.all([
    db.from("users").select("email, full_name").eq("id", auth.userId).single(),
    db.from("candidate_profiles").select("headline, phone, city, country, location_text").eq("user_id", auth.userId).maybeSingle(),
    db.from("work_experiences").select("job_title, organisation, is_current, start_date").eq("user_id", auth.userId).order("is_current", { ascending: false }).order("start_date", { ascending: false }).limit(1),
    db.from("portfolio_items").select("project_url, repository_url, link_type").eq("user_id", auth.userId).limit(30),
  ]);
  const name = splitName(user?.full_name ?? null);
  const link = (t: string) => {
    const l = (links ?? []).find((x) => x.link_type === t && (x.project_url || x.repository_url));
    return (l?.project_url ?? l?.repository_url ?? null) as string | null;
  };
  const github = (links ?? []).map((l) => l.repository_url as string | null).find((u) => u && /github\.com/i.test(u)) ?? link("github");
  const latest = work?.[0];
  return NextResponse.json(
    {
      account: { email: user?.email ?? null, name: user?.full_name ?? null },
      profile: {
        fullName: user?.full_name ?? null,
        firstName: name.first || null,
        lastName: name.last || null,
        email: user?.email ?? null,
        phone: profile?.phone ?? null,
        city: profile?.city ?? null,
        country: profile?.country ?? null,
        location: profile?.location_text ?? profile?.city ?? null,
        headline: profile?.headline ?? null,
        currentTitle: latest?.job_title ?? null,
        currentCompany: latest?.organisation ?? null,
        website: link("website") ?? link("other"),
        github,
      },
    },
    { headers },
  );
}
