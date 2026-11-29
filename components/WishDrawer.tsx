"use client";

import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Gift,
  Heart,
  Search,
  Send,
  Shuffle,
  X,
} from "lucide-react";
import {
  GIFT_MODELS,
  WISH_EMOJIS,
  formatRelativeTimeId,
  type BirthdayWish,
} from "@/lib/types";
import { createBirthdayWish, incrementWishLike } from "@/lib/firebase";

interface WishDrawerProps {
  open: boolean;
  activeTab: "all" | "write";
  onTabChange: (tab: "all" | "write") => void;
  wishes: BirthdayWish[];
  likedIds: Set<string>;
  onMarkLiked: (id: string) => void;
  onLikeFailed?: (id: string) => void;
  onClose: () => void;
  onWishSubmitted: (wish: BirthdayWish) => void;
  onFocusGiftInScene: (wish: BirthdayWish) => void;
}

export function WishDrawer({
  open,
  activeTab: tab,
  onTabChange: setTab,
  wishes,
  likedIds,
  onMarkLiked,
  onLikeFailed,
  onClose,
  onWishSubmitted,
  onFocusGiftInScene,
}: WishDrawerProps) {
  const [search, setSearch] = useState("");

  // Form states
  const [senderName, setSenderName] = useState("");
  const [relation, setRelation] = useState("");
  const [message, setMessage] = useState("");
  const [selectedEmoji, setSelectedEmoji] = useState<string>(WISH_EMOJIS[0]);
  const [selectedGiftIdx, setSelectedGiftIdx] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState("");

  const filteredWishes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return wishes;
    return wishes.filter(
      (w) =>
        w.senderName.toLowerCase().includes(q) ||
        w.relation.toLowerCase().includes(q) ||
        w.message.toLowerCase().includes(q) ||
        GIFT_MODELS[w.giftModelIndex]?.name.toLowerCase().includes(q)
    );
  }, [wishes, search]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = senderName.trim();
    const cleanMessage = message.trim();
    if (!cleanName || !cleanMessage) {
      setErrorText("Mohon isi nama kamu dan ucapan hangat untuk Dhitya ya.");
      return;
    }

    setSubmitting(true);
    setErrorText("");

    try {
      const created = await createBirthdayWish({
        senderName: cleanName,
        relation: relation.trim(),
        message: cleanMessage,
        emoji: selectedEmoji,
        giftModelIndex: selectedGiftIdx,
      });

      setSenderName("");
      setRelation("");
      setMessage("");
      setSelectedGiftIdx((prev) => (prev + 1) % GIFT_MODELS.length);
      onWishSubmitted(created);
    } catch {
      setErrorText(
        "Ucapan belum berhasil terkirim. Periksa koneksi internet lalu coba lagi ya."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLike(wishId: string) {
    if (likedIds.has(wishId)) return;
    onMarkLiked(wishId);
    try {
      await incrementWishLike(wishId);
    } catch {
      onLikeFailed?.(wishId);
    }
  }

  function pickRandomGiftModel() {
    const next = Math.floor(Math.random() * GIFT_MODELS.length);
    setSelectedGiftIdx(next);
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
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#2F2A25]/30 p-3 sm:p-6"
        >
          <motion.aside
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="pastel-panel flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#2F2A25]/10 text-[#2F2A25]"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#2F2A25]/10 px-6 py-5">
              <div>
                <p className="text-xs font-medium text-[#6C655D]">
                  Buku Tamu Real-Time · Tanpa Login
                </p>
                <h2 className="font-editorial mt-0.5 text-3xl font-semibold leading-tight text-[#2F2A25]">
                  Dinding Ucapan &amp; Kado
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup dinding ucapan"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#2F2A25]/5 text-[#2F2A25] hover:bg-[#2F2A25]/10 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Segmented Tab Control */}
            <div className="px-6 pt-4">
              <div className="flex gap-1 rounded-xl bg-[#EFECE2] p-1">
                <button
                  type="button"
                  onClick={() => setTab("all")}
                  className={`flex-1 rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    tab === "all"
                      ? "bg-[#FCF9F2] text-[#2F2A25] shadow-sm"
                      : "text-[#6C655D] hover:text-[#2F2A25]"
                  }`}
                >
                  Semua Ucapan ({wishes.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("write")}
                  className={`flex-1 rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    tab === "write"
                      ? "bg-[#668561] text-[#FCF9F2] shadow-sm"
                      : "text-[#6C655D] hover:text-[#2F2A25]"
                  }`}
                >
                  Tulis Ucapan &amp; Kado
                </button>
              </div>
            </div>

            {/* Tab Content */}
            {tab === "write" ? (
              <div className="pastel-scroll flex-1 overflow-y-auto px-6 py-5">
                <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="sender-name"
                        className="mb-1.5 block text-xs font-semibold text-[#4E4840]"
                      >
                        Nama Kamu *
                      </label>
                      <input
                        id="sender-name"
                        type="text"
                        maxLength={40}
                        value={senderName}
                        onChange={(e) => setSenderName(e.target.value)}
                        placeholder="Misal: Raka / Nadia"
                        className="w-full rounded-xl border border-[#2F2A25]/15 bg-white px-3.5 py-2.5 text-sm text-[#2F2A25] placeholder-[#9E968C] focus:border-[#668561] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="sender-relation"
                        className="mb-1.5 block text-xs font-semibold text-[#4E4840]"
                      >
                        Kenalan Dari (Opsional)
                      </label>
                      <input
                        id="sender-relation"
                        type="text"
                        maxLength={30}
                        value={relation}
                        onChange={(e) => setRelation(e.target.value)}
                        placeholder="Misal: Teman SMA"
                        className="w-full rounded-xl border border-[#2F2A25]/15 bg-white px-3.5 py-2.5 text-sm text-[#2F2A25] placeholder-[#9E968C] focus:border-[#668561] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* 10 3D Gift Model Selector */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#4E4840]">
                        Pilih Model Kado 3D (10 Pilihan)
                      </span>
                      <button
                        type="button"
                        onClick={pickRandomGiftModel}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#53704E] hover:text-[#3A5236] transition-colors"
                      >
                        <Shuffle className="h-3.5 w-3.5" />
                        <span>Acak Kado</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {GIFT_MODELS.map((model) => {
                        const active = selectedGiftIdx === model.index;
                        return (
                          <button
                            key={model.index}
                            type="button"
                            onClick={() => setSelectedGiftIdx(model.index)}
                            className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all ${
                              active
                                ? "border-[#668561] bg-[#EDF2EA]"
                                : "border-[#2F2A25]/10 bg-white/80 hover:border-[#2F2A25]/25"
                            }`}
                          >
                            <span
                              className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-black/10"
                              style={{ backgroundColor: model.boxHex }}
                            >
                              <span
                                className="h-full w-1.5"
                                style={{ backgroundColor: model.ribbonHex }}
                              />
                              <span
                                className="absolute h-1.5 w-full"
                                style={{ backgroundColor: model.ribbonHex }}
                              />
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-semibold text-[#2F2A25]">
                                {model.shortName}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="mt-1.5 text-[11.5px] text-[#6C655D]">
                      {GIFT_MODELS[selectedGiftIdx]?.name}:{" "}
                      {GIFT_MODELS[selectedGiftIdx]?.description}
                    </p>
                  </div>

                  {/* Emoji Picker */}
                  <div>
                    <span className="mb-1.5 block text-xs font-semibold text-[#4E4840]">
                      Tanda Kecil
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {WISH_EMOJIS.map((em) => {
                        const active = selectedEmoji === em;
                        return (
                          <button
                            key={em}
                            type="button"
                            onClick={() => setSelectedEmoji(em)}
                            className={`flex h-10 w-10 items-center justify-center rounded-xl border text-base transition-colors ${
                              active
                                ? "border-[#668561] bg-[#EDF2EA]"
                                : "border-[#2F2A25]/10 bg-white hover:bg-[#F5F0E6]"
                            }`}
                          >
                            {em}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Message */}
                  <div>
                    <label
                      htmlFor="wish-message"
                      className="mb-1.5 block text-xs font-semibold text-[#4E4840]"
                    >
                      Ucapan &amp; Doa untuk Dhitya *
                    </label>
                    <textarea
                      id="wish-message"
                      rows={4}
                      maxLength={300}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Tulis doa hangat, pesan personal, atau harapan terbaik untuk usia ke-18 Dhitya..."
                      className="w-full resize-none rounded-xl border border-[#2F2A25]/15 bg-white px-3.5 py-2.5 text-sm text-[#2F2A25] placeholder-[#9E968C] focus:border-[#668561] focus:outline-none"
                    />
                    <div className="mt-1 flex items-center justify-between text-xs">
                      <span className="font-medium text-[#B24B3F]">
                        {errorText}
                      </span>
                      <span className="font-mono-tabular text-[#8A8279]">
                        {message.length}/300
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex w-full items-center justify-center gap-2 rounded-full bg-[#668561] px-5 py-3 text-sm font-semibold text-[#FCF9F2] hover:bg-[#53704E] disabled:opacity-60 transition-colors"
                  >
                    <Send className="h-4 w-4" />
                    <span>
                      {submitting
                        ? "Meletakkan kado ke meja kue..."
                        : "Kirim Ucapan & Taruh Kado"}
                    </span>
                  </button>
                </form>
              </div>
            ) : (
              <div className="flex flex-1 flex-col overflow-hidden">
                {wishes.length > 0 && (
                  <div className="px-6 pt-4">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A8279]" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Cari nama pengirim atau isi ucapan..."
                        className="w-full rounded-xl border border-[#2F2A25]/12 bg-white py-2 pl-9 pr-3.5 text-xs text-[#2F2A25] placeholder-[#9E968C] focus:border-[#668561] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div className="pastel-scroll flex-1 overflow-y-auto px-6 py-4">
                  {wishes.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#2F2A25]/15 bg-[#F5F0E6]/60 px-6 py-12 text-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EDF2EA] text-[#668561]">
                        <Gift className="h-6 w-6" />
                      </div>
                      <h3 className="font-editorial mt-4 text-2xl font-semibold text-[#2F2A25]">
                        Belum Ada Kado Masuk
                      </h3>
                      <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#6C655D]">
                        Meja ulang tahun Dhitya masih kosong dan asli tanpa
                        ucapan karangan. Jadilah yang pertama menaruh kado 3D di
                        sekitar kue!
                      </p>
                      <button
                        type="button"
                        onClick={() => setTab("write")}
                        className="mt-5 rounded-full bg-[#668561] px-5 py-2.5 text-xs font-semibold text-[#FCF9F2] hover:bg-[#53704E] transition-colors"
                      >
                        Tulis Ucapan Pertama
                      </button>
                    </div>
                  ) : filteredWishes.length === 0 ? (
                    <p className="py-10 text-center text-xs text-[#6C655D]">
                      Tidak ada ucapan yang cocok dengan pencarian &ldquo;{search}&rdquo;.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {filteredWishes.map((w) => {
                        const model =
                          GIFT_MODELS[w.giftModelIndex] || GIFT_MODELS[0];
                        const liked = likedIds.has(w.id);
                        return (
                          <article
                            key={w.id}
                            className="rounded-xl border border-[#2F2A25]/10 bg-white/90 p-2.5 transition-colors hover:border-[#668561]/40"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F5F0E6] text-base">
                                  {w.emoji}
                                </span>
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-semibold text-[#2F2A25]">
                                    {w.senderName}
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[11px] text-[#6C655D]">
                                    {w.relation && (
                                      <>
                                        <span className="truncate">{w.relation}</span>
                                        <span aria-hidden="true">·</span>
                                      </>
                                    )}
                                    <span>{formatRelativeTimeId(w.createdAtMs)}</span>
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleLike(w.id)}
                                disabled={liked}
                                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium font-mono-tabular transition-colors ${
                                  liked
                                    ? "border-[#C48B59]/40 bg-[#F7EBE0] text-[#A26334]"
                                    : "border-[#2F2A25]/10 bg-[#FAF7F0] text-[#6C655D] hover:border-[#C48B59]/40 hover:text-[#A26334]"
                                }`}
                              >
                                <Heart
                                  className={`h-3.5 w-3.5 ${
                                    liked ? "fill-[#C48B59] text-[#C48B59]" : ""
                                  }`}
                                />
                                <span>{w.likes}</span>
                              </button>
                            </div>

                            <p className="mt-1.5 text-[12px] leading-snug text-[#3E3933] whitespace-pre-wrap break-words line-clamp-3">
                              {w.message}
                            </p>
                            {w.adminReply && (
                              <div className="mt-2 rounded-xl border border-[#668561]/25 bg-[#EDF2EA]/60 px-3 py-2 text-[12px] text-[#3F593B]">
                                <span className="font-semibold">Balasan Dhitya:</span>{" "}
                                <span className="whitespace-pre-wrap break-words">
                                  {w.adminReply}
                                </span>
                              </div>
                            )}

                            <div className="mt-3 flex items-center justify-between border-t border-[#2F2A25]/8 pt-2.5 text-[11.5px] text-[#6C655D]">
                              <span className="flex items-center gap-1.5">
                                <span
                                  className="inline-block h-2.5 w-2.5 rounded-sm border border-black/15"
                                  style={{ backgroundColor: model.boxHex }}
                                />
                                <span>{model.name}</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  onFocusGiftInScene(w);
                                  onClose();
                                }}
                                className="font-semibold text-[#53704E] hover:underline whitespace-nowrap"
                              >
                                Lihat di 3D
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="border-t border-[#2F2A25]/10 bg-[#F5F0E6]/80 px-6 py-3 text-center text-[11.5px] text-[#6C655D]">
              Hingga 20 kado 3D terbaru tampil di sekitar kue, dan seluruh
              ucapan tetap tersimpan lengkap di dinding ini.
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
