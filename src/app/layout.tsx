import type { Metadata, Viewport } from "next";
import { Hedvig_Letters_Serif, Manrope } from "next/font/google";
import "./globals.css";

const hedvigSerif = Hedvig_Letters_Serif({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-serif",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Veste • Gestão e Balcão para Loja de Roupas",
  description:
    "Sistema de frente de caixa, grade de moda, reservas, trocas e fechamento de caixa para boutiques.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#630FFF",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${hedvigSerif.variable} ${manrope.variable}`}>
      <body className="min-h-screen bg-[#1C1539] font-sans text-white antialiased selection:bg-[#630FFF] selection:text-white">
        {children}
      </body>
    </html>
  );
}
