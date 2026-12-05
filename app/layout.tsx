import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import ThemeSync from "@/components/ThemeSync";
import Toaster from "@/components/Toaster";
import ConfirmDialogHost from "@/components/ConfirmDialogHost";
import { THEME_DARK, THEME_LIGHT, THEME_SCRIPT } from "@/lib/themeShared";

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
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: THEME_DARK },
    { media: "(prefers-color-scheme: light)", color: THEME_LIGHT },
  ],
  // Preenche a tela até a borda (notch/barra de gestos do iPhone) e expõe
  // env(safe-area-inset-*), usado pelas barras fixas para não ficar sob o sistema.
  viewportFit: "cover",
  // Teclado encolhe o layout (Android) em vez de só sobrepor — mesmo comportamento do iOS.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className={`${geistSans.variable} min-h-screen`}>
        <ThemeSync />
        {children}
        <Toaster />
        <ConfirmDialogHost />
      </body>
    </html>
  );
}
