import type { Metadata, Viewport } from "next";
import { Noto_Sans, Noto_Sans_Gujarati } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { business } from "@/config/business";
import { publicEnv } from "@/lib/env";

// Only the Latin file is preloaded. Devanagari and Gujarati files are still declared
// (unicode-range), so phones download them only when that script is actually on screen,
// and catalog exports wait for them (see ensureCanvasFonts).
const noto = Noto_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-noto", display: "swap" });
const notoGu = Noto_Sans_Gujarati({ subsets: ["gujarati"], weight: ["400", "600", "700"], variable: "--font-noto-gu", display: "swap", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.siteUrl),
  title: { default: `${business.appName} — Catalog photos & WhatsApp reels for textile sellers`, template: `%s · ${business.appName}` },
  description: business.tagline,
  manifest: "/manifest.json",
  applicationName: business.appName,
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "VastrAI" },
  icons: {
    icon: [{ url: "/favicon.png", type: "image/png" }, { url: "/icons/icon-192.png", sizes: "192x192" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  openGraph: { title: business.appName, description: business.tagline, type: "website" },
};

export const viewport: Viewport = {
  themeColor: "#09090B",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${noto.variable} ${notoGu.variable}`}>
      <body className="min-h-dvh antialiased">
        {children}
        <Toaster theme="dark" position="top-center" richColors closeButton toastOptions={{ style: { background: "#18181B", border: "1px solid #27272A" } }} />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
