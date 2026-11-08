import type { Metadata } from "next";
import "./globals.css";
import "./readability.css";
export const metadata: Metadata = {
  title: "ConnectedMind — Your world, in context",
  description: "A private, permission-based network for personal AI context.",
  robots: { index: false, follow: false },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
