import { NextRequest, NextResponse } from "next/server";
import {
  isOwnerIdentity,
  readReplies,
  verifyFirebaseIdToken,
  writeReply,
} from "@/lib/server-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const replies = readReplies();
  return NextResponse.json(
    { replies },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const identity = await verifyFirebaseIdToken(token);
  if (!isOwnerIdentity(identity)) {
    return NextResponse.json(
      { error: "Akses ditolak. Silakan login dengan akun Google pemilik." },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json()) as { wishId?: string; reply?: string };
    const wishId = typeof body.wishId === "string" ? body.wishId.trim() : "";
    const reply = typeof body.reply === "string" ? body.reply : "";
    if (!wishId || !reply.trim()) {
      return NextResponse.json(
        { error: "ID kado dan balasan wajib diisi." },
        { status: 400 }
      );
    }
    writeReply(wishId, reply);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Gagal menyimpan balasan." },
      { status: 500 }
    );
  }
}