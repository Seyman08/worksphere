/** The round score from design B: a ring filled to the match percentage. */
export function MatchRing({ score, size = 132 }: { score: number; size?: number }) {
  const inner = Math.round(size * 0.79);
  const pct = Math.max(0, Math.min(100, score));
  return (
    <div
      role="img"
      aria-label={`${pct}% match`}
      className="flex shrink-0 animate-bob items-center justify-center rounded-full"
      style={{ width: size, height: size, background: `conic-gradient(var(--color-brand-600) 0 ${pct}%, var(--color-brand-100) ${pct}% 100%)` }}
    >
      <div className="flex flex-col items-center justify-center rounded-full bg-surface leading-none" style={{ width: inner, height: inner }}>
        <span className="font-black tabular-nums" style={{ fontSize: Math.round(size * 0.27) }}>
          {pct}
        </span>
        <span className="mt-0.5 text-[11px] font-extrabold text-ink-soft">match</span>
      </div>
    </div>
  );
}
