import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import "@fontsource-variable/noto-sans";
import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "VideoFactory Studio",
  description: "Τοπική παραγωγή faceless βίντεο, σκηνή προς σκηνή.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="el">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
