import { TONE_CLASSES, statusDef, type PipelineKind } from "@/lib/pipeline";
import { cn } from "@/lib/utils";

export function StatusBadge({ kind, status, className }: { kind: PipelineKind; status: string; className?: string }) {
  const def = statusDef(kind, status);
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", TONE_CLASSES[def.tone], className)}>{def.label}</span>;
}
