import type { Metadata, Viewport } from "next";
import { Fraunces, Outfit } from "next/font/google";
import { RateAlertPoller } from "@/components/rate-alert-poller";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LYD ⇄ SDG Rates",
  description:
    "Live Libya parallel-market dollar rate crossed with the Binance P2P USDT sell price in Sudanese pounds.",
  appleWebApp: {
    capable: true,
    title: "LYD SDG",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3efe6" },
    { media: "(prefers-color-scheme: dark)", color: "#12110e" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" dir="ltr" className={`${outfit.variable} ${fraunces.variable}`}>
      <body className="min-h-dvh bg-bg font-sans text-ink antialiased">
        <RateAlertPoller />
        {children}
      </body>
    </html>
  );
}
