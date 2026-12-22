import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";

export const OG_SIZE = { width: 1200, height: 630 };

/** Nunito (the app's own font; SIL Open Font Licence) for link previews. */
export async function ogFonts() {
  const dir = join(process.cwd(), "src/assets/fonts");
  const [bold, black] = await Promise.all([readFile(join(dir, "nunito-latin-800-normal.woff")), readFile(join(dir, "nunito-latin-900-normal.woff"))]);
  return [
    { name: "Nunito", data: bold, weight: 800 as const, style: "normal" as const },
    { name: "Nunito", data: black, weight: 900 as const, style: "normal" as const },
  ];
}

/** The shared look of every link preview: brand blue, big type, the logo mark. */
export function OgCard({ eyebrow, title, lines, footer }: { eyebrow?: string; title: string; lines?: string[]; footer?: ReactNode }) {
  const big = title.length > 60 ? 58 : title.length > 36 ? 70 : 84;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#2f5fd6", color: "#ffffff", padding: "64px 72px", fontFamily: "Nunito" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <div style={{ width: 72, height: 72, borderRadius: 999, background: "#ffffff", color: "#2f5fd6", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 44, fontWeight: 900 }}>W</div>
        <div style={{ fontSize: 40, fontWeight: 800 }}>Worksphere</div>
        {eyebrow ? (
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 12, background: "#ffe2b8", color: "#5c3b00", borderRadius: 999, padding: "12px 24px", fontSize: 28, fontWeight: 800 }}>
            {eyebrow}
          </div>
        ) : null}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ fontSize: big, fontWeight: 900, lineHeight: 1.05, letterSpacing: -1 }}>{title}</div>
        {(lines ?? []).map((l) => (
          <div key={l} style={{ fontSize: 34, fontWeight: 800, color: "#dbe5ff" }}>{l}</div>
        ))}
      </div>
      <div style={{ display: "flex", fontSize: 28, fontWeight: 800, color: "#dbe5ff" }}>{footer ?? "Every job checked open · Free"}</div>
    </div>
  );
}
