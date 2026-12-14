import type { LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/ui/empty-state";

/**
 * Honest placeholder for a section whose features land in a later build
 * milestone. It states what is coming; it never shows fake data.
 */
export function SectionInProgress({
  title,
  description,
  icon,
  milestone,
  features,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  milestone: number;
  features: string[];
}) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <EmptyState
        icon={icon}
        title={`Being built in milestone ${milestone}`}
        description={
          <div className="space-y-3">
            <p>Your database is already set up for this section. Once it&apos;s built, you&apos;ll be able to:</p>
            <ul className="mx-auto w-fit list-disc space-y-1 pl-5 text-left">
              {features.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </div>
        }
      />
    </>
  );
}
