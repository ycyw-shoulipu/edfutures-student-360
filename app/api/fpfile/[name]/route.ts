import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";

export const dynamic = "force-dynamic";

/**
 * FilmProd 作品附件服务：attachments 表的 stored_name → data/uploads/ 下的文件。
 * 仅接受纯文件名（拒绝任何路径分隔符），图片/PDF/视频内联预览，其余下载。只读。
 */
const BASE = path.resolve(process.cwd(), "..", "FilmProd2026/data/uploads");

const INLINE_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params; // Next 已做 URL 解码
  if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) {
    return new NextResponse("Not found", { status: 404 });
  }
  const file = path.join(BASE, name);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return new NextResponse("Not found", { status: 404 });
  }
  const ext = path.extname(file).toLowerCase();
  const mime = INLINE_MIME[ext];
  const stream = Readable.toWeb(fs.createReadStream(file)) as ReadableStream;
  return new NextResponse(stream, {
    headers: {
      "Content-Type": mime ?? "application/octet-stream",
      "Content-Length": String(fs.statSync(file).size),
      "Content-Disposition": `${mime ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, max-age=300",
    },
  });
}
