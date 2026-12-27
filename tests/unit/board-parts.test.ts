import { describe, expect, it } from "vitest";
import { boardPart, boardPartOf, pruneBoards } from "@/server/ingestion/discover-boards";

const boards = Array.from({ length: 600 }, (_, i) => ({ id: `company${i}` }));

describe("splitting a big board list into parts", () => {
  it("puts every board in exactly one part, in roughly even shares", () => {
    const parts = Array.from({ length: 6 }, (_, index) => boardPart("greenhouse", { boards }, { index, count: 6 })!);
    const all = parts.flatMap((p) => p.ids);
    expect(new Set(all).size).toBe(600);
    expect(all).toHaveLength(600);
    for (const p of parts) {
      expect(p.ids.length).toBeGreaterThan(60);
      expect(p.ids.length + p.otherIds.length).toBe(600);
    }
    // Stable: a board always lands in the same part, whatever its case.
    expect(boardPartOf("Moniepoint", 6)).toBe(boardPartOf("moniepoint", 6));
  });

  it("keeps EU details and names on the boards in a part", () => {
    const p = boardPart("greenhouse", { boards: [{ id: "moniepoint", region: "eu", name: "Moniepoint" }] }, { index: boardPartOf("moniepoint", 6), count: 6 })!;
    expect(p.config.boards).toEqual([{ id: "moniepoint", region: "eu", name: "Moniepoint" }]);
  });

  it("only counts failures for the boards a part actually ran", () => {
    const config = { boards: [{ id: "a" }, { id: "b" }], boardFails: { b: 3 } };
    // Part ran only "a" and it failed: "b" keeps its count, it wasn't checked.
    const next = pruneBoards("greenhouse", config, ["a"], ["a"])!;
    expect(next.boardFails).toEqual({ a: 1, b: 3 });
    // Without parts, a board that didn't fail is cleared.
    expect(pruneBoards("greenhouse", config, ["a"])!.boardFails).toEqual({ a: 1 });
  });
});
