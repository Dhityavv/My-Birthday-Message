export interface BirthdayWish {
  id: string;
  senderName: string;
  relation: string;
  message: string;
  emoji: string;
  giftModelIndex: number; // 0..9
  likes: number;
  isPublic: boolean;
  createdAtMs: number;
  adminReply?: string | null;
  repliedAtMs?: number | null;
}

export interface GiftModelMeta {
  index: number;
  name: string;
  shortName: string;
  description: string;
  boxHex: string;
  ribbonHex: string;
}

export interface MusicConfig {
  title: string;
  sourceType: "piano" | "upload" | "url";
  audioUrl: string | null;
  updatedAt: string;
}

export type NarratorMood = "sleepy" | "guide" | "pat" | "excited";

export const WISH_EMOJIS = ["🎂", "🎁", "✨", "🌿", "🤍", "🕯️", "🎀", "🥂"] as const;

export const GIFT_MODELS: GiftModelMeta[] = [
  {
    index: 0,
    name: "Kotak Pita Satin Matcha",
    shortName: "Satin Matcha",
    description: "Kotak klasik hijau matcha lembut dengan pita emas satin.",
    boxHex: "#9BB593",
    ribbonHex: "#D4AD6A",
  },
  {
    index: 1,
    name: "Kotak Topi Silinder Vanilla",
    shortName: "Hatbox Vanilla",
    description: "Kotak bundar ala patisserie vanilla dengan pita karamel.",
    boxHex: "#F4ECE0",
    ribbonHex: "#C48B59",
  },
  {
    index: 2,
    name: "Kotak Heksagonal Butik",
    shortName: "Heksagon Butik",
    description: "Kotak segi enam krem hangat dengan aksen bunga pita emas.",
    boxHex: "#E8CFC2",
    ribbonHex: "#B5844A",
  },
  {
    index: 3,
    name: "Kado Susun Dua Tingkat",
    shortName: "Susun 2 Tingkat",
    description: "Dua kotak kado bertumpuk warna sage dan oat bertali karamel.",
    boxHex: "#8AA384",
    ribbonHex: "#C99563",
  },
  {
    index: 4,
    name: "Kotak Kenangan Hati",
    shortName: "Kenangan Hati",
    description: "Kotak berbentuk hati pastel blush dengan lis kuningan halus.",
    boxHex: "#E5B9AD",
    ribbonHex: "#D4AD6A",
  },
  {
    index: 5,
    name: "Parsel Kertas Kraft & Segel Lilin",
    shortName: "Parsel Kraft",
    description: "Bungkusan kertas kraft hangat, tali rami, dan segel lilin sage.",
    boxHex: "#CFA57A",
    ribbonHex: "#668561",
  },
  {
    index: 6,
    name: "Kotak Perhiasan Bintang",
    shortName: "Perhiasan Bintang",
    description: "Kotak beludru pistachio dengan hiasan bintang emas di atasnya.",
    boxHex: "#B5C9AD",
    ribbonHex: "#D6AE66",
  },
  {
    index: 7,
    name: "Kotak Bantal Pita Emas",
    shortName: "Bantal Pita",
    description: "Kotak lengkung elegan krem almond diikat selempang emas.",
    boxHex: "#EFE4D3",
    ribbonHex: "#B88446",
  },
  {
    index: 8,
    name: "Peti Kenangan Kayu & Kuningan",
    shortName: "Peti Kenangan",
    description: "Peti mini warna karamel hangat dengan kunci kuningan klasik.",
    boxHex: "#B4835A",
    ribbonHex: "#D8B36F",
  },
  {
    index: 9,
    name: "Kotak Buket Bunga Pastel",
    shortName: "Buket Pastel",
    description: "Kotak sage bermahkota rangkaian bunga pastel krem dan persik.",
    boxHex: "#96AE8E",
    ribbonHex: "#E8C3B3",
  },
];

export function formatIndonesianDateTime(ms: number): string {
  if (!ms) return "Baru saja";
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ms));
  } catch {
    return "Baru saja";
  }
}

export function formatRelativeTimeId(ms: number): string {
  if (!ms) return "Baru saja";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 45) return "Baru saja";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  return formatIndonesianDateTime(ms);
}
