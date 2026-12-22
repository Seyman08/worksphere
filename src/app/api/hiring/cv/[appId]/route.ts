import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Opens the CV sent with a Worksphere application. Only the employer who
 * posted the job (or the applicant) can open it: row-level security decides
 * whether the application is visible, then a link valid for 60 seconds is made.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ appId: string }> }) {
  const { appId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(appId)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const supabase = await createClient();
  const { data: app } = await supabase.from("hosted_applications").select("cv_version_id").eq("id", appId).maybeSingle();
  if (!app?.cv_version_id) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const admin = createAdminClient();
  const { data: v } = await admin.from("document_versions").select("storage_path, file_name").eq("id", app.cv_version_id).maybeSingle();
  if (!v) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: signed } = await admin.storage.from("documents").createSignedUrl(v.storage_path as string, 60, { download: v.file_name as string });
  if (!signed?.signedUrl) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.redirect(signed.signedUrl, { headers: { "cache-control": "no-store" } });
}
