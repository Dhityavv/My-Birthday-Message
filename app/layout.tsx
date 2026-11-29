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

function resolveMetadataBase(): URL | undefined {
  const raw = process.env.APP_URL?.trim();
  if (!raw || raw === "MY_APP_URL") return undefined;
  try {
    return new URL(raw);
  } catch {
    return undefined;
  }
}

const SHARE_TITLE = "Yuk Kirim Ucapan & Kado untuk Dhitya!";
const SHARE_DESCRIPTION =
  "Mampir ke meja kue ulang tahun Dhitya, tulis ucapan hangatmu tanpa login, dan taruh kado 3D lucumu di sini.";

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  title: "Dhitya — Chapter 18 | 30 November",
  description:
    "Perayaan ulang tahun ke-18 Dhitya dalam ruang 3D pastel hangat dengan narator chibi interaktif, 10 model kado real-time, notifikasi langsung, statistik kumulatif, dan studio lagu kustom.",
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: "Ucapan & Kado untuk Dhitya",
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
    images: [
      {
        url: "/og-share-card.jpg",
        width: 1408,
        height: 768,
        alt: "Yuk Kirim Ucapan untuk Dhitya — Taruh kado 3D lucumu di meja kue ini",
        type: "image/jpeg",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
    images: ["/og-share-card.jpg"],
  },
};

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Ucapan & Kado Ulang Tahun untuk Dhitya",
  applicationCategory: "LifestyleApplication",
  operatingSystem: "All",
  inLanguage: "id",
  description: SHARE_DESCRIPTION,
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
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
        />
        {children}
      </body>
    </html>
  );
}
