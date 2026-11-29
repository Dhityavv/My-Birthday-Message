import { NextRequest, NextResponse } from "next/server";
import {
  claimInitialPin,
  getPinMode,
  issueAdminSessionToken,
  verifyAdminSessionToken,
  verifyOwnerPin,
} from "@/lib/server-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const mode = getPinMode();
  const authenticated = verifyAdminSessionToken(
    req.headers.get("authorization")
  );
  return NextResponse.json(
    { mode, authenticated },
    { headers: { "Cache-Control": "no-store" } }
  );
}

// Simple in-memory rate limiter for PIN attempts (per IP).
const PIN_RATE_LIMIT = new Map<string, { count: number; resetAt: number }>();
const MAX_PIN_ATTEMPTS = 5;
const PIN_WINDOW_MS = 15 * 60 * 1000;

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

function checkPinRateLimit(req: NextRequest): { allowed: boolean; retryAfter?: number } {
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = PIN_RATE_LIMIT.get(ip);
  if (entry && entry.resetAt > now) {
    if (entry.count >= MAX_PIN_ATTEMPTS) {
      return { allowed: false, retryAfter: Math.ceil((entry.resetAt - now) / 1000) };
    }
  } else {
    PIN_RATE_LIMIT.set(ip, { count: 0, resetAt: now + PIN_WINDOW_MS });
  }
  return { allowed: true };
}

function recordPinFailure(req: NextRequest): void {
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = PIN_RATE_LIMIT.get(ip);
  if (entry && entry.resetAt > now) {
    entry.count += 1;
  } else {
    PIN_RATE_LIMIT.set(ip, { count: 1, resetAt: now + PIN_WINDOW_MS });
  }
}

export async function POST(req: NextRequest) {
  const limit = checkPinRateLimit(req);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Terlalu banyak percobaan. Coba lagi dalam ${limit.retryAfter} detik.` },
      { status: 429 }
    );
  }

  let body: { action?: string; pin?: string };
  try {
    body = (await req.json()) as { action?: string; pin?: string };
  } catch {
    return NextResponse.json(
      { error: "Format permintaan tidak valid." },
      { status: 400 }
    );
  }

  try {
    const action = body.action === "setup" ? "setup" : "login";
    const pin = typeof body.pin === "string" ? body.pin : "";

    if (action === "setup") {
      const result = claimInitialPin(pin);
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error || "Gagal mengatur PIN pemilik." },
          { status: 400 }
        );
      }
      const token = issueAdminSessionToken();
      return NextResponse.json({
        ok: true,
        token,
        mode: getPinMode(),
      });
    }

    if (getPinMode() === "needs_setup") {
      return NextResponse.json(
        { error: "PIN pemilik belum dibuat. Silakan buat PIN terlebih dahulu." },
        { status: 400 }
      );
    }

    if (!verifyOwnerPin(pin)) {
      recordPinFailure(req);
      return NextResponse.json(
        { error: "Kode PIN tidak sesuai. Coba periksa kembali ya." },
        { status: 401 }
      );
    }

    const token = issueAdminSessionToken();
    return NextResponse.json({
      ok: true,
      token,
      mode: getPinMode(),
    });
  } catch (err) {
    console.error("Admin auth error:", err);
    return NextResponse.json(
      { error: "Terjadi gangguan pada server saat memproses PIN. Coba lagi ya." },
      { status: 500 }
    );
  }
}
