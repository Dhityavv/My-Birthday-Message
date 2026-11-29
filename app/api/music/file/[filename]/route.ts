import { NextRequest, NextResponse } from "next/server";
import { readUploadedAudioBuffer } from "@/lib/server-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIME_BY_EXT: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
};

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const { filename } = await context.params;
  const audio = readUploadedAudioBuffer(filename);
  if (!audio) {
    return NextResponse.json(
      { error: "File audio tidak ditemukan." },
      { status: 404 }
    );
  }

  const contentType = MIME_BY_EXT[audio.ext] || "audio/mpeg";
  const bodyBytes = new Uint8Array(audio.buffer);

  return new NextResponse(bodyBytes, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(audio.buffer.length),
      "Cache-Control": "public, max-age=3600",
      "Accept-Ranges": "bytes",
    },
  });
}
