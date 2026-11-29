import { NextRequest, NextResponse } from "next/server";
import {
  hideWishId,
  readHiddenWishIds,
  restoreWishId,
  verifyAdminSessionToken,
} from "@/lib/server-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    { ids: readHiddenWishIds() },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  if (!verifyAdminSessionToken(req.headers.get("authorization"))) {
    return NextResponse.json(
      { error: "Akses ditolak. Silakan masuk dengan PIN pemilik terlebih dahulu." },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json()) as {
      action?: string;
      wishId?: string;
    };
    const wishId = typeof body.wishId === "string" ? body.wishId.trim() : "";
    if (!wishId) {
      return NextResponse.json(
        { error: "ID kado tidak valid." },
        { status: 400 }
      );
    }

    const result =
      body.action === "restore" ? restoreWishId(wishId) : hideWishId(wishId);

    if (!result.ok) {
      return NextResponse.json(
        { error: "Format ID kado tidak valid." },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, ids: result.ids });
  } catch {
    return NextResponse.json(
      { error: "Permintaan moderasi tidak valid." },
      { status: 400 }
    );
  }
}
