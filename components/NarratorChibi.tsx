"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import { Heart, MessageCircle, Sparkles, X } from "lucide-react";
import type { BirthdayWish, NarratorMood } from "@/lib/types";
import { birthdayAudio } from "@/lib/audio";

import patSprite from "@/src/assets/images/chibi_narrator_pat_1795980568181.jpg";
import excitedSprite from "@/src/assets/images/chibi_narrator_excited_1795980569321.jpg";
import guideSprite from "@/src/assets/images/chibi_narrator_guide_1795980568115.jpg";

interface NarratorChibiProps {
  giftCount: number;
  latestIncomingWish: BirthdayWish | null;
  onOpenWriteWish: () => void;
}

const PAT_LINES = [
  "Hehe geli tau~ makasih sudah pat-pat aku!",
  "Enak banget dielus... rasanya hangat deh!",
  "Nyaa~ makasih orang baik, jangan lupa kasih ucapan buat Dhitya ya!",
  "Uwu~ kalau di-pat gini aku jadi makin semangat jaga kue!",
  "Hehe makasihh~ kamu boleh pat-pat lagi kok!",
];

const GUIDE_LINES = [
  "Hai! Kamu bisa kasih ucapan selamat ulang tahun buat Dhitya, nanti kadomu langsung muncul di meja kue ini lho~",
  "Psst~ kamu juga bisa tiup lilinnya, pecahkan balon, atau klik langit untuk meluncurkan kembang api!",
];

interface FloatingHeart {
  id: number;
  x: number;
  delay: number;
}

export function NarratorChibi({
  giftCount,
  latestIncomingWish,
  onOpenWriteWish,
}: NarratorChibiProps) {
  const [mood, setMood] = useState<NarratorMood>("guide");
  const [speech, setSpeech] = useState<string>(GUIDE_LINES[0]);
  const [bubbleOpen, setBubbleOpen] = useState<boolean>(true);
  const [patCount, setPatCount] = useState<number>(0);
  const [patBounceKey, setPatBounceKey] = useState<number>(0);
  const [floatingHearts, setFloatingHearts] = useState<FloatingHeart[]>([]);

  const giftCountRef = useRef(giftCount);
  const lastInteractionRef = useRef<number>(0);
  const tickCountRef = useRef<number>(0);
  const patResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    giftCountRef.current = giftCount;
  }, [giftCount]);

  // Immediate cheerful reaction when a new real-time gift arrives
  useEffect(() => {
    if (!latestIncomingWish) return;
    const timer = setTimeout(() => {
      lastInteractionRef.current = Date.now();
      setMood("excited");
      setBubbleOpen(true);
      setSpeech(
        `Wahh ada kado baru dari ${latestIncomingWish.senderName}! Sekarang sudah terkumpul ${giftCountRef.current} kado, makasihh banyak!`
      );
    }, 0);
    return () => clearTimeout(timer);
  }, [latestIncomingWish]);

  // 10-second live gift awareness narrator loop
  useEffect(() => {
    const interval = setInterval(() => {
      // Skip overwriting right after user just patted (give 4s breathing room)
      if (Date.now() - lastInteractionRef.current < 4200) {
        return;
      }

      tickCountRef.current += 1;
      const count = giftCountRef.current;
      setBubbleOpen(true);

      if (count === 0) {
        setMood("sleepy");
        if (tickCountRef.current % 3 === 0) {
          setSpeech(
            "Sangat sepi di sini... yuk jadi yang pertama kirim ucapan & taruh kado buat Dhitya!"
          );
        } else {
          setSpeech("Sangat sepi di sini...");
        }
      } else if (count === 1) {
        setMood("excited");
        if (tickCountRef.current % 3 === 0) {
          setSpeech(
            "Wahh ada 1 kado, makasihh! Klik kadonya buat baca ucapannya ya~"
          );
        } else {
          setSpeech("Wahh ada 1 kado, makasihh!");
        }
      } else {
        setMood("excited");
        if (tickCountRef.current % 3 === 0) {
          setSpeech(
            `Wahh sudah ada ${count} kado di meja Dhitya, makasihh banyak semuanya! Kamu juga bisa klik tiap kado untuk membukanya.`
          );
        } else {
          setSpeech(`Wahh ada ${count} kado, makasihh banyak!`);
        }
      }
    }, 10000);

    return () => clearInterval(interval);
  }, []);

  // Gentle guide follow-up 4.5s after initial mount (before first 10s check)
  useEffect(() => {
    const t = setTimeout(() => {
      if (Date.now() - lastInteractionRef.current < 3500) return;
      if (giftCountRef.current === 0) {
        setMood("guide");
        setSpeech(GUIDE_LINES[1]);
      }
    }, 4500);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    return () => {
      if (patResetTimerRef.current) clearTimeout(patResetTimerRef.current);
    };
  }, []);

  const handlePatPat = useCallback(() => {
    lastInteractionRef.current = Date.now();
    birthdayAudio.sfxPatPat();

    setPatCount((prev) => {
      const next = prev + 1;
      setSpeech(PAT_LINES[(next - 1) % PAT_LINES.length]);
      return next;
    });
    setMood("pat");
    setBubbleOpen(true);
    setPatBounceKey((k) => k + 1);

    // Spawn 3 floating pastel hearts
    const baseId = Date.now();
    const newHearts: FloatingHeart[] = [
      { id: baseId + 1, x: -24, delay: 0 },
      { id: baseId + 2, x: 4, delay: 0.08 },
      { id: baseId + 3, x: 26, delay: 0.14 },
    ];
    setFloatingHearts((prev) => [...prev.slice(-6), ...newHearts]);
    setTimeout(() => {
      setFloatingHearts((prev) =>
        prev.filter((h) => !newHearts.some((nh) => nh.id === h.id))
      );
    }, 1150);

    if (patResetTimerRef.current) clearTimeout(patResetTimerRef.current);
    patResetTimerRef.current = setTimeout(() => {
      setMood(giftCountRef.current === 0 ? "sleepy" : "excited");
    }, 3600);
  }, []);

  return (
    <div className="fixed bottom-24 left-3 sm:bottom-6 sm:left-5 z-20 flex flex-col items-start pointer-events-none max-w-[232px] sm:max-w-[295px]">
      {/* Speech Bubble */}
      <AnimatePresence mode="wait">
        {bubbleOpen && (
          <motion.div
            key={speech}
            initial={{ opacity: 0, y: 10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto relative mb-2 rounded-2xl pastel-surface px-3.5 py-2.5 sm:px-4 sm:py-3 text-[#2F2A25]"
          >
            <button
              type="button"
              onClick={() => setBubbleOpen(false)}
              aria-label="Sembunyikan balon bicara narator"
              className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full text-[#6C655D] hover:bg-[#2F2A25]/5 hover:text-[#2F2A25] transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>

            <div className="pr-5 text-[11.5px] sm:text-[13px] leading-relaxed text-[#2F2A25]">
              {speech}
            </div>

            <div className="mt-1.5 sm:mt-2 flex items-center justify-between gap-2 border-t border-[#2F2A25]/8 pt-1.5 sm:pt-2">
              <button
                type="button"
                onClick={onOpenWriteWish}
                className="text-[11px] sm:text-[11.5px] font-semibold text-[#53704E] hover:text-[#3A5236] transition-colors whitespace-nowrap"
              >
                Tulis ucapan →
              </button>
              <span className="text-[10px] sm:text-[10.5px] text-[#8A8279] whitespace-nowrap">
                Klik untuk pat-pat
              </span>
            </div>

            {/* Bubble tail */}
            <div
              aria-hidden="true"
              className="absolute -bottom-1.5 left-8 h-3 w-3 rotate-45 border-b border-r border-[#2F2A25]/10 bg-[#FCF9F2]"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Clickable Chibi Character Avatar */}
      <div className="relative pointer-events-auto flex items-end gap-2">
        {/* Floating Pat-Pat Hearts */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2"
        >
          <AnimatePresence>
            {floatingHearts.map((heart) => (
              <motion.div
                key={heart.id}
                initial={{ opacity: 0, y: 8, x: heart.x, scale: 0.5 }}
                animate={{ opacity: [0, 1, 0], y: -38, x: heart.x, scale: 1.05 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.95, delay: heart.delay, ease: "easeOut" }}
                className="absolute text-[#C48B59]"
              >
                <Heart className="h-4 w-4 fill-[#E2A99A] text-[#C48B59]" />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        <motion.button
          key={patBounceKey}
          type="button"
          onClick={handlePatPat}
          initial={patBounceKey > 0 ? { scale: 1 } : false}
          animate={
            patBounceKey > 0
              ? { scale: [1, 1.12, 0.93, 1.04, 1], y: [0, -4, 2, 0] }
              : { y: [0, -3, 0] }
          }
          transition={
            patBounceKey > 0
              ? { duration: 0.45, ease: "easeOut" }
              : { duration: 3.4, repeat: Infinity, ease: "easeInOut" }
          }
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.94 }}
          title="Klik untuk pat-pat narator"
          aria-label="Karakter narator chibi — klik untuk mengelus kepala (pat-pat)"
          className="group relative h-[72px] w-[72px] sm:h-[100px] sm:w-[100px] overflow-hidden rounded-[22px] sm:rounded-[28px] border border-[#2F2A25]/12 bg-white shadow-[0_10px_24px_rgba(47,42,37,0.12)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#668561]"
        >
          {mood === "sleepy" && (
            <Image
              src="/assets/aistudio/images_a2e5f9ab.jpg"
              alt="Narator chibi sedang mengantuk menunggu kado"
              fill
              sizes="104px"
              referrerPolicy="no-referrer"
              className="object-cover p-1"
            />
          )}
          {mood === "pat" && (
            <Image
              src={patSprite}
              alt="Narator chibi senang saat di-pat"
              fill
              sizes="104px"
              referrerPolicy="no-referrer"
              className="object-cover"
            />
          )}
          {mood === "excited" && (
            <Image
              src={excitedSprite}
              alt="Narator chibi ceria memeluk kado ulang tahun"
              fill
              sizes="104px"
              referrerPolicy="no-referrer"
              className="object-cover"
            />
          )}
          {mood === "guide" && (
            <Image
              src={guideSprite}
              alt="Narator chibi menyapa ramah pengunjung"
              fill
              sizes="104px"
              referrerPolicy="no-referrer"
              className="object-cover"
            />
          )}

          {/* Subtle corner sparkle on hover */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#FAF7F0]/90 text-[#668561] opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
          >
            <Sparkles className="h-3.5 w-3.5" />
          </span>
        </motion.button>

        {/* Quiet toggle if speech bubble was closed */}
        {!bubbleOpen && (
          <button
            type="button"
            onClick={() => setBubbleOpen(true)}
            aria-label="Tampilkan pesan narator"
            className="pastel-surface mb-1 flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[#2F2A25] hover:bg-white transition-colors"
          >
            <MessageCircle className="h-3.5 w-3.5 text-[#668561]" />
            <span>Sapa</span>
          </button>
        )}

        {patCount > 0 && bubbleOpen && (
          <span className="mb-1 text-[11px] font-mono-tabular text-[#6C655D]">
            {patCount}× pat
          </span>
        )}
      </div>
    </div>
  );
}
