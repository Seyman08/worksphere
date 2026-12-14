import Link from "next/link";
import { CalendarDays, KanbanSquare, Table2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type PipelineView = "board" | "table" | "calendar";

const VIEWS: { value: PipelineView; label: string; icon: typeof KanbanSquare }[] = [
  { value: "board", label: "Board", icon: KanbanSquare },
  { value: "table", label: "Table", icon: Table2 },
  { value: "calendar", label: "Calendar", icon: CalendarDays },
];

export function ViewSwitch({ base, current }: { base: string; current: PipelineView }) {
  return (
    <nav aria-label="View" className="inline-flex rounded-lg border border-line bg-surface p-0.5">
      {VIEWS.map(({ value, label, icon: Icon }) => (
        <Link
          key={value}
          href={`${base}?view=${value}`}
          aria-current={current === value ? "page" : undefined}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium",
            current === value ? "bg-brand-50 text-brand-700" : "text-ink-soft hover:text-ink",
          )}
        >
          <Icon className="size-4" aria-hidden /> {label}
        </Link>
      ))}
    </nav>
  );
}
