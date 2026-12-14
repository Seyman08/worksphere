import type { Metadata } from "next";
import { PipelinePage } from "@/components/pipeline/pipeline-page";

export const metadata: Metadata = { title: "Freelance Projects" };

export default function Page({ searchParams }: { searchParams: Promise<{ view?: string; month?: string }> }) {
  return <PipelinePage kind="freelance" searchParams={searchParams} />;
}
