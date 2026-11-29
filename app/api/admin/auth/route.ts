import { NextRequest, NextResponse } from "next/server";
import {
  isOwnerIdentity,
  verifyFirebaseIdToken,
} from "@/lib/server-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const identity = await verifyFirebaseIdToken(token);
  const authenticated = isOwnerIdentity(identity);
  return NextResponse.json(
    { mode: "google", authenticated },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  // Login is handled client-side via Firebase Google Auth.
  // This endpoint only verifies an ID token and reports owner status.
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const identity = await verifyFirebaseIdToken(token);
  if (!isOwnerIdentity(identity)) {
    return NextResponse.json(
      { error: "Akun Google tidak terverifikasi sebagai pemilik." },
      { status: 401 }
    );
  }
  return NextResponse.json({ ok: true, mode: "google", authenticated: true });
}