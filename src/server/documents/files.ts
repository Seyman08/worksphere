/**
 * Upload validation and text extraction. Files are identified by their
 * content (magic bytes), never by the name or browser-reported type.
 */

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // under Vercel's 4.5 MB request limit

export type FileKind = { mime: string; ext: string; label: string; extractable: boolean };

const KINDS = {
  pdf: { mime: "application/pdf", ext: "pdf", label: "PDF", extractable: true },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ext: "docx", label: "Word", extractable: true },
  txt: { mime: "text/plain", ext: "txt", label: "Text", extractable: true },
  md: { mime: "text/markdown", ext: "md", label: "Markdown", extractable: true },
  png: { mime: "image/png", ext: "png", label: "PNG image", extractable: false },
  jpg: { mime: "image/jpeg", ext: "jpg", label: "JPEG image", extractable: false },
} satisfies Record<string, FileKind>;

function startsWith(bytes: Uint8Array, sig: number[]) {
  return sig.every((b, i) => bytes[i] === b);
}

/** Text files: valid UTF-8 with no NUL bytes in the first 8 KB. */
function looksLikeText(bytes: Uint8Array): boolean {
  const sample = bytes.slice(0, 8192);
  if (sample.length === 0 || sample.includes(0)) return false;
  try {
    // stream: true tolerates a multi-byte character cut off at the end of the sample.
    new TextDecoder("utf-8", { fatal: true }).decode(sample, { stream: true });
    return true;
  } catch {
    return false;
  }
}

/** A DOCX is a ZIP whose entries include word/document.xml. */
function isDocx(bytes: Uint8Array): boolean {
  if (!startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return false;
  const head = new TextDecoder("latin1").decode(bytes.slice(0, Math.min(bytes.length, 200_000)));
  return head.includes("word/document.xml") || head.includes("[Content_Types].xml");
}

export function detectFileKind(bytes: Uint8Array, fileName: string): FileKind | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return KINDS.pdf; // %PDF-
  if (isDocx(bytes)) return KINDS.docx;
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) return KINDS.png;
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return KINDS.jpg;
  if (looksLikeText(bytes)) return /\.md$/i.test(fileName) ? KINDS.md : KINDS.txt;
  return null;
}

/** Safe storage file name: letters, digits, dot, dash, underscore. */
export function safeFileName(name: string, ext: string): string {
  const base = name
    .replace(/\.[^.]+$/, "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80);
  return `${base || "document"}.${ext}`;
}

export type Extraction = { text: string | null; status: "ok" | "empty" | "failed" | "unsupported" };

const MAX_TEXT = 60_000;

function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_TEXT);
}

export async function extractText(bytes: Uint8Array, kind: FileKind): Promise<Extraction> {
  if (!kind.extractable) return { text: null, status: "unsupported" };
  try {
    let raw = "";
    if (kind.ext === "pdf") {
      const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      const { text } = await pdfText(pdf, { mergePages: true });
      raw = Array.isArray(text) ? text.join("\n") : text;
    } else if (kind.ext === "docx") {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
      raw = result.value;
    } else {
      raw = new TextDecoder("utf-8").decode(bytes);
    }
    const text = tidy(raw);
    return text.length >= 20 ? { text, status: "ok" } : { text: text || null, status: "empty" };
  } catch (error) {
    console.error("[documents] extraction failed", (error as Error).message);
    return { text: null, status: "failed" };
  }
}
