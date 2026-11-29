import { NextRequest, NextResponse } from "next/server";
import {
  ALLOWED_AUDIO_EXTS,
  DEFAULT_MUSIC_CONFIG,
  isOwnerIdentity,
  readMusicConfig,
  saveUploadedAudioFile,
  validateExternalAudioUrl,
  verifyFirebaseIdToken,
  writeMusicConfig,
} from "@/lib/server-admin";
import path from "node:path";

const MAX_AUDIO_BYTES = 12 * 1024 * 1024; // 12 MB
const ALLOWED_AUDIO_MIMES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/aac",
]);

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const config = readMusicConfig();
  return NextResponse.json(config, {
    headers: { "Cache-Control": "no-store" },
  });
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

  const contentType = req.headers.get("content-type") || "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      const rawTitle = formData.get("title");

      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "Pilih file audio (MP3, WAV, OGG, atau M4A) terlebih dahulu." },
          { status: 400 }
        );
      }

      if (file.size <= 0 || file.size > MAX_AUDIO_BYTES) {
        return NextResponse.json(
          { error: "Ukuran file audio maksimal 12 MB." },
          { status: 400 }
        );
      }

      const ext = path.extname(file.name).toLowerCase();
      const mime = file.type.toLowerCase();
      if (!ALLOWED_AUDIO_EXTS.has(ext)) {
        return NextResponse.json(
          { error: "Format audio harus MP3, WAV, OGG, atau M4A." },
          { status: 400 }
        );
      }
      if (mime && !ALLOWED_AUDIO_MIMES.has(mime)) {
        return NextResponse.json(
          { error: "Tipe MIME audio tidak dikenali." },
          { status: 400 }
        );
      }

      const arrayBuf = await file.arrayBuffer();
      const fileName = saveUploadedAudioFile(Buffer.from(arrayBuf), file.name);
      const fallbackTitle = file.name.replace(/\.[^.]+$/, "").slice(0, 60);
      const title =
        typeof rawTitle === "string" && rawTitle.trim().length > 0
          ? rawTitle.trim().slice(0, 60)
          : fallbackTitle || "Lagu Ulang Tahun Dhitya";

      const nextConfig = {
        title,
        sourceType: "upload" as const,
        audioUrl: `/api/music/file/${fileName}`,
        updatedAt: new Date().toISOString(),
      };
      writeMusicConfig(nextConfig);
      return NextResponse.json(nextConfig);
    }

    const body = (await req.json()) as {
      sourceType?: string;
      title?: string;
      audioUrl?: string;
    };

    if (body.sourceType === "piano") {
      const nextConfig = {
        ...DEFAULT_MUSIC_CONFIG,
        title:
          typeof body.title === "string" && body.title.trim()
            ? body.title.trim().slice(0, 60)
            : DEFAULT_MUSIC_CONFIG.title,
        updatedAt: new Date().toISOString(),
      };
      writeMusicConfig(nextConfig);
      return NextResponse.json(nextConfig);
    }

    if (body.sourceType === "url") {
      const check = validateExternalAudioUrl(String(body.audioUrl || ""));
      if (!check.valid || !check.url) {
        return NextResponse.json(
          { error: check.error || "Tautan audio tidak valid." },
          { status: 400 }
        );
      }
      const title =
        typeof body.title === "string" && body.title.trim()
          ? body.title.trim().slice(0, 60)
          : "Lagu Kustom Dhitya";

      const nextConfig = {
        title,
        sourceType: "url" as const,
        audioUrl: check.url,
        updatedAt: new Date().toISOString(),
      };
      writeMusicConfig(nextConfig);
      return NextResponse.json(nextConfig);
    }

    return NextResponse.json(
      { error: "Tipe sumber lagu tidak dikenali." },
      { status: 400 }
    );
  } catch {
    return NextResponse.json(
      { error: "Gagal menyimpan pengaturan lagu." },
      { status: 500 }
    );
  }
}
