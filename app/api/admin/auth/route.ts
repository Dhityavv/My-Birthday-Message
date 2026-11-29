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

export async function POST(req: NextRequest) {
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
