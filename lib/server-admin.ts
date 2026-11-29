import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { MusicConfig } from "./types";
import firebaseConfig from "@/firebase-applet-config.json";

interface StoredPinRecord {
  saltHex: string;
  hashHex: string;
  createdAt: string;
}

interface MemoryStore {
  dataRoot?: string | null;
  sessionSecret?: Buffer;
  pinRecord?: StoredPinRecord | null;
  musicConfig?: MusicConfig | null;
  hiddenWishIds?: string[];
  uploadedAudio?: Map<string, Buffer>;
  replies?: Record<string, string>;
}

const globalStore = globalThis as unknown as {
  __dhityaAdminStore?: MemoryStore;
};

function getMemStore(): MemoryStore {
  if (!globalStore.__dhityaAdminStore) {
    globalStore.__dhityaAdminStore = {
      uploadedAudio: new Map<string, Buffer>(),
    };
  }
  return globalStore.__dhityaAdminStore;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

/**
 * Resolves a guaranteed-writable directory for server-side persistence.
 * Tries `<cwd>/data` first, and gracefully falls back to `os.tmpdir()/dhitya-chapter18-data`
 * when running in read-only production containers (e.g. Cloud Run standalone).
 */
function resolveWritableDataRoot(): string | null {
  const mem = getMemStore();
  if (mem.dataRoot !== undefined) {
    return mem.dataRoot;
  }

  const candidates = [
    path.resolve(process.cwd(), "data"),
    path.join(os.tmpdir(), "dhitya-chapter18-data"),
  ];

  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.mkdirSync(path.join(dir, "music"), { recursive: true });
      const probe = path.join(
        dir,
        `.probe_${process.pid}_${crypto.randomBytes(4).toString("hex")}`
      );
      fs.writeFileSync(probe, "ok", { mode: 0o600 });
      fs.unlinkSync(probe);
      mem.dataRoot = dir;
      return dir;
    } catch {
      // Try next writable candidate
    }
  }

  mem.dataRoot = null;
  return null;
}

function getDataPaths() {
  const root = resolveWritableDataRoot();
  if (!root) return null;
  return {
    root,
    pinFile: path.join(root, "admin-pin.json"),
    secretFile: path.join(root, ".session-secret"),
    musicDir: path.join(root, "music"),
    musicConfigFile: path.join(root, "music-config.json"),
    hiddenWishesFile: path.join(root, "hidden-wishes.json"),
  };
}

function getSessionSecret(): Buffer {
  const mem = getMemStore();
  if (mem.sessionSecret) return mem.sessionSecret;

  // Prefer a shared secret from the environment so all instances agree.
  const envSecret = process.env.ADMIN_SESSION_SECRET?.trim();
  if (envSecret) {
    mem.sessionSecret = Buffer.from(envSecret, "utf8");
    return mem.sessionSecret;
  }

  const paths = getDataPaths();
  if (paths) {
    try {
      if (fs.existsSync(paths.secretFile)) {
        const hex = fs.readFileSync(paths.secretFile, "utf8").trim();
        if (/^[a-f0-9]{64}$/i.test(hex)) {
          mem.sessionSecret = Buffer.from(hex, "hex");
          return mem.sessionSecret;
        }
      }
      const fresh = crypto.randomBytes(32);
      try {
        fs.writeFileSync(paths.secretFile, fresh.toString("hex"), {
          mode: 0o600,
          flag: "wx",
        });
        mem.sessionSecret = fresh;
        return fresh;
      } catch {
        // Another worker created it concurrently — read theirs
        if (fs.existsSync(paths.secretFile)) {
          const hex = fs.readFileSync(paths.secretFile, "utf8").trim();
          if (/^[a-f0-9]{64}$/i.test(hex)) {
            mem.sessionSecret = Buffer.from(hex, "hex");
            return mem.sessionSecret;
          }
        }
      }
    } catch {
      // Fall back to in-memory ephemeral secret
    }
  }

  mem.sessionSecret = crypto.randomBytes(32);
  return mem.sessionSecret;
}

function hashPin(pin: string, saltHex: string): string {
  return crypto.scryptSync(pin, saltHex, 64).toString("hex");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function readStoredPinRecord(): StoredPinRecord | null {
  const paths = getDataPaths();
  if (paths) {
    try {
      if (fs.existsSync(paths.pinFile)) {
        const raw = fs.readFileSync(paths.pinFile, "utf8");
        const parsed = JSON.parse(raw) as StoredPinRecord;
        if (parsed.saltHex && parsed.hashHex) {
          getMemStore().pinRecord = parsed;
          return parsed;
        }
      }
    } catch {
      // Fall back to memory copy if present
    }
  }
  return getMemStore().pinRecord ?? null;
}

export function getPinMode(): "claimed" | "needs_setup" {
  const existing = readStoredPinRecord();
  return existing ? "claimed" : "needs_setup";
}

export function claimInitialPin(pin: string): { ok: boolean; error?: string } {
  if (getPinMode() !== "needs_setup") {
    return {
      ok: false,
      error: "PIN pemilik sudah terkunci dan tidak dapat dibuat ulang.",
    };
  }

  const clean = pin.trim();
  if (clean.length < 4 || clean.length > 16) {
    return { ok: false, error: "PIN harus terdiri dari 4 hingga 16 karakter." };
  }

  const saltHex = crypto.randomBytes(16).toString("hex");
  const hashHex = hashPin(clean, saltHex);
  const record: StoredPinRecord = {
    saltHex,
    hashHex,
    createdAt: new Date().toISOString(),
  };

  const paths = getDataPaths();
  if (paths) {
    try {
      // Atomic exclusive create (wx) prevents any race or overwrite
      fs.writeFileSync(paths.pinFile, JSON.stringify(record, null, 2), {
        mode: 0o600,
        flag: "wx",
      });
      getMemStore().pinRecord = record;
      return { ok: true };
    } catch (err: unknown) {
      const code =
        err && typeof err === "object" && "code" in err
          ? String((err as { code?: unknown }).code)
          : "";
      if (code === "EEXIST") {
        return {
          ok: false,
          error: "PIN pemilik sudah diatur sebelumnya dan terkunci permanen.",
        };
      }
      // If disk write unexpectedly failed, persist in memory store so login works
    }
  }

  const mem = getMemStore();
  if (mem.pinRecord) {
    return {
      ok: false,
      error: "PIN pemilik sudah diatur sebelumnya dan terkunci permanen.",
    };
  }
  mem.pinRecord = record;
  return { ok: true };
}

export function verifyOwnerPin(pin: string): boolean {
  const clean = pin.trim();
  if (!clean) return false;

  const parsed = readStoredPinRecord();
  if (!parsed || !parsed.saltHex || !parsed.hashHex) {
    return false;
  }

  try {
    const candidate = hashPin(clean, parsed.saltHex);
    return safeEqual(candidate, parsed.hashHex);
  } catch {
    return false;
  }
}

export function issueAdminSessionToken(): string {
  const secret = getSessionSecret();
  const payload = JSON.stringify({
    role: "owner",
    exp: Date.now() + SESSION_TTL_MS,
    nonce: crypto.randomBytes(8).toString("hex"),
  });
  const payloadB64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(payloadB64)
    .digest("base64url");
  return `${payloadB64}.${sig}`;
}

export function verifyAdminSessionToken(authHeader: string | null): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sig] = parts;
  const secret = getSessionSecret();
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(payloadB64)
    .digest("base64url");
  if (!safeEqual(sig, expectedSig)) return false;

  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as { role?: string; exp?: number };
    return (
      decoded.role === "owner" &&
      typeof decoded.exp === "number" &&
      decoded.exp > Date.now()
    );
  } catch {
    return false;
  }
}

export const DEFAULT_MUSIC_CONFIG: MusicConfig = {
  title: "Piano Hangat Chapter 18",
  sourceType: "piano",
  audioUrl: null,
  updatedAt: new Date(0).toISOString(),
};

export function readMusicConfig(): MusicConfig {
  const paths = getDataPaths();
  if (paths) {
    try {
      if (fs.existsSync(paths.musicConfigFile)) {
        const raw = fs.readFileSync(paths.musicConfigFile, "utf8");
        const parsed = JSON.parse(raw) as MusicConfig;
        if (parsed.sourceType && parsed.title) {
          getMemStore().musicConfig = parsed;
          return parsed;
        }
      }
    } catch {
      // fall through
    }
  }
  return getMemStore().musicConfig ?? DEFAULT_MUSIC_CONFIG;
}

export function writeMusicConfig(config: MusicConfig): void {
  getMemStore().musicConfig = config;
  const paths = getDataPaths();
  if (paths) {
    try {
      fs.writeFileSync(paths.musicConfigFile, JSON.stringify(config, null, 2));
    } catch {
      // memory store already updated
    }
  }
}

export function validateExternalAudioUrl(rawUrl: string): {
  valid: boolean;
  url?: string;
  error?: string;
} {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") {
      return {
        valid: false,
        error: "Gunakan tautan https:// yang valid.",
      };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "0.0.0.0" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return {
        valid: false,
        error: "Tautan lokal atau privat tidak diizinkan.",
      };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return { valid: false, error: "Format tautan audio tidak valid." };
  }
}

export const ALLOWED_AUDIO_EXTS = new Set([".mp3", ".wav", ".ogg", ".m4a"]);

export function saveUploadedAudioFile(
  buffer: Buffer,
  originalName: string
): string {
  const ext = path.extname(originalName).toLowerCase();
  const safeExt = ALLOWED_AUDIO_EXTS.has(ext) ? ext : ".mp3";
  const fileName = `track_${Date.now()}_${crypto
    .randomBytes(4)
    .toString("hex")}${safeExt}`;

  const mem = getMemStore();
  mem.uploadedAudio?.clear();
  mem.uploadedAudio?.set(fileName, buffer);

  const paths = getDataPaths();
  if (paths) {
    const target = path.resolve(paths.musicDir, fileName);
    if (!target.startsWith(paths.musicDir + path.sep)) {
      throw new Error("Invalid file destination");
    }

    try {
      const existingFiles = fs.readdirSync(paths.musicDir);
      for (const f of existingFiles) {
        if (!f.startsWith("track_")) continue;
        const fPath = path.resolve(paths.musicDir, f);
        if (fPath.startsWith(paths.musicDir + path.sep)) {
          fs.unlinkSync(fPath);
        }
      }
    } catch {
      // ignore cleanup failure
    }

    try {
      fs.writeFileSync(target, buffer);
    } catch {
      // memory store holds buffer as fallback
    }
  }

  return fileName;
}

export function readUploadedAudioBuffer(fileName: string): {
  buffer: Buffer;
  ext: string;
} | null {
  if (!/^[a-zA-Z0-9_\-]+\.(mp3|wav|ogg|m4a)$/.test(fileName)) {
    return null;
  }
  const ext = path.extname(fileName).toLowerCase();
  const paths = getDataPaths();
  if (paths) {
    const resolved = path.resolve(paths.musicDir, fileName);
    if (
      resolved.startsWith(paths.musicDir + path.sep) &&
      fs.existsSync(resolved)
    ) {
      try {
        return { buffer: fs.readFileSync(resolved), ext };
      } catch {
        // fall back to memory
      }
    }
  }
  const memBuf = getMemStore().uploadedAudio?.get(fileName);
  if (memBuf) {
    return { buffer: memBuf, ext };
  }
  return null;
}

const SAFE_WISH_ID_RE = /^[a-zA-Z0-9_\-]{1,128}$/;

export function readHiddenWishIds(): string[] {
  const paths = getDataPaths();
  if (paths) {
    try {
      if (fs.existsSync(paths.hiddenWishesFile)) {
        const raw = fs.readFileSync(paths.hiddenWishesFile, "utf8");
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(
            (id): id is string =>
              typeof id === "string" && SAFE_WISH_ID_RE.test(id)
          );
          getMemStore().hiddenWishIds = valid;
          return valid;
        }
      }
    } catch {
      // fall back to memory
    }
  }
  return getMemStore().hiddenWishIds ?? [];
}

function writeHiddenWishIds(ids: string[]): void {
  getMemStore().hiddenWishIds = ids;
  const paths = getDataPaths();
  if (paths) {
    try {
      fs.writeFileSync(paths.hiddenWishesFile, JSON.stringify(ids, null, 2));
    } catch {
      // memory store already updated
    }
  }
}

export function hideWishId(wishId: string): { ok: boolean; ids: string[] } {
  if (!SAFE_WISH_ID_RE.test(wishId)) {
    return { ok: false, ids: readHiddenWishIds() };
  }
  const current = new Set(readHiddenWishIds());
  current.add(wishId);
  const next = Array.from(current);
  writeHiddenWishIds(next);
  return { ok: true, ids: next };
}

export function readReplies(): Record<string, string> {
  const paths = getDataPaths();
  if (paths) {
    try {
      const file = path.join(paths.root, "replies.json");
      if (fs.existsSync(file)) {
        const raw = fs.readFileSync(file, "utf8");
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const out: Record<string, string> = {};
          for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
            if (typeof v === "string") out[k] = v;
          }
          getMemStore().replies = out;
          return out;
        }
      }
    } catch {
      // fall through
    }
  }
  return getMemStore().replies ?? {};
}

export function writeReply(wishId: string, text: string): void {
  const current = readReplies();
  current[wishId] = text.trim().slice(0, 500);
  getMemStore().replies = current;
  const paths = getDataPaths();
  if (paths) {
    try {
      fs.writeFileSync(
        path.join(paths.root, "replies.json"),
        JSON.stringify(current, null, 2)
      );
    } catch {
      // memory store already updated
    }
  }
}

export function restoreWishId(wishId: string): { ok: boolean; ids: string[] } {
  if (!SAFE_WISH_ID_RE.test(wishId)) {
    return { ok: false, ids: readHiddenWishIds() };
  }
  const next = readHiddenWishIds().filter((id) => id !== wishId);
  writeHiddenWishIds(next);
  return { ok: true, ids: next };
}

export const OWNER_EMAIL = "dhityanurhadi3011@gmail.com";

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ email: string; emailVerified: boolean; uid: string } | null> {
  if (!idToken) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseConfig.apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean; localId?: string }>;
    };
    const u = data.users?.[0];
    if (!u || !u.email) return null;
    return {
      email: u.email,
      emailVerified: Boolean(u.emailVerified),
      uid: u.localId || "",
    };
  } catch {
    return null;
  }
}

export function isOwnerIdentity(info: {
  email: string;
  emailVerified: boolean;
} | null): boolean {
  return (
    !!info &&
    info.emailVerified === true &&
    info.email.toLowerCase() === OWNER_EMAIL.toLowerCase()
  );
}
