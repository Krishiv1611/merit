import type { Metadata } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import "./globals.css";

const face = Bricolage_Grotesque({ subsets: ["latin"], variable: "--face" });

export const metadata: Metadata = {
  title: "Merit",
  description: "Services prove themselves on an answer you already know, and a tested backup steps in when one fails.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={face.variable}>
      <body>{children}</body>
    </html>
  );
}
