"use client";

import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Gift, Sparkles, X } from "lucide-react";
import { GIFT_MODELS, type BirthdayWish } from "@/lib/types";

interface ThankYouModalProps {
  wish: BirthdayWish | null;
  onClose: () => void;
  onCelebrate: () => void;
}

export function ThankYouModal({
  wish,
  onClose,
  onCelebrate,
}: ThankYouModalProps) {
  const model = wish
    ? GIFT_MODELS[wish.giftModelIndex] || GIFT_MODELS[0]
    : GIFT_MODELS[0];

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
            initial={{ opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="pastel-panel relative w-full max-w-md rounded-3xl p-7 text-center text-[#2F2A25]"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup ucapan terima kasih"
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-[#2F2A25]/5 text-[#6C655D] hover:bg-[#2F2A25]/10 hover:text-[#2F2A25] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EDF2EA] text-[#668561]">
              <Gift className="h-7 w-7" />
            </div>

            <p className="mt-4 text-xs font-medium text-[#6C655D]">
              Kado Kamu Sudah Tiba di Meja Kue
            </p>
            <h2 className="font-editorial mt-1 text-3xl sm:text-4xl font-semibold text-[#2F2A25] [text-wrap:balance]">
              Terima Kasih Banyak, {wish.senderName}!
            </h2>

            <p className="mt-3 text-sm leading-relaxed text-[#57514A]">
              Ucapan tulus dan{" "}
              <strong className="font-semibold text-[#2F2A25]">
                {model.name}
              </strong>{" "}
              dari kamu sudah langsung terpasang di panggung ulang tahun ke-18
              Dhitya. Semoga kebaikan dan doa hangatmu berbalik berkali lipat ke
              hidupmu ya!
            </p>

            <div className="mt-5 rounded-2xl border border-[#2F2A25]/10 bg-[#F5F0E6] p-4 text-left">
              <div className="flex items-center gap-2 text-xs text-[#6C655D]">
                <span>{wish.emoji}</span>
                <span>Pesanmu untuk Dhitya</span>
              </div>
              <p className="mt-1.5 text-sm italic text-[#2F2A25] leading-relaxed">
                &ldquo;{wish.message}&rdquo;
              </p>
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-full bg-[#668561] px-5 py-3 text-xs font-semibold text-[#FCF9F2] hover:bg-[#53704E] transition-colors"
              >
                Lihat Kado di Panggung
              </button>
              <button
                type="button"
                onClick={() => {
                  onCelebrate();
                  onClose();
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-[#C48B59]/40 bg-[#FAF1E6] px-5 py-3 text-xs font-semibold text-[#945D2F] hover:bg-[#F3E3CF] transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Luncurkan Kembang Api</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
