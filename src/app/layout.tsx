import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Worksphere", template: "%s · Worksphere" },
  description: "One workspace to find, pursue and manage every kind of work.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#2f5fd6" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
