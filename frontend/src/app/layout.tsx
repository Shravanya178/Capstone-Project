import type { Metadata } from "next";
import "@fontsource-variable/mona-sans/wdth.css";
import "@fontsource/atkinson-hyperlegible-mono/400.css";
import "@fontsource/atkinson-hyperlegible-mono/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "OncoSupport: explainable breast cancer decision support",
  description: "Rule-based clinical decision support that reads a pathology report and shows its reasoning.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
