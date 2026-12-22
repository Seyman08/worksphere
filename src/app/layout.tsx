import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import { RegisterServiceWorker } from "@/components/pwa/register-sw";
import { Splash } from "@/components/pwa/splash";
import "@fontsource-variable/nunito";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Worksphere", template: "%s · Worksphere" },
  description: "One workspace to find, pursue and manage every kind of work.",
  applicationName: "Worksphere",
  appleWebApp: { capable: true, title: "Worksphere", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef3ff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1024" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The intro screen sets a flag on <html> before the app starts.
    <html lang="en-GB" suppressHydrationWarning>
      <body>
        <Splash />
        <Providers>{children}</Providers>
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
