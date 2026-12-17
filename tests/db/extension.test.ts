import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let user: string;
let other: string;
const hash = (c: string) => c.repeat(64).slice(0, 64);

beforeAll(async () => {
  db = await createMigratedDb();
  user = await createAuthUser(db, "ext@example.com");
  other = await createAuthUser(db, "other@example.com");
});
afterAll(async () => db?.close());

describe("extension connection codes", () => {
  it("are private, and can only be revoked, not edited", async () => {
    const id = await asUser(db, user, async () => {
      const r = await db.query<{ id: string }>(`insert into public.extension_tokens (user_id, name, token_hash, token_prefix) values ($1, 'Chrome', $2, 'wsx_abc') returning id`, [user, hash("a")]);
      await expect(db.query(`update public.extension_tokens set token_hash = $1 where id = $2`, [hash("b"), r.rows[0]!.id])).rejects.toThrow(/permission denied/);
      await expect(db.query(`insert into public.extension_tokens (user_id, name, token_hash, token_prefix, revoked_at) values ($1, 'x', $2, 'p', now())`, [user, hash("c")])).rejects.toThrow(/permission denied/);
      await db.query(`update public.extension_tokens set revoked_at = now() where id = $1`, [r.rows[0]!.id]);
      return r.rows[0]!.id;
    });
    await asUser(db, other, async () => {
      expect((await db.query(`select * from public.extension_tokens`)).rows).toHaveLength(0);
      await expect(db.query(`insert into public.extension_tokens (user_id, name, token_hash, token_prefix) values ($1, 'x', $2, 'p')`, [user, hash("d")])).rejects.toThrow();
    });
    expect(id).toBeTruthy();
  });
  it("only accepts a hash, never a raw code", async () => {
    await asUser(db, user, async () => {
      await expect(db.query(`insert into public.extension_tokens (user_id, name, token_hash, token_prefix) values ($1, 'x', 'wsx_rawcode', 'p')`, [user])).rejects.toThrow();
    });
  });
});
