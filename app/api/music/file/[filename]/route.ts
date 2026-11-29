import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { resolveUploadedAudioPath } from "@/lib/server-admin";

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
  const resolved = resolveUploadedAudioPath(filename);
  if (!resolved) {
    return NextResponse.json(
      { error: "File audio tidak ditemukan." },
      { status: 404 }
    );
  }

  const ext = path.extname(resolved).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || "audio/mpeg";
  const fileBuf = fs.readFileSync(resolved);

  return new NextResponse(fileBuf, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(fileBuf.length),
      "Cache-Control": "public, max-age=3600",
      "Accept-Ranges": "bytes",
    },
  });
}
