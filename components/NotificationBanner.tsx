"use client";

import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, Gift, X } from "lucide-react";
import { GIFT_MODELS, type BirthdayWish } from "@/lib/types";

interface NotificationBannerProps {
  notificationWish: BirthdayWish | null;
  statusMessage: string | null;
  onInspectWish: (wish: BirthdayWish) => void;
  onDismiss: () => void;
}

export function NotificationBanner({
  notificationWish,
  statusMessage,
  onInspectWish,
  onDismiss,
}: NotificationBannerProps) {
  return (
    <div className="pointer-events-none fixed left-1/2 top-20 z-30 flex w-[92%] max-w-md -translate-x-1/2 flex-col items-center gap-2">
      <AnimatePresence>
        {notificationWish && (
          <motion.div
            key={`notif-${notificationWish.id}`}
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="pastel-panel pointer-events-auto flex w-full items-center gap-3 rounded-2xl border border-[#668561]/35 px-4 py-3 text-[#2F2A25]"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EDF2EA] text-[#53704E]">
              <Gift className="h-5 w-5" />
            </div>

            <button
              type="button"
              onClick={() => onInspectWish(notificationWish)}
              className="min-w-0 flex-1 text-left"
            >
              <p className="text-[11px] font-semibold text-[#53704E]">
                Kado Baru Masuk Real-Time
              </p>
              <p className="truncate text-sm font-semibold text-[#2F2A25]">
                {notificationWish.senderName} mengirim{" "}
                {GIFT_MODELS[notificationWish.giftModelIndex]?.shortName ||
                  "kado"}
              </p>
            </button>

            <button
              type="button"
              onClick={onDismiss}
              aria-label="Tutup notifikasi"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#6C655D] hover:bg-[#2F2A25]/8"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        )}

        {!notificationWish && statusMessage && (
          <motion.div
            key={`status-${statusMessage}`}
            initial={{ opacity: 0, y: -10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="pastel-surface pointer-events-auto flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium text-[#2F2A25]"
          >
            <Bell className="h-3.5 w-3.5 text-[#C48B59]" />
            <span>{statusMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
