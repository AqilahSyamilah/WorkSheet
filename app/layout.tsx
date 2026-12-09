import type { Metadata } from "next";
import "./globals.css";
import "./notes.css";

export const metadata: Metadata = {
  title: "Worksheet",
  description: "A private work log for your day-to-day updates.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
