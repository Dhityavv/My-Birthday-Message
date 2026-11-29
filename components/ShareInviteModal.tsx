"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  Copy,
  Link as LinkIcon,
  MessageCircle,
  RotateCcw,
  Share2,
  X,
} from "lucide-react";

interface ShareInviteModalProps {
  open: boolean;
  variant: "guest" | "owner";
  onClose: () => void;
}

const DEFAULT_MESSAGES: Record<"guest" | "owner", string> = {
  owner:
    "Haii semuanya! 🎂 Aku bikin web ulang tahun interaktif nih, yuk mampir kirim ucapan & taruh kado 3D lucu di meja kue aku 🎁✨ Tinggal klik link di bawah ini, nggak perlu login kok, makasihh!",
  guest:
    "Haii! 🎂 Yuk ikut kirim ucapan ulang tahun & taruh kado 3D lucu buat Dhitya di sini 🎁✨ Tinggal klik link di bawah ini langsung masuk ke meja kuenya, nggak perlu login kok!",
};

export function ShareInviteModal({
  open,
  variant,
  onClose,
}: ShareInviteModalProps) {
  const defaultMsg = DEFAULT_MESSAGES[variant];
  const [customMessage, setCustomMessage] = useState(defaultMsg);
  const [shareUrl, setShareUrl] = useState("");
  const [copiedMode, setCopiedMode] = useState<"full" | "link" | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);

  // Resolve clean homepage URL (always root "/", never "/dashboard") on client
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      if (typeof window !== "undefined") {
        setShareUrl(`${window.location.origin}/`);
        setCanNativeShare(
          typeof navigator !== "undefined" && "share" in navigator
        );
      }
      setCopiedMode(null);
    }, 0);
    return () => clearTimeout(timer);
  }, [open]);

  const fullWhatsAppText = useMemo(() => {
    const trimmed = customMessage.trim();
    if (!shareUrl) return trimmed;
    return trimmed ? `${trimmed}\n\n${shareUrl}` : shareUrl;
  }, [customMessage, shareUrl]);

  const whatsappHref = useMemo(() => {
    return `https://wa.me/?text=${encodeURIComponent(fullWhatsAppText)}`;
  }, [fullWhatsAppText]);

  const displayHost = useMemo(() => {
    if (!shareUrl) return "halaman-ulang-tahun-dhitya";
    try {
      return new URL(shareUrl).host;
    } catch {
      return shareUrl;
    }
  }, [shareUrl]);

  async function handleCopy(mode: "full" | "link") {
    const textToCopy = mode === "full" ? fullWhatsAppText : shareUrl;
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedMode(mode);
      setTimeout(() => setCopiedMode(null), 2400);
    } catch {
      // Clipboard fallback ignored gracefully
    }
  }

  async function handleNativeShare() {
    if (typeof navigator === "undefined" || !("share" in navigator)) return;
    try {
      await navigator.share({
        title: "Yuk Kirim Ucapan & Kado untuk Dhitya!",
        text: customMessage.trim(),
        url: shareUrl,
      });
    } catch {
      // User cancelled native share sheet
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2F2A25]/35 p-3 sm:p-5"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="pastel-panel flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl text-[#2F2A25]"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#2F2A25]/10 bg-[#FAF7F0] px-5 py-4 sm:px-6">
              <div>
                <p className="text-[11px] font-semibold text-[#53704E]">
                  Kartu Undangan WhatsApp &amp; Media Sosial
                </p>
                <h2 className="font-editorial mt-0.5 text-2xl sm:text-3xl font-semibold leading-tight text-[#2F2A25]">
                  Bagikan Halaman Ucapan
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup jendela bagikan"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2F2A25]/5 text-[#2F2A25] hover:bg-[#2F2A25]/10 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="pastel-scroll flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
              {/* WhatsApp Rich Card Visual Preview */}
              <div>
                <p className="mb-1.5 text-[11.5px] font-semibold text-[#6C655D]">
                  Pratinjau Kartu Saat Dikirim ke WhatsApp
                </p>
                <div className="overflow-hidden rounded-2xl border border-[#2F2A25]/12 bg-white shadow-[0_8px_22px_rgba(47,42,37,0.06)]">
                  <div className="relative aspect-[16/9] w-full bg-[#FAF7F0]">
                    <Image
                      src="/og-share-card.jpg"
                      alt="Yuk Kirim Ucapan untuk Dhitya — Taruh kado 3D lucumu di meja kue ini"
                      fill
                      sizes="(max-width: 640px) 92vw, 480px"
                      referrerPolicy="no-referrer"
                      className="object-cover"
                    />
                  </div>
                  <div className="border-t border-[#2F2A25]/8 bg-[#F5F0E6]/70 px-3.5 py-2.5">
                    <p className="text-xs font-semibold text-[#2F2A25]">
                      Yuk Kirim Ucapan &amp; Kado untuk Dhitya!
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[#6C655D]">
                      Mampir ke meja kue ulang tahun Dhitya, tulis ucapan
                      hangatmu tanpa login, dan taruh kado 3D lucumu di sini.
                    </p>
                    <p className="mt-1 truncate font-mono-tabular text-[10.5px] text-[#53704E]">
                      {displayHost}
                    </p>
                  </div>
                </div>
              </div>

              {/* Editable Invitation Message */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="wa-share-message"
                    className="text-xs font-semibold text-[#4E4840]"
                  >
                    Teks Pesan Ajakan
                  </label>
                  {customMessage !== defaultMsg && (
                    <button
                      type="button"
                      onClick={() => setCustomMessage(defaultMsg)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#53704E] hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset teks</span>
                    </button>
                  )}
                </div>
                <textarea
                  id="wa-share-message"
                  rows={3}
                  maxLength={320}
                  value={customMessage}
                  onChange={(e) => setCustomMessage(e.target.value)}
                  className="w-full resize-none rounded-xl border border-[#2F2A25]/15 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-[#2F2A25] focus:border-[#668561] focus:outline-none"
                />
              </div>

              {/* Primary 1-Click WhatsApp Share CTA */}
              <div className="space-y-2">
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-[#668561] px-5 py-3 text-sm font-semibold text-[#FCF9F2] shadow-sm hover:bg-[#53704E] transition-colors"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>Bagikan ke WhatsApp (Sekali Klik)</span>
                </a>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy("full")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#2F2A25]/14 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#2F2A25] hover:border-[#668561] transition-colors"
                  >
                    {copiedMode === "full" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#53704E]" />
                        <span>Pesan Tersalin!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-[#6C655D]" />
                        <span>Salin Pesan + Link</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopy("link")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#2F2A25]/14 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#2F2A25] hover:border-[#668561] transition-colors"
                  >
                    {copiedMode === "link" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#53704E]" />
                        <span>Link Tersalin!</span>
                      </>
                    ) : (
                      <>
                        <LinkIcon className="h-3.5 w-3.5 text-[#6C655D]" />
                        <span>Salin Link Saja</span>
                      </>
                    )}
                  </button>
                </div>

                {canNativeShare && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="flex w-full items-center justify-center gap-1.5 rounded-full bg-[#C48B59]/15 px-4 py-2 text-xs font-semibold text-[#8A5628] hover:bg-[#C48B59]/25 transition-colors"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Bagikan ke Aplikasi Lain (IG / Telegram)</span>
                  </button>
                )}
              </div>

              <p className="rounded-xl bg-[#F5F0E6]/80 px-3.5 py-2.5 text-[11px] leading-relaxed text-[#6C655D]">
                <strong className="font-semibold text-[#2F2A25]">
                  Tip WhatsApp:
                </strong>{" "}
                Saat chat WhatsApp terbuka, tunggu 1–2 detik sampai gambar kartu
                chibi muncul di atas kolom ketik lalu tekan kirim. Pastikan
                membagikan dari link publik (Shared URL) agar pratinjau
                gambarnya otomatis tampil di HP temanmu.
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
