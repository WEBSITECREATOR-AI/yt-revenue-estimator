import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "YouTube Monthly Revenue Estimator (Independent)",
  description:
    "Independent, source-backed YouTube monthly revenue estimator with LOW / MID / HIGH ranges, date-aware YPP rules, and transparent formulas.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
