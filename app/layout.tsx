import type { Metadata, Viewport } from "next";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "EventPass — tickets for your party, fest or workshop",
  description: "Sell tickets with UPI, send QR passes on WhatsApp, and check guests in at the gate.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0c0b0a" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
