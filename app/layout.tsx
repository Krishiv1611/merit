import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--inter" });

export const metadata: Metadata = {
  metadataBase: new URL("https://merit-theta-six.vercel.app"),
  openGraph: { type: "website", siteName: "Merit", images: [{ url: "/preview.png", width: 1200, height: 630, alt: "An email from an agent: your $49 ticket costs ₹45.83. Would you send it?" }] },
  twitter: { card: "summary_large_image" },
  title: "Merit: would you send this email?",
  description: "Your agent can look things up, and can’t send through Produck without you. You read the real message, see where each number comes from, and what OSV and GitHub know about the packages in it. One file, your key stays with you.",
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" }, { media: "(prefers-color-scheme: dark)", color: "#000000" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
