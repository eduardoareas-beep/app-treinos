import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "Treino — Fichas de treino",
  description: "Monte e acompanhe fichas de treino dos seus clientes.",
  icons: { apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Treino", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0a0b0d",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body className={`${geistSans.variable} min-h-screen`}>{children}</body>
    </html>
  );
}
