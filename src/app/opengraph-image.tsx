import { ImageResponse } from "next/og";
import { OG_SIZE, OgCard, ogFonts } from "@/lib/og-card";

export const alt = "Worksphere: find jobs that are actually still open";
export const size = OG_SIZE;
export const contentType = "image/png";

/** The picture shown when someone shares the site on WhatsApp, LinkedIn or X. */
export default async function Image() {
  const fonts = await ogFonts();
  return new ImageResponse(
    <OgCard
      title="Find jobs that are actually still open."
      lines={["Your best match every day, and your CV ready in one click.", "Nigeria, across Africa, the UK and remote."]}
      footer="Free to use · jobs, freelance work and internships"
    />,
    { ...size, fonts },
  );
}
