"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ChevronDown,
  ChevronUp,
  Flame,
  Gift,
  Music,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  Wind,
} from "lucide-react";
import {
  BirthdayScene3D,
  type BirthdaySceneHandle,
} from "./three/BirthdayScene3D";
import { NarratorChibi } from "./NarratorChibi";
import { WishDrawer } from "./WishDrawer";
import { ThankYouModal } from "./ThankYouModal";
import { GiftDetailModal } from "./GiftDetailModal";
import { NotificationBanner } from "./NotificationBanner";
import { OwnerDashboardModal } from "./OwnerDashboardModal";
import {
  subscribeToPublicWishes,
  testFirestoreConnection,
} from "@/lib/firebase";
import { birthdayAudio } from "@/lib/audio";
import type { BirthdayWish, MusicConfig } from "@/lib/types";

const DEFAULT_MUSIC: MusicConfig = {
  title: "Piano Hangat Chapter 18",
  sourceType: "piano",
  audioUrl: null,
  updatedAt: "",
};

export function BirthdayExperience() {
  const sceneRef = useRef<BirthdaySceneHandle | null>(null);

  // Real-time wishes from Firestore (always starts at 0, zero fictitious entries)
  const [wishes, setWishes] = useState<BirthdayWish[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(() => new Set());
  const [unreadCount, setUnreadCount] = useState(0);

  // Scene & audio UI states
  const [candlesLit, setCandlesLit] = useState(true);
  const [musicConfig, setMusicConfig] = useState<MusicConfig>(DEFAULT_MUSIC);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  // Modals & Drawers
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"all" | "write">("all");
  const [thankYouWish, setThankYouWish] = useState<BirthdayWish | null>(null);
  const [selectedGiftWish, setSelectedGiftWish] =
    useState<BirthdayWish | null>(null);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [dashboardSection, setDashboardSection] = useState<
    "stats" | "history" | "music"
  >("stats");

  // Real-time notifications & narrator trigger
  const [latestIncomingWish, setLatestIncomingWish] =
    useState<BirthdayWish | null>(null);
  const [notifWish, setNotifWish] = useState<BirthdayWish | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [browserNotifEnabled, setBrowserNotifEnabled] = useState(false);

  const notifTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ownSubmittedIdsRef = useRef<Set<string>>(new Set());

  const showQuickStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => {
      setStatusMessage(null);
    }, 3400);
  }, []);

  // Load persisted custom music config from server on mount
  useEffect(() => {
    let active = true;
    fetch("/api/music")
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg: MusicConfig | null) => {
        if (!active) return;
        if (
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          setBrowserNotifEnabled(true);
        }
        if (cfg && cfg.title) {
          setMusicConfig(cfg);
          birthdayAudio.setConfig(cfg);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Subscribe to real-time Firestore wishes
  useEffect(() => {
    testFirestoreConnection();

    const unsub = subscribeToPublicWishes(
      (allWishes, addedWishes, isFirstLoad) => {
        setWishes(allWishes);

        if (!isFirstLoad && addedWishes.length > 0) {
          const newest = addedWishes[0];
          setLatestIncomingWish(newest);
          setUnreadCount((c) => c + addedWishes.length);

          // Avoid duplicate alert sound if current user just submitted it themselves
          const isSelf = ownSubmittedIdsRef.current.has(newest.id);
          if (!isSelf) {
            birthdayAudio.sfxGiftArrived();
          }

          setNotifWish(newest);
          if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
          notifTimerRef.current = setTimeout(() => {
            setNotifWish(null);
          }, 6000);

          if (
            typeof window !== "undefined" &&
            "Notification" in window &&
            Notification.permission === "granted" &&
            document.hidden
          ) {
            try {
              new Notification("Kado Baru untuk Dhitya!", {
                body: `${newest.senderName}: "${newest.message.slice(0, 90)}"`,
              });
            } catch {
              // ignore browser notification failure
            }
          }
        }
      },
      () => {
        showQuickStatus("Koneksi real-time sedang menyinkronkan ulang...");
      }
    );

    return () => {
      unsub();
      if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      birthdayAudio.stop();
    };
  }, [showQuickStatus]);

  // Smoothly shift 3D framing on desktop when wish drawer opens
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 900) {
      sceneRef.current?.setCameraOffset(drawerOpen ? 1.55 : 0);
    }
  }, [drawerOpen]);

  const handleRequestBrowserNotif = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      showQuickStatus("Browser ini belum mendukung notifikasi desktop.");
      return;
    }
    try {
      const result = await Notification.requestPermission();
      const granted = result === "granted";
      setBrowserNotifEnabled(granted);
      showQuickStatus(
        granted
          ? "Notifikasi kado masuk diaktifkan!"
          : "Izin notifikasi browser belum diaktifkan."
      );
    } catch {
      showQuickStatus("Tidak dapat meminta izin notifikasi di jendela ini.");
    }
  }, [showQuickStatus]);

  const handleToggleMusic = useCallback(async () => {
    const nowPlaying = await birthdayAudio.toggle();
    setMusicPlaying(nowPlaying);
    showQuickStatus(
      nowPlaying
        ? `Memutar: ${musicConfig.title}`
        : "Musik ulang tahun dijeda."
    );
  }, [musicConfig.title, showQuickStatus]);

  const handleMusicUpdated = useCallback((cfg: MusicConfig) => {
    setMusicConfig(cfg);
    birthdayAudio.setConfig(cfg);
  }, []);

  const handleCandlesChange = useCallback(
    (lit: boolean) => {
      setCandlesLit(lit);
      showQuickStatus(
        lit
          ? "Lilin kembali menyala hangat."
          : "Make a wish, Dhitya! Selamat datang di Chapter 18."
      );
    },
    [showQuickStatus]
  );

  const handleWishSubmitted = useCallback((wish: BirthdayWish) => {
    ownSubmittedIdsRef.current.add(wish.id);
    setDrawerOpen(false);
    setThankYouWish(wish);
    birthdayAudio.sfxGiftArrived();
    sceneRef.current?.launchFireworks();
  }, []);

  const handleMarkLiked = useCallback((id: string) => {
    setLikedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const openDrawer = useCallback((tab: "all" | "write") => {
    setDrawerTab(tab);
    setDrawerOpen(true);
  }, []);

  const openDashboard = useCallback((section: "stats" | "history" | "music") => {
    setUnreadCount(0);
    setDashboardSection(section);
    setDashboardOpen(true);
  }, []);

  const handleFocusGift = useCallback((wish: BirthdayWish) => {
    sceneRef.current?.focusGift(wish.id);
    setSelectedGiftWish(wish);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden select-none">
      {/* Full-Viewport 3D Studio Canvas */}
      <BirthdayScene3D
        ref={sceneRef}
        wishes={wishes}
        candlesLit={candlesLit}
        onCandlesChange={handleCandlesChange}
        onSelectGift={(wish) => setSelectedGiftWish(wish)}
        onBalloonPop={() => showQuickStatus("Pop! Konfeti pastel berjatuhan.")}
      />

      {/* Top Navigation Bar (Strict 3-Zone Contract: Wordmark — Links — 1 Primary CTA) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 px-4 py-3.5 sm:px-7 sm:py-4">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-line Editorial Wordmark */}
          <button
            type="button"
            onClick={() => sceneRef.current?.resetCamera()}
            className="pointer-events-auto font-editorial text-xl sm:text-2xl font-semibold tracking-tight text-[#2F2A25] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#668561]"
          >
            Dhitya · Chapter 18
          </button>

          {/* Zone 2: Clean Typography Nav Links */}
          <nav
            aria-label="Navigasi utama"
            className="pointer-events-auto hidden md:flex items-center gap-7 text-sm font-medium text-[#57514A]"
          >
            <button
              type="button"
              onClick={() => openDrawer("all")}
              className="hover:text-[#2F2A25] transition-colors whitespace-nowrap shrink-0"
            >
              Ucapan ({wishes.length})
            </button>
            <button
              type="button"
              onClick={() => openDashboard("stats")}
              className="hover:text-[#2F2A25] transition-colors whitespace-nowrap shrink-0"
            >
              Dashboard{unreadCount > 0 ? ` (${unreadCount} baru)` : ""}
            </button>
            <button
              type="button"
              onClick={() => openDashboard("music")}
              className="hover:text-[#2F2A25] transition-colors whitespace-nowrap shrink-0"
            >
              Studio Lagu
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="pointer-events-auto flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openDrawer("write")}
              className="inline-flex items-center gap-2 rounded-full bg-[#668561] px-4 py-2 text-xs font-semibold text-[#FCF9F2] shadow-sm hover:bg-[#53704E] transition-colors whitespace-nowrap shrink-0"
            >
              <Gift className="h-3.5 w-3.5" />
              <span>Kirim Ucapan</span>
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Hero Masthead (Quiet, Unboxed Metadata — Zero Viewport Obstruction) */}
      <section
        aria-label="Tajuk Perayaan Ulang Tahun"
        className="pointer-events-none fixed left-4 top-16 sm:left-7 sm:top-20 z-10 max-w-xs sm:max-w-sm"
      >
        <p className="text-xs font-medium text-[#6C655D]">
          30 November · Edisi ke-18 ·{" "}
          <span className="font-mono-tabular text-[#53704E]">
            {wishes.length} kado terkumpul
          </span>
        </p>
        <h1 className="font-editorial mt-1 text-3xl sm:text-5xl font-semibold leading-[0.98] tracking-[-0.02em] text-[#2F2A25] [text-wrap:balance]">
          Selamat Ulang Tahun,{" "}
          <span className="italic text-[#A8723E]">Dhitya</span>
        </h1>
        {/* Compact mobile links since nav links hide on small viewports */}
        <div className="pointer-events-auto mt-2.5 flex items-center gap-4 text-xs font-semibold text-[#53704E] md:hidden">
          <button
            type="button"
            onClick={() => openDrawer("all")}
            className="underline-offset-4 hover:underline whitespace-nowrap"
          >
            Ucapan ({wishes.length})
          </button>
          <button
            type="button"
            onClick={() => openDashboard("stats")}
            className="underline-offset-4 hover:underline whitespace-nowrap"
          >
            Dashboard{unreadCount > 0 ? ` (${unreadCount})` : ""}
          </button>
          <button
            type="button"
            onClick={() => openDashboard("music")}
            className="underline-offset-4 hover:underline whitespace-nowrap"
          >
            Lagu
          </button>
        </div>
      </section>

      {/* Real-Time Incoming Gift Notification Banner */}
      <NotificationBanner
        notificationWish={notifWish}
        statusMessage={statusMessage}
        onInspectWish={(wish) => {
          setNotifWish(null);
          handleFocusGift(wish);
        }}
        onDismiss={() => setNotifWish(null)}
      />

      {/* Cute Interactive Chibi Narrator Character (Replaces old hint pill!) */}
      {!dockCollapsed && (
        <NarratorChibi
          giftCount={wishes.length}
          latestIncomingWish={latestIncomingWish}
          onOpenWriteWish={() => openDrawer("write")}
        />
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="pointer-events-none fixed inset-x-0 bottom-3 sm:bottom-5 z-20 flex flex-col items-center px-3">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          aria-label={dockCollapsed ? "Tampilkan kontrol" : "Sembunyikan kontrol"}
          className="pastel-surface pointer-events-auto mb-1.5 inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium text-[#6C655D] hover:text-[#2F2A25] transition-colors"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Tampilkan Kontrol</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Mode Bersih</span>
            </>
          )}
        </button>

        <AnimatePresence>
          {!dockCollapsed && (
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="pastel-surface pointer-events-auto flex max-w-[94vw] items-center gap-1.5 overflow-x-auto rounded-full p-1.5"
            >
              <button
                type="button"
                onClick={() => sceneRef.current?.toggleCandles()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#C48B59] px-3.5 py-2 text-xs font-semibold text-[#FCF9F2] hover:bg-[#AE7747] transition-colors whitespace-nowrap shrink-0"
              >
                {candlesLit ? (
                  <>
                    <Wind className="h-3.5 w-3.5" />
                    <span>Tiup Lilin</span>
                  </>
                ) : (
                  <>
                    <Flame className="h-3.5 w-3.5" />
                    <span>Nyalakan Lilin</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => sceneRef.current?.launchFireworks()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#2F2A25]/6 px-3.5 py-2 text-xs font-semibold text-[#2F2A25] hover:bg-[#2F2A25]/11 transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#C48B59]" />
                <span>Kembang Api</span>
              </button>

              <button
                type="button"
                onClick={handleToggleMusic}
                title={musicConfig.title}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  musicPlaying
                    ? "bg-[#EDF2EA] text-[#3F593B]"
                    : "bg-[#2F2A25]/6 text-[#2F2A25] hover:bg-[#2F2A25]/11"
                }`}
              >
                {musicPlaying ? (
                  <Volume2 className="h-3.5 w-3.5 text-[#53704E]" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-[#6C655D]" />
                )}
                <span className="max-w-[120px] truncate">
                  {musicPlaying ? musicConfig.title : "Putar Lagu"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => openDashboard("music")}
                title="Ganti lagu ulang tahun di Studio Lagu"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium text-[#57514A] hover:bg-[#2F2A25]/6 hover:text-[#2F2A25] transition-colors whitespace-nowrap shrink-0"
              >
                <Music className="h-3.5 w-3.5" />
                <span>Ganti Lagu</span>
              </button>

              <button
                type="button"
                onClick={() => sceneRef.current?.resetCamera()}
                title="Kembalikan posisi kamera awal"
                className="inline-flex items-center gap-1 rounded-full px-3 py-2 text-xs font-medium text-[#57514A] hover:bg-[#2F2A25]/6 hover:text-[#2F2A25] transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Real-Time Guestbook & Write Wish Drawer */}
      <WishDrawer
        open={drawerOpen}
        activeTab={drawerTab}
        onTabChange={setDrawerTab}
        wishes={wishes}
        likedIds={likedIds}
        onMarkLiked={handleMarkLiked}
        onClose={() => setDrawerOpen(false)}
        onWishSubmitted={handleWishSubmitted}
        onFocusGiftInScene={handleFocusGift}
      />

      {/* Warm Friendly Thank-You Modal After Submitting Wish */}
      <ThankYouModal
        wish={thankYouWish}
        onClose={() => setThankYouWish(null)}
        onCelebrate={() => sceneRef.current?.launchFireworks()}
      />

      {/* 3D Gift Sender Detail Modal */}
      <GiftDetailModal
        wish={selectedGiftWish}
        liked={selectedGiftWish ? likedIds.has(selectedGiftWish.id) : false}
        onMarkLiked={handleMarkLiked}
        onClose={() => setSelectedGiftWish(null)}
      />

      {/* PIN-Protected Owner Dashboard (Stats, History, Music Studio) */}
      <OwnerDashboardModal
        open={dashboardOpen}
        activeTab={dashboardSection}
        onTabChange={setDashboardSection}
        wishes={wishes}
        musicConfig={musicConfig}
        browserNotifEnabled={browserNotifEnabled}
        onRequestBrowserNotif={handleRequestBrowserNotif}
        onMusicUpdated={handleMusicUpdated}
        onFocusGift={handleFocusGift}
        onClose={() => setDashboardOpen(false)}
      />
    </main>
  );
}
