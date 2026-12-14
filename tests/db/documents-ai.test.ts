import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createAuthUser, createMigratedDb } from "./harness";

let db: PGlite;
let user: string;
let other: string;
let docId: string;

beforeAll(async () => {
  db = await createMigratedDb();
  user = await createAuthUser(db, "docs@example.com");
  other = await createAuthUser(db, "other@example.com");
});
afterAll(async () => db?.close());

const gen = (status = "draft") =>
  db.query<{ id: string }>(`insert into public.ai_generations (user_id, kind, provider, model, output, status) values ($1, 'cover_letter', 'test', 'm', 'x', $2) returning id`, [user, status]);

describe("documents", () => {
  it("stores extracted text with each version and totals storage per user", async () => {
    await asUser(db, user, async () => {
      const d = await db.query<{ id: string }>(`insert into public.documents (user_id, kind, name) values ($1, 'cv', 'My CV') returning id`, [user]);
      docId = d.rows[0]!.id;
      await db.query(
        `insert into public.document_versions (document_id, user_id, version_number, storage_path, file_name, mime_type, size_bytes, extracted_text, extraction_status)
         values ($1, $2, 1, $3, 'cv.pdf', 'application/pdf', 1000, 'CV text', 'ok'), ($1, $2, 2, $4, 'cv2.pdf', 'application/pdf', 500, null, 'failed')`,
        [docId, user, `${user}/${docId}/v1.pdf`, `${user}/${docId}/v2.pdf`],
      );
      const r = await db.query<{ n: string }>(`select public.my_storage_bytes()::text as n`);
      expect(r.rows[0]!.n).toBe("1500");
    });
    await asUser(db, other, async () => {
      const r = await db.query<{ n: string }>(`select public.my_storage_bytes()::text as n`);
      expect(r.rows[0]!.n).toBe("0");
      expect((await db.query(`select * from public.document_versions`)).rows).toHaveLength(0);
    });
  });
});

describe("AI generations", () => {
  it("lets a user create their own drafts and counts them for the month", async () => {
    await asUser(db, user, async () => {
      await gen();
      await gen();
      await gen("failed");
      const r = await db.query<{ n: number }>(`select public.my_ai_usage_this_month() as n`);
      expect(r.rows[0]!.n).toBe(2);
    });
  });

  it("refuses drafts for someone else or already approved", async () => {
    await asUser(db, user, async () => {
      await expect(db.query(`insert into public.ai_generations (user_id, kind, provider, model, status) values ($1, 'proposal', 't', 'm', 'draft')`, [other])).rejects.toThrow();
      await expect(gen("approved")).rejects.toThrow();
    });
  });

  it("allows approving, but not deleting or hiding usage", async () => {
    await asUser(db, user, async () => {
      const id = (await gen()).rows[0]!.id;
      await db.query(`update public.ai_generations set status = 'approved', approved_at = now(), output = 'edited' where id = $1`, [id]);
      await expect(db.query(`update public.ai_generations set status = 'failed' where id = $1`, [id])).rejects.toThrow();
      await expect(db.query(`delete from public.ai_generations where id = $1`, [id])).rejects.toThrow();
      await expect(db.query(`update public.ai_generations set model = 'other' where id = $1`, [id])).rejects.toThrow();
      const r = await db.query<{ n: number }>(`select public.my_ai_usage_this_month() as n`);
      expect(r.rows[0]!.n).toBe(3);
    });
  });

  it("hides other users' drafts", async () => {
    await asUser(db, other, async () => {
      expect((await db.query(`select * from public.ai_generations`)).rows).toHaveLength(0);
      const r = await db.query<{ n: number }>(`select public.my_ai_usage_this_month() as n`);
      expect(r.rows[0]!.n).toBe(0);
    });
  });
});
