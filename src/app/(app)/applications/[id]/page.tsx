import type { Metadata } from "next";
import { RecordWorkspace } from "@/components/pipeline/record-workspace";

export const metadata: Metadata = { title: "Application" };

export default function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  return <RecordWorkspace kind="employment" params={params} searchParams={searchParams} />;
}
