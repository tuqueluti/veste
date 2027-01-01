import type { Metadata, Viewport } from "next";
import { Bodoni_Moda, Jost, Lato } from "next/font/google";
import "./globals.css";

const bodoni = Bodoni_Moda({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

const jost = Jost({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-arch",
  display: "swap",
});

const lato = Lato({
  subsets: ["latin"],
  weight: ["300", "400", "700"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Bella Veste • Moda Feminina & Masculina — Gestão e Balcão",
  description:
    "Bella Veste — Moda Feminina & Masculina. Estilo, conforto e elegância no atendimento de balcão, grade de peças, reservas, trocas e fechamento de caixa.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#231815",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${lato.variable} ${bodoni.variable} ${jost.variable}`}>
      <body className="min-h-screen bg-[#F5EFE8] text-[#231815] antialiased">
        {children}
      </body>
    </html>
  );
}
