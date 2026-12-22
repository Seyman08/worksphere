import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCvText, yearsOf } from "@/server/cv-import/parse";

const cv = parseCvText(readFileSync("tests/fixtures/cv-sample.txt", "utf8"));

describe("reading a CV", () => {
  it("finds the headline and target roles", () => {
    expect(cv.headline).toBe("Front End Developer & WordPress Developer");
    expect(cv.preferred_titles).toEqual(["Front End Developer", "WordPress Developer"]);
  });
  it("reads each job with its dates and duties", () => {
    expect(cv.experiences).toHaveLength(2);
    expect(cv.experiences[0]).toMatchObject({ job_title: "Senior Front End Developer", organisation: "Brightwave Digital", start_date: "2022-03-01", is_current: true, end_date: null });
    expect(cv.experiences[0]!.responsibilities).toContain("React and Next.js");
    expect(cv.experiences[1]).toMatchObject({ job_title: "WordPress Developer", organisation: "Pixel Studio", location_text: "Lagos", start_date: "2019-01-01", end_date: "2022-02-01" });
  });
  it("reads education", () => {
    expect(cv.educations[0]).toMatchObject({ qualification: "BSc Computer Science", institution: "University of Lagos", completion_date: "2018-07-01" });
  });
  it("reads skills and the summary", () => {
    expect(cv.skills.map((s) => s.toLowerCase())).toEqual(expect.arrayContaining(["react", "typescript", "php"]));
    expect(cv.summary).toContain("5 years");
  });
  it("adds up years of work, counting overlaps once", () => {
    expect(yearsOf([{ start_date: "2019-01-01", end_date: "2021-01-01", is_current: false }, { start_date: "2020-01-01", end_date: "2022-01-01", is_current: false }])).toBe(3);
  });
});
