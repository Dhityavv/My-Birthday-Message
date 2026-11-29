"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion } from "motion/react";
import {
  ArrowLeft,
  BarChart3,
  Bell,
  Check,
  Download,
  Gift,
  Heart,
  KeyRound,
  Link as LinkIcon,
  Lock,
  LogOut,
  MessageCircle,
  Music,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  GIFT_MODELS,
  formatIndonesianDateTime,
  type BirthdayWish,
  type MusicConfig,
} from "@/lib/types";
import {
  auth,
  deleteWishAsAdmin,
  replyToWish,
  signInOwnerWithGoogle,
  signOutOwner,
  subscribeToPublicWishes,
  testFirestoreConnection,
} from "@/lib/firebase";
import { birthdayAudio } from "@/lib/audio";
import { onAuthStateChanged, type User } from "firebase/auth";
import { MAX_STAGE_GIFTS } from "./three/giftModels";
import { ShareInviteModal } from "./ShareInviteModal";

const DEFAULT_MUSIC: MusicConfig = {
  title: "Piano Hangat Chapter 18",
  sourceType: "piano",
  audioUrl: null,
  updatedAt: "",
};

type DashboardTab = "stats" | "history" | "music";

export function OwnerDashboardPage() {
  // Server-verified PIN auth state (token kept strictly in React memory)
  const [pinMode, setPinMode] = useState<
    "loading" | "env" | "claimed" | "needs_setup"
  >("loading");
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [pinError, setPinError] = useState("");
  const [pinBusy, setPinBusy] = useState(false);

  // Dashboard navigation & modals
  const [activeTab, setActiveTab] = useState<DashboardTab>("stats");
  const [shareModalOpen, setShareModalOpen] = useState(false);

  // Real-time wishes & server moderation hidden IDs
  const [rawWishes, setRawWishes] = useState<BirthdayWish[]>([]);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [liveToast, setLiveToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // History filter & inline delete states
  const [searchQuery, setSearchQuery] = useState("");
  const [modelFilter, setModelFilter] = useState<number | "all">("all");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyBusy, setReplyBusy] = useState(false);
  const [showHiddenArchive, setShowHiddenArchive] = useState(false);
  const [historyNotice, setHistoryNotice] = useState<string | null>(null);

  // Optional Firebase Google Owner Auth state (for permanent Firestore delete)
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Browser notification state
  const [browserNotifEnabled, setBrowserNotifEnabled] = useState(false);

  // Music Studio states
  const [musicConfig, setMusicConfig] = useState<MusicConfig>(DEFAULT_MUSIC);
  const [musicTitle, setMusicTitle] = useState(DEFAULT_MUSIC.title);
  const [musicUrlInput, setMusicUrlInput] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [musicSaving, setMusicSaving] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicFeedback, setMusicFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setLiveToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setLiveToast(null);
    }, 4500);
  }, []);

  // Load auth status, hidden IDs, and music config on mount
  useEffect(() => {
    let cancelled = false;

    Promise.all([
      fetch("/api/admin/auth").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/wishes/hidden").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/music").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(
        ([authData, hiddenData, musicData]: [
          { mode?: "env" | "claimed" | "needs_setup" } | null,
          { ids?: string[] } | null,
          MusicConfig | null,
        ]) => {
          if (cancelled) return;

          setPinMode(authData?.mode || "needs_setup");

          if (Array.isArray(hiddenData?.ids)) {
            setHiddenIds(hiddenData.ids);
          }

          if (musicData && musicData.title) {
            setMusicConfig(musicData);
            setMusicTitle(musicData.title);
            if (musicData.sourceType === "url" && musicData.audioUrl) {
              setMusicUrlInput(musicData.audioUrl);
            }
            birthdayAudio.setConfig(musicData);
          }

          if (
            typeof window !== "undefined" &&
            "Notification" in window &&
            Notification.permission === "granted"
          ) {
            setBrowserNotifEnabled(true);
          }
        }
      )
      .catch(() => {
        if (!cancelled) setPinMode("needs_setup");
      });

    const unsubAuth = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
    });

    return () => {
      cancelled = true;
      unsubAuth();
      birthdayAudio.stop();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Subscribe to real-time Firestore wishes once unlocked
  useEffect(() => {
    if (!sessionToken) return;
    testFirestoreConnection();

    const unsub = subscribeToPublicWishes((allWishes, added, isFirstLoad) => {
      setRawWishes(allWishes);
      if (!isFirstLoad && added.length > 0) {
        const newest = added[0];
        birthdayAudio.sfxGiftArrived();
        showToast(
          `Kado baru masuk dari ${newest.senderName}: "${newest.message.slice(0, 60)}"`
        );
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
    });

    return () => unsub();
  }, [sessionToken, showToast]);

  const hiddenSet = useMemo(() => new Set(hiddenIds), [hiddenIds]);

  const activeWishes = useMemo(
    () => rawWishes.filter((w) => !hiddenSet.has(w.id)),
    [rawWishes, hiddenSet]
  );

  const hiddenWishes = useMemo(
    () => rawWishes.filter((w) => hiddenSet.has(w.id)),
    [rawWishes, hiddenSet]
  );

  async function handlePinSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPinError("");

    if (pinMode === "needs_setup") {
      if (pinInput.trim().length < 4) {
        setPinError("Buat PIN minimal 4 karakter atau angka ya.");
        return;
      }
      if (pinInput.trim() !== pinConfirm.trim()) {
        setPinError("Konfirmasi PIN belum sama.");
        return;
      }
    } else if (!pinInput.trim()) {
      setPinError("Masukkan kode PIN pemilik terlebih dahulu.");
      return;
    }

    setPinBusy(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: pinMode === "needs_setup" ? "setup" : "login",
          pin: pinInput.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        mode?: "env" | "claimed" | "needs_setup";
        error?: string;
      };
      if (!res.ok || !data.token) {
        setPinError(data.error || "Kode PIN tidak sesuai.");
        if (res.status === 400 && pinMode === "needs_setup") {
          // Refresh mode in case PIN was already claimed
          fetch("/api/admin/auth")
            .then((r) => (r.ok ? r.json() : null))
            .then((status: { mode?: "env" | "claimed" | "needs_setup" } | null) => {
              if (status?.mode) setPinMode(status.mode);
            })
            .catch(() => {});
        }
        return;
      }
      setSessionToken(data.token);
      if (data.mode) setPinMode(data.mode);
      setPinInput("");
      setPinConfirm("");
    } catch {
      setPinError("Gagal menghubungi server. Coba lagi sebentar ya.");
    } finally {
      setPinBusy(false);
    }
  }

  async function handleRequestBrowserNotif() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      showToast("Browser ini belum mendukung notifikasi desktop.");
      return;
    }
    try {
      const result = await Notification.requestPermission();
      const granted = result === "granted";
      setBrowserNotifEnabled(granted);
      showToast(
        granted
          ? "Notifikasi kado masuk diaktifkan!"
          : "Izin notifikasi browser belum diaktifkan."
      );
    } catch {
      showToast("Tidak dapat meminta izin notifikasi di jendela ini.");
    }
  }

  // Cumulative statistics derived strictly from real active wishes
  const stats = useMemo(() => {
    const totalGifts = activeWishes.length;
    const uniqueSenders = new Set(
      activeWishes.map((w) => w.senderName.trim().toLowerCase())
    ).size;
    const totalLikes = activeWishes.reduce((acc, w) => acc + (w.likes || 0), 0);

    const modelCounts = GIFT_MODELS.map((m) => ({
      model: m,
      count: activeWishes.filter((w) => w.giftModelIndex === m.index).length,
    }));

    const topModelEntry = [...modelCounts].sort((a, b) => b.count - a.count)[0];
    const topModelName =
      topModelEntry && topModelEntry.count > 0
        ? topModelEntry.model.shortName
        : "Belum ada";

    const chronological = [...activeWishes].sort(
      (a, b) => a.createdAtMs - b.createdAtMs
    );
    const bucketMap = new Map<string, number>();
    let runningTotal = 0;
    chronological.forEach((w) => {
      runningTotal += 1;
      const d = new Date(w.createdAtMs);
      const label = new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(d);
      bucketMap.set(label, runningTotal);
    });
    const timeline = Array.from(bucketMap.entries())
      .slice(-8)
      .map(([label, cumulative]) => ({ label, cumulative }));

    return {
      totalGifts,
      uniqueSenders,
      totalLikes,
      topModelName,
      modelCounts,
      timeline,
    };
  }, [activeWishes]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeWishes.filter((w) => {
      if (modelFilter !== "all" && w.giftModelIndex !== modelFilter) {
        return false;
      }
      if (!q) return true;
      return (
        w.senderName.toLowerCase().includes(q) ||
        w.relation.toLowerCase().includes(q) ||
        w.message.toLowerCase().includes(q)
      );
    });
  }, [activeWishes, searchQuery, modelFilter]);

  function handleExportCsv() {
    const headers = [
      "ID",
      "Nama Pengirim",
      "Hubungan",
      "Model Kado",
      "Pesan",
      "Likes",
      "Waktu Masuk",
    ];
    const escapeCsv = (val: string | number) =>
      `"${String(val).replace(/"/g, '""')}"`;

    const rows = activeWishes.map((w) => [
      w.id,
      w.senderName,
      w.relation,
      GIFT_MODELS[w.giftModelIndex]?.name || "Kado",
      w.message,
      w.likes,
      formatIndonesianDateTime(w.createdAtMs),
    ]);

    const csvContent =
      "\uFEFF" +
      [headers, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `riwayat-kado-dhitya-ch18-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleOwnerGoogleSignIn() {
    setAuthBusy(true);
    setHistoryNotice(null);
    try {
      const user = await signInOwnerWithGoogle();
      setHistoryNotice(
        `Terhubung sebagai ${user.email || "Pemilik"}. Setiap penghapusan kado kini juga otomatis menghapus permanen dari database cloud.`
      );
    } catch {
      setHistoryNotice("Login Google dibatalkan atau gagal.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleDeleteWish(wish: BirthdayWish) {
    if (!sessionToken) return;
    setDeletingId(wish.id);
    setHistoryNotice(null);

    try {
      // Permanent deletion requires Firebase admin auth (Google sign-in verified).
      let activeFirebaseUser = firebaseUser;
      if (!activeFirebaseUser) {
        try {
          activeFirebaseUser = await signInOwnerWithGoogle();
          setFirebaseUser(activeFirebaseUser);
        } catch {
          activeFirebaseUser = null;
        }
      }

      if (!activeFirebaseUser) {
        setHistoryNotice(
          "Hapus permanen membutuhkan login Google pemilik. Silakan izinkan popup login, lalu coba lagi."
        );
        return;
      }

      try {
        await deleteWishAsAdmin(wish.id);
        setHistoryNotice(
          `Kado dari ${wish.senderName} telah dihapus PERMANEN dari panggung dan database cloud (tidak akan muncul lagi).`
        );
      } catch {
        setHistoryNotice(
          `Gagal menghapus permanen. Pastikan akun Google adalah ${"dhityanurhadi3011@gmail.com"} (terverifikasi).`
        );
      }
    } catch {
      setHistoryNotice("Terjadi gangguan jaringan saat menghapus kado.");
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  }

  async function handleRestoreWish(wish: BirthdayWish) {
    if (!sessionToken) return;
    setRestoringId(wish.id);
    setHistoryNotice(null);
    try {
      const res = await fetch("/api/wishes/hidden", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({ action: "restore", wishId: wish.id }),
      });
      const data = (await res.json()) as { ids?: string[]; error?: string };
      if (!res.ok) {
        setHistoryNotice(data.error || "Gagal memulihkan kado.");
        return;
      }
      if (Array.isArray(data.ids)) {
        setHiddenIds(data.ids);
      }
      setHistoryNotice(
        `Kado dari ${wish.senderName} dikembalikan ke panggung utama.`
      );
    } catch {
      setHistoryNotice("Gagal memulihkan kado. Coba lagi sebentar ya.");
    } finally {
      setRestoringId(null);
    }
  }

  async function handleReply(wish: BirthdayWish) {
    const text = replyText.trim();
    if (!text) {
      setHistoryNotice("Tulis balasan terlebih dahulu.");
      return;
    }
    setReplyBusy(true);
    setHistoryNotice(null);
    try {
      let activeFirebaseUser = firebaseUser;
      if (!activeFirebaseUser) {
        try {
          activeFirebaseUser = await signInOwnerWithGoogle();
          setFirebaseUser(activeFirebaseUser);
        } catch {
          activeFirebaseUser = null;
        }
      }
      if (!activeFirebaseUser) {
        setHistoryNotice(
          "Balas pesan membutuhkan login Google pemilik. Izinkan popup, lalu coba lagi."
        );
        return;
      }
      await replyToWish(wish.id, text);
      setReplyText("");
      setReplyingId(null);
      setHistoryNotice(
        `Balasan untuk ${wish.senderName} tersimpan (pesan asli tidak diubah).`
      );
    } catch {
      setHistoryNotice("Gagal menyimpan balasan. Coba lagi.");
    } finally {
      setReplyBusy(false);
    }
  }

  async function handleTogglePreviewAudio() {
    const nowPlaying = await birthdayAudio.toggle();
    setMusicPlaying(nowPlaying);
  }

  async function handleUploadAudio(e: React.FormEvent) {
    e.preventDefault();
    if (!sessionToken || !selectedFile) {
      setMusicFeedback({
        type: "err",
        text: "Pilih file audio (MP3, WAV, OGG, atau M4A) terlebih dahulu.",
      });
      return;
    }
    setMusicSaving(true);
    setMusicFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", selectedFile);
      fd.append("title", musicTitle.trim() || selectedFile.name);

      const res = await fetch("/api/music", {
        method: "POST",
        headers: { Authorization: `Bearer ${sessionToken}` },
        body: fd,
      });
      const data = (await res.json()) as MusicConfig & { error?: string };
      if (!res.ok) {
        setMusicFeedback({
          type: "err",
          text: data.error || "Gagal mengunggah lagu.",
        });
        return;
      }
      setMusicConfig(data);
      setMusicTitle(data.title);
      birthdayAudio.setConfig(data);
      setSelectedFile(null);
      setMusicFeedback({
        type: "ok",
        text: `Lagu "${data.title}" berhasil diunggah dan langsung aktif di halaman ulang tahun!`,
      });
    } catch {
      setMusicFeedback({
        type: "err",
        text: "Terjadi kesalahan saat mengunggah file audio.",
      });
    } finally {
      setMusicSaving(false);
    }
  }

  async function handleSaveAudioUrl(e: React.FormEvent) {
    e.preventDefault();
    if (!sessionToken) return;
    setMusicSaving(true);
    setMusicFeedback(null);
    try {
      const res = await fetch("/api/music", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          sourceType: "url",
          title: musicTitle.trim() || "Lagu Pilihan Dhitya",
          audioUrl: musicUrlInput.trim(),
        }),
      });
      const data = (await res.json()) as MusicConfig & { error?: string };
      if (!res.ok) {
        setMusicFeedback({
          type: "err",
          text: data.error || "Tautan audio tidak valid.",
        });
        return;
      }
      setMusicConfig(data);
      setMusicTitle(data.title);
      birthdayAudio.setConfig(data);
      setMusicFeedback({
        type: "ok",
        text: `Tautan lagu "${data.title}" berhasil disimpan!`,
      });
    } catch {
      setMusicFeedback({
        type: "err",
        text: "Gagal menyimpan tautan lagu.",
      });
    } finally {
      setMusicSaving(false);
    }
  }

  async function handleResetToPiano() {
    if (!sessionToken) return;
    setMusicSaving(true);
    setMusicFeedback(null);
    try {
      const res = await fetch("/api/music", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
        body: JSON.stringify({
          sourceType: "piano",
          title: "Piano Hangat Chapter 18",
        }),
      });
      const data = (await res.json()) as MusicConfig;
      if (res.ok) {
        setMusicConfig(data);
        setMusicTitle(data.title);
        birthdayAudio.setConfig(data);
        setMusicFeedback({
          type: "ok",
          text: "Kembali menggunakan alunan Piano Hangat bawaan.",
        });
      }
    } finally {
      setMusicSaving(false);
    }
  }

  const isUnlocked = Boolean(sessionToken);

  return (
    <div className="pastel-scroll h-screen w-screen overflow-y-auto bg-[#FAF7F0] text-[#2F2A25]">
      {/* Sticky Minimal Owner Header */}
      <header className="sticky top-0 z-30 border-b border-[#2F2A25]/10 bg-[#FAF7F0]/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EDF2EA] text-[#53704E]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#6C655D]">
                Dhitya · Chapter 18 / Ruang Pemilik
              </p>
              <h1 className="font-editorial truncate text-xl sm:text-2xl font-semibold text-[#2F2A25]">
                Dashboard Kado &amp; Studio Lagu
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#2F2A25]/12 bg-white px-3.5 py-2 text-xs font-medium text-[#4E4840] hover:border-[#668561] hover:text-[#2F2A25] transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Kembali ke Panggung</span>
              <span className="sm:hidden">Panggung</span>
            </Link>

            {isUnlocked && (
              <>
                <button
                  type="button"
                  onClick={() => setShareModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#668561] px-3.5 py-2 text-xs font-semibold text-[#FCF9F2] hover:bg-[#53704E] transition-colors whitespace-nowrap"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Bagikan ke WA</span>
                  <span className="sm:hidden">Bagikan</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    birthdayAudio.stop();
                    setMusicPlaying(false);
                    setSessionToken(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#2F2A25]/12 bg-white px-3.5 py-2 text-xs font-medium text-[#6C655D] hover:text-[#2F2A25] transition-colors whitespace-nowrap"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>Kunci</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Subtle real-time incoming gift notification toast inside dashboard */}
      {liveToast && (
        <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#668561]/30 bg-[#EDF2EA] px-4 py-3 text-xs font-medium text-[#3F593B]">
            <span>{liveToast}</span>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              className="shrink-0 font-semibold underline-offset-2 hover:underline"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* Main Content: PIN Gate vs Unlocked Owner Workspace */}
      {!isUnlocked ? (
        <main className="mx-auto flex min-h-[calc(100vh-76px)] max-w-md flex-col items-center justify-center px-5 py-10">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="w-full rounded-3xl border border-[#2F2A25]/10 bg-white p-6 sm:p-8 shadow-[0_14px_38px_rgba(47,42,37,0.06)]"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EDF2EA] text-[#53704E]">
              <KeyRound className="h-6 w-6" />
            </div>

            {pinMode === "loading" ? (
              <p className="mt-4 text-center text-sm text-[#6C655D]">
                Memeriksa status kunci pemilik...
              </p>
            ) : pinMode === "needs_setup" ? (
              <>
                <h2 className="font-editorial mt-4 text-center text-2xl sm:text-3xl font-semibold text-[#2F2A25]">
                  Buat PIN Pemilik (Sekali Saja)
                </h2>
                <p className="mt-2 text-center text-xs leading-relaxed text-[#6C655D]">
                  Atur PIN rahasia khusus Dhitya (4–16 angka/huruf). Setelah
                  disimpan, pembuatan PIN akan{" "}
                  <strong className="font-semibold text-[#2F2A25]">
                    terkunci permanen
                  </strong>{" "}
                  sehingga tidak bisa dibuat ulang oleh orang lain.
                </p>

                <form onSubmit={handlePinSubmit} className="mt-6 space-y-3.5">
                  <div>
                    <label
                      htmlFor="setup-pin"
                      className="mb-1.5 block text-xs font-semibold text-[#4E4840]"
                    >
                      PIN Rahasia Baru
                    </label>
                    <input
                      id="setup-pin"
                      type="password"
                      autoComplete="new-password"
                      maxLength={16}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      placeholder="Contoh: 301118"
                      className="font-mono-tabular w-full rounded-xl border border-[#2F2A25]/15 bg-[#FAF7F0] px-3.5 py-2.5 text-center text-base tracking-widest text-[#2F2A25] focus:border-[#668561] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="setup-pin-confirm"
                      className="mb-1.5 block text-xs font-semibold text-[#4E4840]"
                    >
                      Ulangi PIN Rahasia
                    </label>
                    <input
                      id="setup-pin-confirm"
                      type="password"
                      autoComplete="new-password"
                      maxLength={16}
                      value={pinConfirm}
                      onChange={(e) => setPinConfirm(e.target.value)}
                      placeholder="Ketik ulang PIN"
                      className="font-mono-tabular w-full rounded-xl border border-[#2F2A25]/15 bg-[#FAF7F0] px-3.5 py-2.5 text-center text-base tracking-widest text-[#2F2A25] focus:border-[#668561] focus:outline-none"
                    />
                  </div>

                  {pinError && (
                    <p className="text-center text-xs font-medium text-[#B24B3F]">
                      {pinError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={pinBusy}
                    className="w-full rounded-full bg-[#668561] py-3 text-xs font-semibold text-[#FCF9F2] hover:bg-[#53704E] disabled:opacity-60 transition-colors"
                  >
                    {pinBusy
                      ? "Mengunci PIN & Masuk..."
                      : "Simpan, Kunci PIN & Masuk"}
                  </button>
                </form>
              </>
            ) : (
              <>
                <h2 className="font-editorial mt-4 text-center text-2xl sm:text-3xl font-semibold text-[#2F2A25]">
                  Masuk ke Ruang Pemilik
                </h2>
                <p className="mt-2 text-center text-xs leading-relaxed text-[#6C655D]">
                  PIN pemilik sudah terkunci permanen. Masukkan PIN rahasia
                  Dhitya untuk mengelola kado, statistik, dan lagu ulang tahun.
                </p>

                <form onSubmit={handlePinSubmit} className="mt-6 space-y-3.5">
                  <input
                    type="password"
                    autoComplete="current-password"
                    maxLength={16}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="••••••"
                    aria-label="Kode PIN Pemilik"
                    className="font-mono-tabular w-full rounded-xl border border-[#2F2A25]/15 bg-[#FAF7F0] px-3.5 py-3 text-center text-lg tracking-[0.35em] text-[#2F2A25] focus:border-[#668561] focus:outline-none"
                  />

                  {pinError && (
                    <p className="text-center text-xs font-medium text-[#B24B3F]">
                      {pinError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={pinBusy}
                    className="w-full rounded-full bg-[#668561] py-3 text-xs font-semibold text-[#FCF9F2] hover:bg-[#53704E] disabled:opacity-60 transition-colors"
                  >
                    {pinBusy ? "Memeriksa PIN..." : "Buka Dashboard"}
                  </button>
                </form>
              </>
            )}
          </motion.div>
        </main>
      ) : (
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          <div className="flex flex-col gap-6 md:flex-row">
            {/* Sidebar Navigation */}
            <aside className="md:w-60 shrink-0">
              <nav
                aria-label="Menu Dashboard Pemilik"
                className="flex gap-1.5 overflow-x-auto rounded-2xl border border-[#2F2A25]/10 bg-white p-2 md:flex-col"
              >
                <button
                  type="button"
                  onClick={() => setActiveTab("stats")}
                  className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    activeTab === "stats"
                      ? "bg-[#668561] text-[#FCF9F2]"
                      : "text-[#57514A] hover:bg-[#FAF7F0] hover:text-[#2F2A25]"
                  }`}
                >
                  <BarChart3 className="h-4 w-4 shrink-0" />
                  <span>Statistik Kumulatif</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("history")}
                  className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    activeTab === "history"
                      ? "bg-[#668561] text-[#FCF9F2]"
                      : "text-[#57514A] hover:bg-[#FAF7F0] hover:text-[#2F2A25]"
                  }`}
                >
                  <Gift className="h-4 w-4 shrink-0" />
                  <span>Riwayat Kado ({activeWishes.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("music")}
                  className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    activeTab === "music"
                      ? "bg-[#668561] text-[#FCF9F2]"
                      : "text-[#57514A] hover:bg-[#FAF7F0] hover:text-[#2F2A25]"
                  }`}
                >
                  <Music className="h-4 w-4 shrink-0" />
                  <span>Studio Lagu</span>
                </button>
              </nav>

              <div className="mt-3 hidden rounded-2xl border border-[#2F2A25]/10 bg-white p-4 md:block">
                <p className="text-[11px] font-semibold text-[#2F2A25]">
                  Notifikasi Kado Masuk
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#6C655D]">
                  Aktifkan agar browser memberi tahu saat ada ucapan baru masuk.
                </p>
                <button
                  type="button"
                  onClick={handleRequestBrowserNotif}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#2F2A25]/12 bg-[#FAF7F0] px-3 py-2 text-[11.5px] font-medium text-[#2F2A25] hover:border-[#668561] transition-colors"
                >
                  <Bell className="h-3.5 w-3.5 shrink-0 text-[#C48B59]" />
                  <span>
                    {browserNotifEnabled
                      ? "Notifikasi Aktif"
                      : "Aktifkan Notifikasi"}
                  </span>
                </button>
              </div>
            </aside>

            {/* Active Tab Workspace */}
            <section className="min-w-0 flex-1 rounded-3xl border border-[#2F2A25]/10 bg-[#FCF9F2] p-5 sm:p-7">
              {/* TAB 1: CUMULATIVE STATISTICS */}
              {activeTab === "stats" && (
                <div className="space-y-7">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#2F2A25]">
                        Ringkasan Akumulasi Kado
                      </h2>
                      <p className="mt-0.5 text-xs text-[#6C655D]">
                        Seluruh angka dihitung real-time dari ucapan asli. Di
                        meja 3D ditampilkan maksimal {MAX_STAGE_GIFTS} kado
                        terbaru agar tetap ringan di HP.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRequestBrowserNotif}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#2F2A25]/12 bg-white px-3.5 py-1.5 text-xs font-medium text-[#4E4840] hover:border-[#668561] md:hidden"
                    >
                      <Bell className="h-3.5 w-3.5 text-[#C48B59]" />
                      <span>
                        {browserNotifEnabled
                          ? "Notifikasi Aktif"
                          : "Aktifkan Notifikasi"}
                      </span>
                    </button>
                  </div>

                  {/* 4-Column Tabular KPI Strip */}
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <div className="rounded-2xl border border-[#2F2A25]/10 bg-white p-4">
                      <div className="flex items-center justify-between text-xs text-[#6C655D]">
                        <span>Total Kado</span>
                        <Gift className="h-4 w-4 text-[#668561]" />
                      </div>
                      <div className="font-mono-tabular mt-2 text-3xl font-semibold text-[#2F2A25]">
                        {stats.totalGifts}
                      </div>
                      <p className="mt-1 text-[11px] text-[#8A8279]">
                        {Math.min(stats.totalGifts, MAX_STAGE_GIFTS)} tampil di
                        meja 3D
                      </p>
                    </div>

                    <div className="rounded-2xl border border-[#2F2A25]/10 bg-white p-4">
                      <div className="flex items-center justify-between text-xs text-[#6C655D]">
                        <span>Pengirim Unik</span>
                        <Users className="h-4 w-4 text-[#C48B59]" />
                      </div>
                      <div className="font-mono-tabular mt-2 text-3xl font-semibold text-[#2F2A25]">
                        {stats.uniqueSenders}
                      </div>
                      <p className="mt-1 text-[11px] text-[#8A8279]">
                        Teman &amp; kerabat hadir
                      </p>
                    </div>

                    <div className="rounded-2xl border border-[#2F2A25]/10 bg-white p-4">
                      <div className="flex items-center justify-between text-xs text-[#6C655D]">
                        <span>Total Apresiasi</span>
                        <Heart className="h-4 w-4 text-[#C48B59]" />
                      </div>
                      <div className="font-mono-tabular mt-2 text-3xl font-semibold text-[#2F2A25]">
                        {stats.totalLikes}
                      </div>
                      <p className="mt-1 text-[11px] text-[#8A8279]">
                        Reaksi hati pada ucapan
                      </p>
                    </div>

                    <div className="rounded-2xl border border-[#2F2A25]/10 bg-white p-4">
                      <div className="flex items-center justify-between text-xs text-[#6C655D]">
                        <span>Model Favorit</span>
                        <BarChart3 className="h-4 w-4 text-[#668561]" />
                      </div>
                      <div className="mt-2 truncate text-lg font-semibold text-[#2F2A25]">
                        {stats.topModelName}
                      </div>
                      <p className="mt-1 text-[11px] text-[#8A8279]">
                        Dari 10 desain kado 3D
                      </p>
                    </div>
                  </div>

                  {/* Quick WhatsApp Share Invite Card */}
                  <div className="flex flex-col gap-4 rounded-2xl border border-[#668561]/25 bg-[#EDF2EA]/65 p-4 sm:flex-row sm:items-center">
                    <div className="relative aspect-[16/9] w-full shrink-0 overflow-hidden rounded-xl border border-[#2F2A25]/10 bg-[#FAF7F0] sm:w-44">
                      <Image
                        src="/og-share-card.jpg"
                        alt="Kartu undangan chibi untuk WhatsApp"
                        fill
                        sizes="180px"
                        referrerPolicy="no-referrer"
                        className="object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#2F2A25]">
                        Bagikan Undangan Ucapan ke WhatsApp
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#57514A]">
                        Kartu sampul chibi lucu sudah terpasang otomatis. Kirim
                        pesan ajakan + link sekali klik ke grup atau temanmu!
                      </p>
                      <button
                        type="button"
                        onClick={() => setShareModalOpen(true)}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#668561] px-4 py-2 text-xs font-semibold text-[#FCF9F2] hover:bg-[#53704E] transition-colors"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>Buka Kartu &amp; Bagikan ke WA</span>
                      </button>
                    </div>
                  </div>

                  {/* Cumulative Arrival Timeline */}
                  <div className="border-t border-[#2F2A25]/10 pt-6">
                    <h3 className="text-sm font-semibold text-[#2F2A25]">
                      Pertumbuhan Kumulatif Kado Masuk
                    </h3>
                    <p className="mt-0.5 text-xs text-[#6C655D]">
                      Menunjukkan pertambahan jumlah total kado dari waktu ke
                      waktu.
                    </p>

                    {stats.timeline.length === 0 ? (
                      <div className="mt-4 rounded-2xl border border-dashed border-[#2F2A25]/15 bg-[#F5F0E6]/60 px-6 py-8 text-center text-xs text-[#6C655D]">
                        Belum ada kado yang masuk. Grafik akumulasi akan tumbuh
                        otomatis begitu kado pertama diterima.
                      </div>
                    ) : (
                      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
                        {stats.timeline.map((point) => {
                          const pct = Math.max(
                            12,
                            Math.round(
                              (point.cumulative /
                                Math.max(1, stats.totalGifts)) *
                                100
                            )
                          );
                          return (
                            <div
                              key={point.label}
                              className="flex flex-col items-center justify-end rounded-xl border border-[#2F2A25]/8 bg-white p-3"
                            >
                              <span className="font-mono-tabular mb-2 text-xs font-semibold text-[#53704E]">
                                {point.cumulative}
                              </span>
                              <div className="flex h-24 w-7 items-end rounded-full bg-[#EDF2EA] p-1">
                                <div
                                  className="w-full rounded-full bg-[#668561] transition-all duration-300"
                                  style={{ height: `${pct}%` }}
                                />
                              </div>
                              <span className="mt-2 text-center text-[10px] leading-tight text-[#6C655D]">
                                {point.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Breakdown across 10 3D Gift Models */}
                  <div className="border-t border-[#2F2A25]/10 pt-6">
                    <h3 className="text-sm font-semibold text-[#2F2A25]">
                      Distribusi 10 Model Kado 3D
                    </h3>
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {stats.modelCounts.map(({ model, count }) => {
                        const pct =
                          stats.totalGifts > 0
                            ? Math.round((count / stats.totalGifts) * 100)
                            : 0;
                        return (
                          <div
                            key={model.index}
                            className="flex items-center gap-3 rounded-xl border border-[#2F2A25]/8 bg-white px-3.5 py-2.5"
                          >
                            <span
                              className="h-5 w-5 shrink-0 rounded-md border border-black/10"
                              style={{ backgroundColor: model.boxHex }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="truncate font-medium text-[#2F2A25]">
                                  {model.name}
                                </span>
                                <span className="font-mono-tabular shrink-0 text-[#6C655D]">
                                  {count} ({pct}%)
                                </span>
                              </div>
                              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE2]">
                                <div
                                  className="h-full rounded-full bg-[#C48B59] transition-all duration-300"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: GIFT HISTORY & DELETE MANAGEMENT */}
              {activeTab === "history" && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#2F2A25]">
                        Riwayat Kado &amp; Detail Pengirim
                      </h2>
                      <p className="mt-0.5 text-xs text-[#6C655D]">
                        Hapus kado langsung cukup dengan PIN yang sudah terbuka.
                        Opsional: tautkan akun Google pemilik untuk hapus
                        permanen di cloud.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {firebaseUser ? (
                        <button
                          type="button"
                          onClick={() => signOutOwner()}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#668561]/35 bg-[#EDF2EA] px-3 py-1.5 text-xs font-medium text-[#3F593B] whitespace-nowrap"
                        >
                          <LogOut className="h-3.5 w-3.5" />
                          <span className="max-w-[160px] truncate">
                            {firebaseUser.email}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleOwnerGoogleSignIn}
                          disabled={authBusy}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#2F2A25]/15 bg-white px-3.5 py-1.5 text-xs font-medium text-[#4E4840] hover:border-[#668561] transition-colors whitespace-nowrap"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-[#668561]" />
                          <span>
                            {authBusy
                              ? "Menghubungkan..."
                              : "Tautkan Google (Opsional)"}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleExportCsv}
                        disabled={activeWishes.length === 0}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#2F2A25] px-4 py-1.5 text-xs font-semibold text-[#FAF7F0] hover:bg-[#453E37] disabled:opacity-45 transition-colors whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Unduh CSV</span>
                      </button>
                    </div>
                  </div>

                  {historyNotice && (
                    <div className="rounded-xl border border-[#C48B59]/35 bg-[#FAF1E6] px-4 py-2.5 text-xs text-[#7D4B22]">
                      {historyNotice}
                    </div>
                  )}

                  {/* Search & Model Filter */}
                  <div className="flex flex-col gap-2.5 sm:flex-row">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A8279]" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Cari nama pengirim, hubungan, atau isi pesan..."
                        className="w-full rounded-xl border border-[#2F2A25]/12 bg-white py-2.5 pl-9 pr-3.5 text-xs text-[#2F2A25] placeholder-[#9E968C] focus:border-[#668561] focus:outline-none"
                      />
                    </div>
                    <select
                      aria-label="Filter berdasarkan model kado"
                      value={
                        modelFilter === "all" ? "all" : String(modelFilter)
                      }
                      onChange={(e) =>
                        setModelFilter(
                          e.target.value === "all"
                            ? "all"
                            : Number(e.target.value)
                        )
                      }
                      className="rounded-xl border border-[#2F2A25]/12 bg-white px-3.5 py-2.5 text-xs text-[#2F2A25] focus:border-[#668561] focus:outline-none"
                    >
                      <option value="all">Semua Model Kado (10)</option>
                      {GIFT_MODELS.map((m) => (
                        <option key={m.index} value={m.index}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* History Table / Empty State */}
                  {activeWishes.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#2F2A25]/15 bg-[#F5F0E6]/60 px-6 py-12 text-center">
                      <p className="font-editorial text-2xl font-semibold text-[#2F2A25]">
                        Belum Ada Riwayat Kado
                      </p>
                      <p className="mt-1 text-xs text-[#6C655D]">
                        Setiap kado yang dikirim temanmu akan langsung tercatat
                        lengkap beserta waktu dan detail pengirimnya di sini.
                      </p>
                    </div>
                  ) : filteredHistory.length === 0 ? (
                    <p className="py-10 text-center text-xs text-[#6C655D]">
                      Tidak ditemukan data kado yang sesuai filter saat ini.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-2xl border border-[#2F2A25]/10 bg-white">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#2F2A25]/10 bg-[#FAF7F0] text-[#6C655D]">
                            <th className="px-4 py-3 font-semibold">
                              Pengirim
                            </th>
                            <th className="px-4 py-3 font-semibold">
                              Model Kado
                            </th>
                            <th className="px-4 py-3 font-semibold">
                              Pesan Ucapan
                            </th>
                            <th className="px-4 py-3 text-right font-semibold">
                              Waktu
                            </th>
                            <th className="px-4 py-3 text-right font-semibold">
                              Hapus
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#2F2A25]/8">
                          {filteredHistory.map((w) => {
                            const model =
                              GIFT_MODELS[w.giftModelIndex] || GIFT_MODELS[0];
                            const isConfirming = confirmDeleteId === w.id;
                            const isDeleting = deletingId === w.id;

                            return (
                              <tr
                                key={w.id}
                                className="hover:bg-[#FAF7F0]/70 transition-colors"
                              >
                                <td className="px-4 py-3.5 align-top">
                                  <div className="flex items-center gap-2">
                                    <span>{w.emoji}</span>
                                    <div>
                                      <div className="font-semibold text-[#2F2A25]">
                                        {w.senderName}
                                      </div>
                                      {w.relation && (
                                        <div className="text-[11px] text-[#8A8279]">
                                          {w.relation}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="px-4 py-3.5 align-top whitespace-nowrap">
                                  <span className="inline-flex items-center gap-1.5 text-[#4E4840]">
                                    <span
                                      className="h-2.5 w-2.5 rounded-sm border border-black/15"
                                      style={{ backgroundColor: model.boxHex }}
                                    />
                                    <span>{model.shortName}</span>
                                  </span>
                                </td>
                                <td className="max-w-xs px-4 py-3.5 align-top text-[#3E3933]">
                                  <p className="whitespace-pre-wrap break-words leading-relaxed">
                                    {w.message}
                                  </p>
                                  {w.adminReply && (
                                    <div className="mt-2 rounded-lg border border-[#668561]/25 bg-[#EDF2EA]/60 px-3 py-2 text-[11.5px] text-[#3F593B]">
                                      <span className="font-semibold">Balasan Anda:</span>{" "}
                                      <span className="whitespace-pre-wrap break-words">
                                        {w.adminReply}
                                      </span>
                                    </div>
                                  )}
                                  {replyingId === w.id ? (
                                    <div className="mt-2 space-y-2">
                                      <textarea
                                        rows={2}
                                        value={replyText}
                                        onChange={(e) => setReplyText(e.target.value)}
                                        placeholder="Tulis balasan (pesan asli tidak akan berubah)..."
                                        className="w-full resize-none rounded-lg border border-[#2F2A25]/15 bg-white px-3 py-2 text-xs text-[#2F2A25] focus:border-[#668561] focus:outline-none"
                                      />
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          disabled={replyBusy}
                                          onClick={() => handleReply(w)}
                                          className="inline-flex items-center gap-1 rounded-full bg-[#668561] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#53704E] disabled:opacity-50 transition-colors"
                                        >
                                          {replyBusy ? "Menyimpan..." : "Kirim Balasan"}
                                        </button>
                                        <button
                                          type="button"
                                          disabled={replyBusy}
                                          onClick={() => {
                                            setReplyingId(null);
                                            setReplyText("");
                                          }}
                                          className="rounded-full border border-[#2F2A25]/15 bg-white px-2.5 py-1 text-[11px] font-medium text-[#57514A] hover:text-[#2F2A25] transition-colors"
                                        >
                                          Batal
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReplyingId(w.id);
                                        setReplyText(w.adminReply || "");
                                      }}
                                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#53704E] hover:underline"
                                    >
                                      {w.adminReply ? "Edit Balasan" : "Balas Pesan"}
                                    </button>
                                  )}
                                </td>
                                <td className="font-mono-tabular px-4 py-3.5 align-top text-right text-[11px] text-[#6C655D] whitespace-nowrap">
                                  <div>
                                    {formatIndonesianDateTime(w.createdAtMs)}
                                  </div>
                                  <div className="mt-0.5 text-[#9A5B2C]">
                                    ♥ {w.likes}
                                  </div>
                                </td>
                                <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                                  {isConfirming ? (
                                    <div className="inline-flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={isDeleting}
                                        onClick={() => handleDeleteWish(w)}
                                        className="inline-flex items-center gap-1 rounded-full bg-[#B24B3F] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#963B30] disabled:opacity-50 transition-colors"
                                      >
                                        <Check className="h-3 w-3" />
                                        <span>
                                          {isDeleting ? "Menghapus..." : "Ya"}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isDeleting}
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="rounded-full border border-[#2F2A25]/15 bg-white px-2.5 py-1 text-[11px] font-medium text-[#57514A] hover:text-[#2F2A25] transition-colors"
                                      >
                                        Batal
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(w.id)}
                                      className="inline-flex items-center gap-1 rounded-full border border-[#B24B3F]/25 bg-[#FDF3F2] px-3 py-1.5 text-[11px] font-semibold text-[#B24B3F] hover:bg-[#B24B3F] hover:text-white transition-colors"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                      <span>Hapus</span>
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Optional Restore Tray for PIN-Hidden Gifts */}
                  {hiddenWishes.length > 0 && (
                    <div className="rounded-2xl border border-[#2F2A25]/10 bg-[#F5F0E6]/65 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-medium text-[#57514A]">
                          Arsip kado yang dihapus dari panggung (
                          {hiddenWishes.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowHiddenArchive((v) => !v)}
                          className="text-xs font-semibold text-[#53704E] hover:underline"
                        >
                          {showHiddenArchive ? "Sembunyikan" : "Lihat / Pulihkan"}
                        </button>
                      </div>

                      {showHiddenArchive && (
                        <div className="mt-3 space-y-2 border-t border-[#2F2A25]/8 pt-3">
                          {hiddenWishes.map((w) => (
                            <div
                              key={w.id}
                              className="flex items-center justify-between gap-3 rounded-xl bg-white/85 px-3.5 py-2.5 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-semibold text-[#2F2A25]">
                                  {w.senderName}
                                </span>
                                <span className="mx-1.5 text-[#8A8279]">·</span>
                                <span className="truncate text-[#6C655D]">
                                  {w.message.slice(0, 70)}
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={restoringId === w.id}
                                onClick={() => handleRestoreWish(w)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#668561]/30 bg-[#EDF2EA] px-3 py-1 text-[11px] font-semibold text-[#3F593B] hover:bg-[#668561] hover:text-white transition-colors"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>
                                  {restoringId === w.id
                                    ? "Memulihkan..."
                                    : "Pulihkan"}
                                </span>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: BIRTHDAY SONG STUDIO */}
              {activeTab === "music" && (
                <div className="space-y-6">
                  <div>
                    <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#2F2A25]">
                      Studio Lagu Ulang Tahun
                    </h2>
                    <p className="mt-0.5 text-xs text-[#6C655D]">
                      Pasang lagu spesialmu sendiri untuk diputar otomatis oleh
                      tamu di halaman ulang tahun.
                    </p>
                  </div>

                  {/* Active Track Card */}
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#668561]/25 bg-[#EDF2EA]/75 p-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#668561] text-[#FCF9F2]">
                        <Music className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-[#53704E]">
                          Lagu Aktif Saat Ini
                        </p>
                        <p className="truncate text-sm font-semibold text-[#2F2A25]">
                          {musicConfig.title}
                        </p>
                        <p className="text-[11px] text-[#6C655D]">
                          Sumber:{" "}
                          {musicConfig.sourceType === "upload"
                            ? "File audio unggahan Dhitya"
                            : musicConfig.sourceType === "url"
                            ? "Tautan audio eksternal"
                            : "Piano Hangat bawaan"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleTogglePreviewAudio}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#668561] px-4 py-2 text-xs font-semibold text-[#FCF9F2] hover:bg-[#53704E] transition-colors whitespace-nowrap"
                      >
                        {musicPlaying ? (
                          <>
                            <Volume2 className="h-3.5 w-3.5" />
                            <span>Jeda Uji Dengar</span>
                          </>
                        ) : (
                          <>
                            <VolumeX className="h-3.5 w-3.5" />
                            <span>Uji Dengar</span>
                          </>
                        )}
                      </button>

                      {musicConfig.sourceType !== "piano" && (
                        <button
                          type="button"
                          disabled={musicSaving}
                          onClick={handleResetToPiano}
                          className="rounded-full border border-[#2F2A25]/15 bg-white px-3.5 py-2 text-xs font-medium text-[#4E4840] hover:border-[#2F2A25]/35 transition-colors whitespace-nowrap"
                        >
                          Pakai Piano Bawaan
                        </button>
                      )}
                    </div>
                  </div>

                  {musicFeedback && (
                    <div
                      className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
                        musicFeedback.type === "ok"
                          ? "border-[#668561]/30 bg-[#EDF2EA] text-[#3F593B]"
                          : "border-[#B24B3F]/30 bg-[#FDF3F2] text-[#B24B3F]"
                      }`}
                    >
                      {musicFeedback.text}
                    </div>
                  )}

                  {/* Track Display Title */}
                  <div className="rounded-2xl border border-[#2F2A25]/10 bg-white p-5">
                    <label
                      htmlFor="music-display-title"
                      className="mb-1.5 block text-xs font-semibold text-[#4E4840]"
                    >
                      Judul Lagu yang Ditampilkan di Panggung
                    </label>
                    <input
                      id="music-display-title"
                      type="text"
                      maxLength={60}
                      value={musicTitle}
                      onChange={(e) => setMusicTitle(e.target.value)}
                      placeholder="Misal: Nadin Amizah - Sorak Sorai"
                      className="w-full rounded-xl border border-[#2F2A25]/12 bg-[#FAF7F0] px-3.5 py-2.5 text-sm text-[#2F2A25] focus:border-[#668561] focus:outline-none"
                    />
                  </div>

                  {/* Two Upload Methods */}
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {/* Option A: Upload MP3/WAV/OGG/M4A */}
                    <form
                      onSubmit={handleUploadAudio}
                      className="flex flex-col justify-between rounded-2xl border border-[#2F2A25]/10 bg-white p-5"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#2F2A25]">
                          <Upload className="h-4 w-4 text-[#668561]" />
                          <span>Unggah File MP3 / Audio</span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#6C655D]">
                          Pilih langsung file MP3, WAV, OGG, atau M4A dari HP
                          atau laptop (maks. 12 MB).
                        </p>

                        <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#2F2A25]/20 bg-[#FAF7F0] px-4 py-6 text-center hover:border-[#668561] transition-colors">
                          <Upload className="h-5 w-5 text-[#668561]" />
                          <span className="mt-2 text-xs font-semibold text-[#2F2A25]">
                            {selectedFile
                              ? selectedFile.name
                              : "Klik untuk memilih file audio"}
                          </span>
                          <span className="mt-0.5 text-[11px] text-[#8A8279]">
                            MP3, WAV, OGG, M4A · Maks. 12 MB
                          </span>
                          <input
                            type="file"
                            accept=".mp3,.wav,.ogg,.m4a,audio/*"
                            onChange={(e) => {
                              const f = e.target.files?.[0] || null;
                              setSelectedFile(f);
                              if (f && (!musicTitle || musicTitle === DEFAULT_MUSIC.title)) {
                                setMusicTitle(f.name.replace(/\.[^.]+$/, ""));
                              }
                            }}
                            className="sr-only"
                          />
                        </label>
                      </div>

                      <button
                        type="submit"
                        disabled={musicSaving || !selectedFile}
                        className="mt-4 w-full rounded-full bg-[#668561] py-2.5 text-xs font-semibold text-[#FCF9F2] hover:bg-[#53704E] disabled:opacity-50 transition-colors"
                      >
                        {musicSaving
                          ? "Mengunggah Lagu..."
                          : "Unggah & Aktifkan Lagu"}
                      </button>
                    </form>

                    {/* Option B: Paste HTTPS Direct Audio Link */}
                    <form
                      onSubmit={handleSaveAudioUrl}
                      className="flex flex-col justify-between rounded-2xl border border-[#2F2A25]/10 bg-white p-5"
                    >
                      <div>
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#2F2A25]">
                          <LinkIcon className="h-4 w-4 text-[#C48B59]" />
                          <span>Tempel Tautan Audio (HTTPS)</span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#6C655D]">
                          Tempel tautan langsung ke file audio (`.mp3` / `.ogg`
                          / `.m4a` melalui HTTPS).
                        </p>

                        <div className="mt-4">
                          <label
                            htmlFor="music-url-input"
                            className="mb-1.5 block text-xs font-semibold text-[#4E4840]"
                          >
                            URL Audio Langsung
                          </label>
                          <input
                            id="music-url-input"
                            type="url"
                            value={musicUrlInput}
                            onChange={(e) => setMusicUrlInput(e.target.value)}
                            placeholder="https://contoh.com/lagu-ulang-tahun.mp3"
                            className="w-full rounded-xl border border-[#2F2A25]/15 bg-[#FAF7F0] px-3.5 py-2.5 text-xs text-[#2F2A25] placeholder-[#9E968C] focus:border-[#668561] focus:outline-none"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={musicSaving || !musicUrlInput.trim()}
                        className="mt-4 w-full rounded-full bg-[#C48B59] py-2.5 text-xs font-semibold text-[#FCF9F2] hover:bg-[#AE7747] disabled:opacity-50 transition-colors"
                      >
                        {musicSaving
                          ? "Menyimpan Tautan..."
                          : "Simpan Tautan Audio"}
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </section>
          </div>
        </main>
      )}

      {/* Owner Share Modal (Always shares root "/" URL, never /dashboard) */}
      <ShareInviteModal
        open={shareModalOpen}
        variant="owner"
        onClose={() => setShareModalOpen(false)}
      />
    </div>
  );
}
