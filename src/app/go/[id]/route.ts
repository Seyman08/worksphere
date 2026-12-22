import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * "Apply" links to other sites go through here: we note that you went to
 * apply (so Home can ask "Did you finish applying?"), then send you on to the
 * listing's own apply link. Only a listing's stored link is ever used.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const home = new URL("/discover", request.url);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.redirect(home);
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub as string | undefined;
  const { data: opp } = userId
    ? await supabase.from("opportunities").select("apply_url, original_url").eq("id", id).maybeSingle()
    : { data: null };
  let target: string | null = null;
  if (opp) target = (opp.apply_url as string | null) ?? (opp.original_url as string | null);
  else {
    // Not signed in: public listings only.
    const { getPublicJob } = await import("@/server/public/jobs");
    const job = await getPublicJob(id);
    target = job?.open ? (job.apply_url ?? job.original_url) : null;
  }
  if (!target || !/^https?:\/\//i.test(target)) return NextResponse.redirect(new URL(`/jobs/${id}`, request.url));
  if (userId && opp) {
    await supabase
      .from("outbound_applies")
      .upsert({ user_id: userId, opportunity_id: id, clicked_at: new Date().toISOString(), answer: null, answered_at: null }, { onConflict: "user_id,opportunity_id" })
      .then(() => null, () => null);
  }
  return NextResponse.redirect(target, 302);
}
