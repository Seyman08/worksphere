import type { Metadata } from "next";
import { PipelinePage } from "@/components/pipeline/pipeline-page";

export const metadata: Metadata = { title: "My Applications" };

export default function Page({ searchParams }: { searchParams: Promise<{ view?: string; month?: string }> }) {
  return <PipelinePage kind="employment" searchParams={searchParams} />;
}
