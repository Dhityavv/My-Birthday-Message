"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  BarChart3,
  Bell,
  Download,
  ExternalLink,
  Gift,
  Heart,
  KeyRound,
  Link as LinkIcon,
  Lock,
  LogOut,
  Music,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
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
  signInOwnerWithGoogle,
  signOutOwner,
} from "@/lib/firebase";
import { onAuthStateChanged, type User } from "firebase/auth";

interface OwnerDashboardModalProps {
  open: boolean;
  activeTab: "stats" | "history" | "music";
  onTabChange: (tab: "stats" | "history" | "music") => void;
  wishes: BirthdayWish[];
  musicConfig: MusicConfig;
  browserNotifEnabled: boolean;
  onRequestBrowserNotif: () => void;
  onMusicUpdated: (config: MusicConfig) => void;
  onFocusGift: (wish: BirthdayWish) => void;
  onClose: () => void;
}

export function OwnerDashboardModal({
  open,
  activeTab,
  onTabChange: setActiveTab,
  wishes,
  musicConfig,
  browserNotifEnabled,
  onRequestBrowserNotif,
  onMusicUpdated,
  onFocusGift,
  onClose,
}: OwnerDashboardModalProps) {
  // Server-verified PIN auth state (token kept strictly in React memory)
  const [pinMode, setPinMode] = useState<"loading" | "env" | "claimed" | "needs_setup">("loading");
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [pinError, setPinError] = useState("");
  const [pinBusy, setPinBusy] = useState(false);

  // History filter states
  const [searchQuery, setSearchQuery] = useState("");
  const [modelFilter, setModelFilter] = useState<number | "all">("all");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [historyNotice, setHistoryNotice] = useState<string | null>(null);

  // Firebase Google Owner Auth state (for direct Firestore delete authorization)
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Music Studio states
  const [musicTitle, setMusicTitle] = useState(musicConfig.title);
  const [musicUrlInput, setMusicUrlInput] = useState(
    musicConfig.sourceType === "url" && musicConfig.audioUrl
      ? musicConfig.audioUrl
      : ""
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [musicSaving, setMusicSaving] = useState(false);
  const [musicFeedback, setMusicFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    fetch("/api/admin/auth", {
      headers: sessionToken
        ? { Authorization: `Bearer ${sessionToken}` }
        : undefined,
    })
      .then((r) => r.json())
      .then((data: { mode?: "env" | "claimed" | "needs_setup"; authenticated?: boolean }) => {
        if (cancelled) return;
        setPinError("");
        setMusicFeedback(null);
        setHistoryNotice(null);
        setMusicTitle(musicConfig.title);
        setPinMode(data.mode || "needs_setup");
        if (!data.authenticated && sessionToken) {
          setSessionToken(null);
        }
      })
      .catch(() => {
        if (!cancelled) setPinMode("needs_setup");
      });

    return () => {
      cancelled = true;
    };
  }, [open, sessionToken, musicConfig.title]);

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

  // Cumulative statistics derived strictly from real Firestore wishes
  const stats = useMemo(() => {
    const totalGifts = wishes.length;
    const uniqueSenders = new Set(
      wishes.map((w) => w.senderName.trim().toLowerCase())
    ).size;
    const totalLikes = wishes.reduce((acc, w) => acc + (w.likes || 0), 0);

    const modelCounts = GIFT_MODELS.map((m) => ({
      model: m,
      count: wishes.filter((w) => w.giftModelIndex === m.index).length,
    }));

    const topModelEntry = [...modelCounts].sort((a, b) => b.count - a.count)[0];
    const topModelName =
      topModelEntry && topModelEntry.count > 0
        ? topModelEntry.model.shortName
        : "Belum ada";

    // Build chronological cumulative timeline buckets
    const chronological = [...wishes].sort(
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
  }, [wishes]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return wishes.filter((w) => {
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
  }, [wishes, searchQuery, modelFilter]);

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

    const rows = wishes.map((w) => [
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
      setHistoryNotice(`Terhubung sebagai ${user.email || "Pemilik"}.`);
    } catch {
      setHistoryNotice("Login Google dibatalkan atau gagal.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleDeleteWish(wishId: string) {
    setHistoryNotice(null);
    if (!firebaseUser) {
      setHistoryNotice(
        "Untuk menghapus kado secara permanen dari database cloud, klik tombol Tautkan Google Pemilik di atas terlebih dahulu."
      );
      return;
    }
    setDeletingId(wishId);
    try {
      await deleteWishAsAdmin(wishId);
      setHistoryNotice("Kado berhasil dihapus dari panggung dan riwayat.");
    } catch {
      setHistoryNotice(
        "Akun Google yang terhubung tidak memiliki izin hapus pemilik (pastikan akun pemilik yang benar)."
      );
    } finally {
      setDeletingId(null);
    }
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
      onMusicUpdated(data);
      setSelectedFile(null);
      setMusicFeedback({
        type: "ok",
        text: `Lagu "${data.title}" berhasil diunggah dan langsung aktif!`,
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
      onMusicUpdated(data);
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
        onMusicUpdated(data);
        setMusicTitle(data.title);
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
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2F2A25]/35 p-3 sm:p-6"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="pastel-panel flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl text-[#2F2A25]"
          >
            {/* Top Bar */}
            <div className="flex items-center justify-between gap-4 border-b border-[#2F2A25]/10 bg-[#FAF7F0] px-6 py-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EDF2EA] text-[#53704E]">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#6C655D]">
                    Dhitya · Chapter 18 / Ruang Pemilik
                  </p>
                  <h2 className="font-editorial truncate text-2xl font-semibold text-[#2F2A25]">
                    Dashboard Kado, Statistik &amp; Studio Lagu
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isUnlocked && (
                  <button
                    type="button"
                    onClick={() => setSessionToken(null)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#2F2A25]/12 bg-white px-3.5 py-2 text-xs font-medium text-[#6C655D] hover:text-[#2F2A25] transition-colors whitespace-nowrap"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>Kunci</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup dashboard pemilik"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2F2A25]/5 text-[#2F2A25] hover:bg-[#2F2A25]/10 transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Body: Locked PIN Gate vs Unlocked Workspace */}
            {!isUnlocked ? (
              <div className="flex flex-1 flex-col items-center justify-center px-6 py-12">
                <div className="w-full max-w-sm rounded-2xl border border-[#2F2A25]/10 bg-white p-6 sm:p-7">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EDF2EA] text-[#53704E]">
                    <KeyRound className="h-6 w-6" />
                  </div>

                  {pinMode === "loading" ? (
                    <p className="mt-4 text-center text-sm text-[#6C655D]">
                      Memeriksa status kunci pemilik...
                    </p>
                  ) : pinMode === "needs_setup" ? (
                    <>
                      <h3 className="font-editorial mt-4 text-center text-2xl font-semibold text-[#2F2A25]">
                        Buat PIN Pemilik Pertama Kali
                      </h3>
                      <p className="mt-1.5 text-center text-xs leading-relaxed text-[#6C655D]">
                        Karena PIN belum diatur, buat PIN rahasia khusus Dhitya
                        (4–16 angka/huruf) untuk melindungi riwayat kado dan
                        pengaturan lagu.
                      </p>

                      <form onSubmit={handlePinSubmit} className="mt-5 space-y-3">
                        <div>
                          <label
                            htmlFor="setup-pin"
                            className="mb-1 block text-xs font-semibold text-[#4E4840]"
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
                            className="mb-1 block text-xs font-semibold text-[#4E4840]"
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
                          className="w-full rounded-full bg-[#668561] py-2.5 text-xs font-semibold text-[#FCF9F2] hover:bg-[#53704E] disabled:opacity-60 transition-colors"
                        >
                          {pinBusy ? "Menyimpan PIN..." : "Simpan PIN & Masuk"}
                        </button>
                      </form>
                    </>
                  ) : (
                    <>
                      <h3 className="font-editorial mt-4 text-center text-2xl font-semibold text-[#2F2A25]">
                        Masukkan PIN Pemilik
                      </h3>
                      <p className="mt-1.5 text-center text-xs leading-relaxed text-[#6C655D]">
                        Halaman statistik kado, riwayat pengirim, dan studio
                        lagu hanya dapat dibuka dengan PIN rahasia Dhitya.
                      </p>

                      <form onSubmit={handlePinSubmit} className="mt-5 space-y-3">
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
                          className="w-full rounded-full bg-[#668561] py-2.5 text-xs font-semibold text-[#FCF9F2] hover:bg-[#53704E] disabled:opacity-60 transition-colors"
                        >
                          {pinBusy ? "Memeriksa PIN..." : "Buka Dashboard"}
                        </button>
                      </form>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-1 flex-col overflow-hidden md:flex-row">
                {/* Left Sidebar Navigation */}
                <nav className="flex shrink-0 gap-1 border-b border-[#2F2A25]/10 bg-[#F5F0E6]/70 p-3 md:w-56 md:flex-col md:border-b-0 md:border-r">
                  <button
                    type="button"
                    onClick={() => setActiveTab("stats")}
                    className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeTab === "stats"
                        ? "bg-[#668561] text-[#FCF9F2]"
                        : "text-[#57514A] hover:bg-[#2F2A25]/6 hover:text-[#2F2A25]"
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
                        : "text-[#57514A] hover:bg-[#2F2A25]/6 hover:text-[#2F2A25]"
                    }`}
                  >
                    <Gift className="h-4 w-4 shrink-0" />
                    <span>Riwayat Kado ({wishes.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab("music")}
                    className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeTab === "music"
                        ? "bg-[#668561] text-[#FCF9F2]"
                        : "text-[#57514A] hover:bg-[#2F2A25]/6 hover:text-[#2F2A25]"
                    }`}
                  >
                    <Music className="h-4 w-4 shrink-0" />
                    <span>Studio Lagu</span>
                  </button>

                  <div className="hidden md:mt-auto md:block md:border-t md:border-[#2F2A25]/10 md:pt-3">
                    <button
                      type="button"
                      onClick={onRequestBrowserNotif}
                      className="flex w-full items-center gap-2 rounded-xl border border-[#2F2A25]/10 bg-white/80 px-3 py-2 text-left text-[11.5px] font-medium text-[#4E4840] hover:bg-white transition-colors"
                    >
                      <Bell className="h-3.5 w-3.5 shrink-0 text-[#C48B59]" />
                      <span className="truncate">
                        {browserNotifEnabled
                          ? "Notifikasi Browser Aktif"
                          : "Aktifkan Notifikasi Tab"}
                      </span>
                    </button>
                  </div>
                </nav>

                {/* Main Content Viewport */}
                <div className="pastel-scroll flex-1 overflow-y-auto bg-[#FCF9F2] p-5 sm:p-7">
                  {/* TAB 1: CUMULATIVE STATISTICS */}
                  {activeTab === "stats" && (
                    <div className="space-y-7">
                      <div>
                        <h3 className="font-editorial text-2xl font-semibold text-[#2F2A25]">
                          Ringkasan Akumulasi Kado
                        </h3>
                        <p className="text-xs text-[#6C655D]">
                          Seluruh angka dihitung secara real-time dari ucapan
                          asli yang masuk.
                        </p>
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
                            Terkumpul secara akumulatif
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

                      {/* Cumulative Arrival Timeline */}
                      <div className="border-t border-[#2F2A25]/10 pt-6">
                        <h4 className="text-sm font-semibold text-[#2F2A25]">
                          Pertumbuhan Kumulatif Kado Masuk
                        </h4>
                        <p className="mt-0.5 text-xs text-[#6C655D]">
                          Menunjukkan pertambahan jumlah total kado dari waktu
                          ke waktu.
                        </p>

                        {stats.timeline.length === 0 ? (
                          <div className="mt-4 rounded-2xl border border-dashed border-[#2F2A25]/15 bg-[#F5F0E6]/60 px-6 py-8 text-center text-xs text-[#6C655D]">
                            Belum ada kado yang masuk. Grafik akumulasi akan
                            tumbuh otomatis begitu kado pertama diterima.
                          </div>
                        ) : (
                          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
                            {stats.timeline.map((point) => {
                              const pct = Math.max(
                                12,
                                Math.round(
                                  (point.cumulative / Math.max(1, stats.totalGifts)) *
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
                        <h4 className="text-sm font-semibold text-[#2F2A25]">
                          Distribusi 10 Model Kado 3D
                        </h4>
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

                  {/* TAB 2: GIFT HISTORY & SENDER DETAILS */}
                  {activeTab === "history" && (
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="font-editorial text-2xl font-semibold text-[#2F2A25]">
                            Riwayat Kado &amp; Detail Pengirim
                          </h3>
                          <p className="text-xs text-[#6C655D]">
                            Kelola semua ucapan masuk, cari pengirim, atau unduh
                            arsip kenangan.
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
                              <span className="max-w-[140px] truncate">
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
                                  : "Tautkan Google Pemilik"}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={handleExportCsv}
                            disabled={wishes.length === 0}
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
                            className="w-full rounded-xl border border-[#2F2A25]/12 bg-white py-2 pl-9 pr-3.5 text-xs text-[#2F2A25] placeholder-[#9E968C] focus:border-[#668561] focus:outline-none"
                          />
                        </div>
                        <select
                          aria-label="Filter berdasarkan model kado"
                          value={modelFilter === "all" ? "all" : String(modelFilter)}
                          onChange={(e) =>
                            setModelFilter(
                              e.target.value === "all"
                                ? "all"
                                : Number(e.target.value)
                            )
                          }
                          className="rounded-xl border border-[#2F2A25]/12 bg-white px-3.5 py-2 text-xs text-[#2F2A25] focus:border-[#668561] focus:outline-none"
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
                      {wishes.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-[#2F2A25]/15 bg-[#F5F0E6]/60 px-6 py-12 text-center">
                          <p className="font-editorial text-2xl font-semibold text-[#2F2A25]">
                            Belum Ada Riwayat Kado
                          </p>
                          <p className="mt-1 text-xs text-[#6C655D]">
                            Setiap kado yang dikirim temanmu akan langsung
                            tercatat lengkap beserta waktu dan detail
                            pengirimnya di sini.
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
                                  Aksi
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#2F2A25]/8">
                              {filteredHistory.map((w) => {
                                const model =
                                  GIFT_MODELS[w.giftModelIndex] ||
                                  GIFT_MODELS[0];
                                return (
                                  <tr
                                    key={w.id}
                                    className="hover:bg-[#FAF7F0]/70 transition-colors"
                                  >
                                    <td className="px-4 py-3 align-top">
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
                                    <td className="px-4 py-3 align-top whitespace-nowrap">
                                      <span className="inline-flex items-center gap-1.5 text-[#4E4840]">
                                        <span
                                          className="h-2.5 w-2.5 rounded-sm border border-black/15"
                                          style={{
                                            backgroundColor: model.boxHex,
                                          }}
                                        />
                                        <span>{model.shortName}</span>
                                      </span>
                                    </td>
                                    <td className="max-w-xs px-4 py-3 align-top text-[#3E3933]">
                                      <p className="line-clamp-3 leading-relaxed">
                                        {w.message}
                                      </p>
                                    </td>
                                    <td className="font-mono-tabular px-4 py-3 align-top text-right text-[11px] text-[#6C655D] whitespace-nowrap">
                                      <div>
                                        {formatIndonesianDateTime(w.createdAtMs)}
                                      </div>
                                      <div className="mt-0.5 text-[#9A5B2C]">
                                        ♥ {w.likes}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                                      <div className="inline-flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onFocusGift(w);
                                            onClose();
                                          }}
                                          title="Lihat di panggung 3D"
                                          className="rounded-lg border border-[#2F2A25]/12 p-1.5 text-[#53704E] hover:bg-[#EDF2EA] transition-colors"
                                        >
                                          <ExternalLink className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteWish(w.id)}
                                          disabled={deletingId === w.id}
                                          title="Hapus ucapan"
                                          className="rounded-lg border border-[#2F2A25]/12 p-1.5 text-[#B24B3F] hover:bg-[#FDF0EE] disabled:opacity-50 transition-colors"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 3: CUSTOM BIRTHDAY SONG STUDIO */}
                  {activeTab === "music" && (
                    <div className="space-y-6">
                      <div>
                        <h3 className="font-editorial text-2xl font-semibold text-[#2F2A25]">
                          Studio Lagu Ulang Tahun
                        </h3>
                        <p className="text-xs text-[#6C655D]">
                          Unggah file MP3 milikmu sendiri atau tempel tautan
                          audio langsung agar terdengar oleh semua pengunjung.
                        </p>
                      </div>

                      {/* Current Active Track Summary */}
                      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#668561]/30 bg-[#EDF2EA]/70 p-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#668561] text-[#FCF9F2]">
                            <Music className="h-5 w-5" />
                          </div>
                          <div>
                            <p className="text-[11px] font-medium text-[#53704E]">
                              Lagu Aktif Saat Ini ·{" "}
                              {musicConfig.sourceType === "piano"
                                ? "Piano Bawaan"
                                : musicConfig.sourceType === "upload"
                                  ? "File Unggahan"
                                  : "Tautan Audio"}
                            </p>
                            <p className="text-sm font-semibold text-[#2F2A25]">
                              {musicConfig.title}
                            </p>
                          </div>
                        </div>

                        {musicConfig.sourceType !== "piano" && (
                          <button
                            type="button"
                            onClick={handleResetToPiano}
                            disabled={musicSaving}
                            className="rounded-full border border-[#2F2A25]/15 bg-white px-3.5 py-1.5 text-xs font-medium text-[#4E4840] hover:bg-[#FAF7F0] transition-colors"
                          >
                            Pakai Piano Bawaan
                          </button>
                        )}
                      </div>

                      {musicConfig.audioUrl && (
                        <div className="rounded-2xl border border-[#2F2A25]/10 bg-white p-4">
                          <p className="mb-2 text-xs font-medium text-[#6C655D]">
                            Pratinjau Lagu Aktif
                          </p>
                          <audio
                            controls
                            src={musicConfig.audioUrl}
                            className="w-full"
                          />
                        </div>
                      )}

                      {musicFeedback && (
                        <div
                          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
                            musicFeedback.type === "ok"
                              ? "border-[#668561]/35 bg-[#EDF2EA] text-[#3B5437]"
                              : "border-[#B24B3F]/30 bg-[#FDF0EE] text-[#9A362B]"
                          }`}
                        >
                          {musicFeedback.text}
                        </div>
                      )}

                      {/* Shared Song Title Field */}
                      <div>
                        <label
                          htmlFor="custom-music-title"
                          className="mb-1.5 block text-xs font-semibold text-[#4E4840]"
                        >
                          Judul Lagu Tampilan
                        </label>
                        <input
                          id="custom-music-title"
                          type="text"
                          maxLength={60}
                          value={musicTitle}
                          onChange={(e) => setMusicTitle(e.target.value)}
                          placeholder="Misal: Selamat Ulang Tahun — Favorit Dhitya"
                          className="w-full rounded-xl border border-[#2F2A25]/15 bg-white px-3.5 py-2.5 text-sm text-[#2F2A25] focus:border-[#668561] focus:outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                        {/* Option A: Direct MP3 Upload */}
                        <form
                          onSubmit={handleUploadAudio}
                          className="flex flex-col justify-between rounded-2xl border border-[#2F2A25]/10 bg-white p-5"
                        >
                          <div>
                            <div className="flex items-center gap-2 text-sm font-semibold text-[#2F2A25]">
                              <Upload className="h-4 w-4 text-[#668561]" />
                              <span>Unggah File MP3 / Audio</span>
                            </div>
                            <p className="mt-1 text-xs text-[#6C655D]">
                              Pilih file dari perangkatmu (MP3, WAV, OGG, M4A —
                              maks. 12 MB).
                            </p>

                            <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#668561]/45 bg-[#FAF7F0] px-4 py-6 text-center hover:bg-[#EDF2EA]/60 transition-colors">
                              <Upload className="h-5 w-5 text-[#668561]" />
                              <span className="mt-2 text-xs font-semibold text-[#2F2A25]">
                                {selectedFile
                                  ? selectedFile.name
                                  : "Klik untuk pilih file audio"}
                              </span>
                              <span className="mt-0.5 text-[11px] text-[#8A8279]">
                                {selectedFile
                                  ? `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB`
                                  : "Format .mp3, .wav, .ogg, atau .m4a"}
                              </span>
                              <input
                                type="file"
                                accept=".mp3,.wav,.ogg,.m4a,audio/*"
                                onChange={(e) => {
                                  const f = e.target.files?.[0] || null;
                                  setSelectedFile(f);
                                  if (f && !musicTitle.trim()) {
                                    setMusicTitle(f.name.replace(/\.[^.]+$/, ""));
                                  }
                                }}
                                className="hidden"
                              />
                            </label>
                          </div>

                          <button
                            type="submit"
                            disabled={musicSaving || !selectedFile}
                            className="mt-4 w-full rounded-full bg-[#668561] py-2.5 text-xs font-semibold text-[#FCF9F2] hover:bg-[#53704E] disabled:opacity-50 transition-colors"
                          >
                            {musicSaving
                              ? "Mengunggah lagu..."
                              : "Unggah & Jadikan Lagu Utama"}
                          </button>
                        </form>

                        {/* Option B: Paste External Audio URL */}
                        <form
                          onSubmit={handleSaveAudioUrl}
                          className="flex flex-col justify-between rounded-2xl border border-[#2F2A25]/10 bg-white p-5"
                        >
                          <div>
                            <div className="flex items-center gap-2 text-sm font-semibold text-[#2F2A25]">
                              <LinkIcon className="h-4 w-4 text-[#C48B59]" />
                              <span>Tempel Tautan Audio</span>
                            </div>
                            <p className="mt-1 text-xs text-[#6C655D]">
                              Tempel tautan langsung ke file audio HTTPS (misal
                              tautan `.mp3` publik).
                            </p>

                            <div className="mt-4">
                              <label
                                htmlFor="custom-music-url"
                                className="mb-1.5 block text-xs font-medium text-[#4E4840]"
                              >
                                URL File Audio (https://)
                              </label>
                              <input
                                id="custom-music-url"
                                type="url"
                                value={musicUrlInput}
                                onChange={(e) =>
                                  setMusicUrlInput(e.target.value)
                                }
                                placeholder="https://contoh.com/lagu-ulang-tahun.mp3"
                                className="w-full rounded-xl border border-[#2F2A25]/15 bg-[#FAF7F0] px-3.5 py-2.5 text-xs text-[#2F2A25] placeholder-[#9E968C] focus:border-[#668561] focus:outline-none"
                              />
                            </div>
                          </div>

                          <button
                            type="submit"
                            disabled={musicSaving || !musicUrlInput.trim()}
                            className="mt-4 w-full rounded-full bg-[#C48B59] py-2.5 text-xs font-semibold text-[#FCF9F2] hover:bg-[#AD7747] disabled:opacity-50 transition-colors"
                          >
                            {musicSaving
                              ? "Menyimpan tautan..."
                              : "Simpan Tautan Audio"}
                          </button>
                        </form>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
