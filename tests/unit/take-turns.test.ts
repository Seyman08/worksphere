import { describe, expect, it } from "vitest";
import { takeTurnsByBoard } from "@/server/ingestion/run";

const job = (id: string) => ({ external_id: id });

describe("saving company by company in turn", () => {
  it("puts one job from each board first, so a late board isn't left out", () => {
    const items = [job("big:1"), job("big:2"), job("big:3"), job("moniepoint:1"), job("moniepoint:2"), job("alx:1")];
    expect(takeTurnsByBoard(items).map((i) => i.external_id)).toEqual(["big:1", "moniepoint:1", "alx:1", "big:2", "moniepoint:2", "big:3"]);
  });

  it("leaves a feed with no boards in its order", () => {
    const items = [job("123"), job("456"), job("789")];
    expect(takeTurnsByBoard(items)).toBe(items);
  });
});
