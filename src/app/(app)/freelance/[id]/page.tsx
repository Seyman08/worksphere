import type { Metadata } from "next";
import { RecordWorkspace } from "@/components/pipeline/record-workspace";

export const metadata: Metadata = { title: "Project" };

export default function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  return <RecordWorkspace kind="freelance" params={params} searchParams={searchParams} />;
}
