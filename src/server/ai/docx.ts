import { AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import type { TailoredCv } from "./generators";

const heading = (text: string) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 240, after: 80 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: "BBBBBB", space: 2 } },
    children: [new TextRun({ text: text.toUpperCase(), bold: true, size: 22, color: "222222" })],
  });

/** A clean, ATS-friendly single-column Word CV. */
export async function cvToDocx(cv: TailoredCv): Promise<Buffer> {
  const children: Paragraph[] = [
    new Paragraph({ alignment: AlignmentType.LEFT, children: [new TextRun({ text: cv.name, bold: true, size: 36 })] }),
    new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: cv.contact, size: 20, color: "555555" })] }),
  ];
  if (cv.headline) children.push(new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: cv.headline, bold: true, size: 24 })] }));
  if (cv.summary) children.push(new Paragraph({ children: [new TextRun({ text: cv.summary, size: 21 })] }));

  if (cv.experience.length) {
    children.push(heading("Experience"));
    for (const e of cv.experience) {
      children.push(
        new Paragraph({
          spacing: { before: 160 },
          children: [new TextRun({ text: `${e.job_title}, ${e.organisation}`, bold: true, size: 22 }), ...(e.location ? [new TextRun({ text: ` · ${e.location}`, size: 20, color: "555555" })] : [])],
        }),
        new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: e.dates, size: 20, color: "555555" })] }),
        ...e.bullets.map((b) => new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: b.text, size: 21 })] })),
      );
    }
  }
  if (cv.skills.length) children.push(heading("Skills"), new Paragraph({ children: [new TextRun({ text: cv.skills.join(" · "), size: 21 })] }));
  if (cv.education.length) {
    children.push(heading("Education"));
    for (const e of cv.education)
      children.push(new Paragraph({ children: [new TextRun({ text: `${e.qualification}, ${e.institution}`, bold: true, size: 21 }), ...(e.detail ? [new TextRun({ text: ` · ${e.detail}`, size: 20, color: "555555" })] : [])] }));
  }
  if (cv.certifications.length) {
    children.push(heading("Certifications"));
    for (const c of cv.certifications) children.push(new Paragraph({ bullet: { level: 0 }, children: [new TextRun({ text: c, size: 21 })] }));
  }
  if (cv.portfolio.length) {
    children.push(heading("Projects"));
    for (const p of cv.portfolio) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: p.title, bold: true, size: 21 }),
            ...(p.detail ? [new TextRun({ text: ` · ${p.detail}`, size: 20, color: "555555" })] : []),
            ...(p.url ? [new TextRun({ text: " · ", size: 20 }), new ExternalHyperlink({ link: p.url, children: [new TextRun({ text: p.url, style: "Hyperlink", size: 20 })] })] : []),
          ],
        }),
      );
    }
  }

  const doc = new Document({
    creator: cv.name,
    title: `${cv.name} CV`,
    styles: { default: { document: { run: { font: "Calibri" } } } },
    sections: [{ properties: { page: { margin: { top: 720, bottom: 720, left: 900, right: 900 } } }, children }],
  });
  return Packer.toBuffer(doc);
}
