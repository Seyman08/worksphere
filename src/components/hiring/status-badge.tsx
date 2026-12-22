import { POST_STATUS, type PostStatus } from "@/lib/hiring";

const TONES = {
  muted: "bg-muted text-ink-soft",
  warning: "bg-warning-50 text-warning-900",
  brand: "bg-brand-50 text-brand-900",
  success: "bg-success-50 text-success-900",
  danger: "bg-danger-50 text-danger-900",
} as const;

export function PostStatusBadge({ status }: { status: string }) {
  const s = POST_STATUS[status as PostStatus] ?? POST_STATUS.draft;
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[s.tone]}`}>{s.label}</span>;
}

export function Pill({ children, tone = "muted" }: { children: React.ReactNode; tone?: keyof typeof TONES }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}
