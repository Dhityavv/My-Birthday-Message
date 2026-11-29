import type { Metadata } from "next";
import {
  Cormorant_Garamond,
  Plus_Jakarta_Sans,
  JetBrains_Mono,
} from "next/font/google";
import "./globals.css";

const editorialSerif = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-editorial",
  display: "swap",
});

const bodySans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const monoTabular = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Dhitya — Chapter 18 | 30 November",
  description:
    "Perayaan ulang tahun ke-18 Dhitya dalam ruang 3D pastel hangat dengan narator chibi interaktif, 10 model kado real-time, notifikasi langsung, statistik kumulatif, dan studio lagu kustom.",
  openGraph: {
    title: "Dhitya — Chapter 18 | 30 November",
    description:
      "Perayaan ulang tahun ke-18 Dhitya dalam ruang 3D pastel hangat dengan narator chibi interaktif dan kado real-time.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Dhitya — Chapter 18 | 30 November",
    description:
      "Kirim ucapan dan kado 3D real-time untuk ulang tahun ke-18 Dhitya.",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="id"
      className={`${editorialSerif.variable} ${bodySans.variable} ${monoTabular.variable}`}
    >
      <body className="paper-grain" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
