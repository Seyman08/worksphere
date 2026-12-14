import { z } from "zod";
import { list, optText, reqText } from "./fields";

export const DOCUMENT_KINDS = {
  cv: "CV / résumé",
  cover_letter: "Cover letter",
  proposal: "Freelance proposal",
  certificate: "Certificate",
  portfolio: "Portfolio",
  supporting: "Supporting document",
  other: "Other",
} as const;

export type DocumentKind = keyof typeof DOCUMENT_KINDS;
const kindEnum = z.enum(Object.keys(DOCUMENT_KINDS) as [DocumentKind, ...DocumentKind[]], { error: "Choose a type" });

export const documentMetaSchema = z.object({
  name: reqText(200, "Name the document"),
  kind: kindEnum,
  description: optText(1000),
  tags: list(15, 40),
  target_role: optText(200),
  profile_variant_id: z
    .string()
    .trim()
    .refine((v) => v === "" || z.uuid().safeParse(v).success, "Choose a profile version")
    .transform((v) => v || null),
});

export const attachSchema = z.object({
  application_id: z.uuid(),
  document_version_id: z.uuid(),
  purpose: z.enum(["cv", "cover_letter", "proposal", "portfolio", "attachment"]),
});
