"use client";

import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Heart, X } from "lucide-react";
import {
  GIFT_MODELS,
  formatIndonesianDateTime,
  type BirthdayWish,
} from "@/lib/types";
import { incrementWishLike } from "@/lib/firebase";

interface GiftDetailModalProps {
  wish: BirthdayWish | null;
  liked: boolean;
  onMarkLiked: (id: string) => void;
  onLikeFailed?: (id: string) => void;
  onClose: () => void;
}

export function GiftDetailModal({
  wish,
  liked,
  onMarkLiked,
  onLikeFailed,
  onClose,
}: GiftDetailModalProps) {
  const model = wish
    ? GIFT_MODELS[wish.giftModelIndex] || GIFT_MODELS[0]
    : GIFT_MODELS[0];

  async function handleLike() {
    if (!wish || liked) return;
    onMarkLiked(wish.id);
    try {
      await incrementWishLike(wish.id);
    } catch {
      onLikeFailed?.(wish.id);
    }
  }

  return (
    <AnimatePresence>
      {wish && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2F2A25]/30 p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="pastel-panel relative w-full max-w-md rounded-3xl p-6 sm:p-7 text-[#2F2A25]"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup detail kado"
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-[#2F2A25]/5 text-[#6C655D] hover:bg-[#2F2A25]/10 hover:text-[#2F2A25] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-3 pr-8">
              <div
                className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-black/10 text-xl"
                style={{ backgroundColor: model.boxHex }}
              >
                <span>{wish.emoji}</span>
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#6C655D]">
                  {model.name}
                </p>
                <h3 className="font-editorial truncate text-2xl sm:text-3xl font-semibold text-[#2F2A25]">
                  Dari {wish.senderName}
                </h3>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#6C655D]">
              {wish.relation && (
                <>
                  <span>{wish.relation}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="font-mono-tabular">
                {formatIndonesianDateTime(wish.createdAtMs)}
              </span>
            </div>

            <div className="mt-5 rounded-2xl border border-[#2F2A25]/10 bg-white p-5">
              <p className="text-[15px] leading-relaxed text-[#2F2A25] whitespace-pre-wrap break-words">
                {wish.message}
              </p>
              {wish.adminReply && (
                <div className="mt-4 rounded-xl border border-[#668561]/25 bg-[#EDF2EA]/60 px-4 py-3">
                  <p className="text-[11px] font-semibold text-[#53704E]">
                    Balasan dari Dhitya
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[#2F2A25] whitespace-pre-wrap break-words">
                    {wish.adminReply}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-5 flex items-center justify-between gap-3">
              <motion.button
                type="button"
                onClick={handleLike}
                disabled={liked}
                whileTap={!liked ? { scale: 0.94 } : undefined}
                animate={liked ? { scale: [1, 1.08, 1] } : { scale: 1 }}
                transition={{ duration: 0.25 }}
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-colors ${
                  liked
                    ? "border-[#C48B59]/45 bg-[#F7EBE0] text-[#9A5B2C]"
                    : "border-[#2F2A25]/12 bg-[#FAF7F0] text-[#4E4840] hover:border-[#C48B59]/50 hover:text-[#9A5B2C]"
                }`}
              >
                <Heart
                  className={`h-4 w-4 ${
                    liked ? "fill-[#C48B59] text-[#C48B59]" : ""
                  }`}
                />
                <span className="font-mono-tabular">
                  {liked ? "Disukai" : "Sukai Ucapan"} ({wish.likes})
                </span>
              </motion.button>

              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-[#2F2A25] px-5 py-2 text-xs font-semibold text-[#FAF7F0] hover:bg-[#463F38] transition-colors"
              >
                Tutup
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
