import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl bg-surface px-6 py-14 text-center shadow-[0_16px_34px_-26px_rgb(47_95_214/0.55)]">
      <div className="mb-4 flex size-16 animate-pop-in items-center justify-center rounded-3xl bg-brand-50 text-brand-600">
        <Icon className="size-7" aria-hidden />
      </div>
      <h2 className="text-lg font-black text-ink">{title}</h2>
      <div className="mt-1 max-w-md text-sm text-ink-soft">{description}</div>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
