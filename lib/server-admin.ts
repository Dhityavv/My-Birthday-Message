import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { MusicConfig } from "./types";

const DATA_ROOT = path.resolve(process.cwd(), "data");
const PIN_FILE = path.join(DATA_ROOT, "admin-pin.json");
const MUSIC_DIR = path.join(DATA_ROOT, "music");
const MUSIC_CONFIG_FILE = path.join(DATA_ROOT, "music-config.json");
const HIDDEN_WISHES_FILE = path.join(DATA_ROOT, "hidden-wishes.json");

// Ephemeral in-memory signing secret (never hardcoded or exposed)
const globalForSecret = globalThis as unknown as {
  __dhityaSessionSecret?: Buffer;
};
if (!globalForSecret.__dhityaSessionSecret) {
  globalForSecret.__dhityaSessionSecret = crypto.randomBytes(32);
}
const SESSION_SECRET = globalForSecret.__dhityaSessionSecret;
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

interface StoredPinRecord {
  saltHex: string;
  hashHex: string;
  createdAt: string;
}

function ensureDataDirs(): void {
  if (!fs.existsSync(DATA_ROOT)) {
    fs.mkdirSync(DATA_ROOT, { recursive: true });
  }
  if (!fs.existsSync(MUSIC_DIR)) {
    fs.mkdirSync(MUSIC_DIR, { recursive: true });
  }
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

export function getPinMode(): "env" | "claimed" | "needs_setup" {
  const envPin = process.env.DASHBOARD_PIN?.trim();
  if (envPin && envPin.length >= 4) {
    return "env";
  }
  if (fs.existsSync(PIN_FILE)) {
    return "claimed";
  }
  return "needs_setup";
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
  ensureDataDirs();
  const saltHex = crypto.randomBytes(16).toString("hex");
  const hashHex = hashPin(clean, saltHex);
  const record: StoredPinRecord = {
    saltHex,
    hashHex,
    createdAt: new Date().toISOString(),
  };
  try {
    // Atomic exclusive create (wx) prevents any race or overwrite
    fs.writeFileSync(PIN_FILE, JSON.stringify(record, null, 2), {
      mode: 0o600,
      flag: "wx",
    });
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "PIN pemilik sudah diatur sebelumnya dan terkunci permanen.",
    };
  }
}

export function verifyOwnerPin(pin: string): boolean {
  const clean = pin.trim();
  if (!clean) return false;

  const envPin = process.env.DASHBOARD_PIN?.trim();
  if (envPin && envPin.length >= 4) {
    return safeEqual(clean, envPin);
  }

  if (!fs.existsSync(PIN_FILE)) {
    return false;
  }

  try {
    const raw = fs.readFileSync(PIN_FILE, "utf8");
    const parsed = JSON.parse(raw) as StoredPinRecord;
    if (!parsed.saltHex || !parsed.hashHex) return false;
    const candidate = hashPin(clean, parsed.saltHex);
    return safeEqual(candidate, parsed.hashHex);
  } catch {
    return false;
  }
}

export function issueAdminSessionToken(): string {
  const payload = JSON.stringify({
    role: "owner",
    exp: Date.now() + SESSION_TTL_MS,
    nonce: crypto.randomBytes(8).toString("hex"),
  });
  const payloadB64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", SESSION_SECRET)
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
  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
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
  try {
    if (!fs.existsSync(MUSIC_CONFIG_FILE)) {
      return DEFAULT_MUSIC_CONFIG;
    }
    const raw = fs.readFileSync(MUSIC_CONFIG_FILE, "utf8");
    const parsed = JSON.parse(raw) as MusicConfig;
    if (!parsed.sourceType || !parsed.title) return DEFAULT_MUSIC_CONFIG;
    return parsed;
  } catch {
    return DEFAULT_MUSIC_CONFIG;
  }
}

export function writeMusicConfig(config: MusicConfig): void {
  ensureDataDirs();
  fs.writeFileSync(MUSIC_CONFIG_FILE, JSON.stringify(config, null, 2));
}

export function validateExternalAudioUrl(rawUrl: string): {
  valid: boolean;
  url?: string;
  error?: string;
} {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return {
        valid: false,
        error: "Gunakan tautan https:// atau http:// yang valid.",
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
  ensureDataDirs();
  const ext = path.extname(originalName).toLowerCase();
  const safeExt = ALLOWED_AUDIO_EXTS.has(ext) ? ext : ".mp3";
  const fileName = `track_${Date.now()}_${crypto
    .randomBytes(4)
    .toString("hex")}${safeExt}`;
  const target = path.resolve(MUSIC_DIR, fileName);

  if (!target.startsWith(MUSIC_DIR + path.sep)) {
    throw new Error("Invalid file destination");
  }

  try {
    const existingFiles = fs.readdirSync(MUSIC_DIR);
    for (const f of existingFiles) {
      const fPath = path.resolve(MUSIC_DIR, f);
      if (fPath.startsWith(MUSIC_DIR + path.sep)) {
        fs.unlinkSync(fPath);
      }
    }
  } catch {
    // ignore cleanup failure
  }

  fs.writeFileSync(target, buffer);
  return fileName;
}

export function resolveUploadedAudioPath(fileName: string): string | null {
  if (!/^[a-zA-Z0-9_\-]+\.(mp3|wav|ogg|m4a)$/.test(fileName)) {
    return null;
  }
  const resolved = path.resolve(MUSIC_DIR, fileName);
  if (!resolved.startsWith(MUSIC_DIR + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) {
    return null;
  }
  return resolved;
}

const SAFE_WISH_ID_RE = /^[a-zA-Z0-9_\-]{1,128}$/;

export function readHiddenWishIds(): string[] {
  try {
    if (!fs.existsSync(HIDDEN_WISHES_FILE)) {
      return [];
    }
    const raw = fs.readFileSync(HIDDEN_WISHES_FILE, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (id): id is string => typeof id === "string" && SAFE_WISH_ID_RE.test(id)
    );
  } catch {
    return [];
  }
}

export function hideWishId(wishId: string): { ok: boolean; ids: string[] } {
  if (!SAFE_WISH_ID_RE.test(wishId)) {
    return { ok: false, ids: readHiddenWishIds() };
  }
  ensureDataDirs();
  const current = new Set(readHiddenWishIds());
  current.add(wishId);
  const next = Array.from(current);
  fs.writeFileSync(HIDDEN_WISHES_FILE, JSON.stringify(next, null, 2));
  return { ok: true, ids: next };
}

export function restoreWishId(wishId: string): { ok: boolean; ids: string[] } {
  if (!SAFE_WISH_ID_RE.test(wishId)) {
    return { ok: false, ids: readHiddenWishIds() };
  }
  ensureDataDirs();
  const next = readHiddenWishIds().filter((id) => id !== wishId);
  fs.writeFileSync(HIDDEN_WISHES_FILE, JSON.stringify(next, null, 2));
  return { ok: true, ids: next };
}
