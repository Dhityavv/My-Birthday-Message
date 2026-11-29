import { NextRequest, NextResponse } from "next/server";
import {
  claimInitialPin,
  getPinMode,
  issueAdminSessionToken,
  verifyAdminSessionToken,
  verifyOwnerPin,
} from "@/lib/server-admin";

export async function GET(req: NextRequest) {
  const mode = getPinMode();
  const authenticated = verifyAdminSessionToken(
    req.headers.get("authorization")
  );
  return NextResponse.json({
    mode,
    authenticated,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: string;
      pin?: string;
    };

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
  } catch {
    return NextResponse.json(
      { error: "Permintaan tidak valid." },
      { status: 400 }
    );
  }
}
