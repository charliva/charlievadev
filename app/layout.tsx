import type { Metadata } from "next";
import { Inter } from "next/font/google";

import { siteUrl } from "./_content/site";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Charlie", template: "%s · Charlie" },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`scroll-smooth bg-violet-400 text-white font-sans ${inter.variable}`}>
      <body>
        <main>{children}</main>
      </body>
    </html>
  );
}
