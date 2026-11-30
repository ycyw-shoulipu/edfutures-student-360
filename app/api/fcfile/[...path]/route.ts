import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";

export const dynamic = "force-dynamic";

/**
 * FutureCity 作品文件服务：浏览器可内联显示的类型（图片/PDF/视频）直接预览，
 * 其余（docx/pptx 等）以附件形式下载。仅放行 teams 目录内的文件，
 * resolve 后校验前缀防路径穿越。只读，不提供任何写入口。
 */
const BASE = path.resolve(process.cwd(), "..", "Future-city/public/files/teams");

const INLINE_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".mp4": "video/mp4",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path: segs } = await params; // Next 已做 URL 解码
  const file = path.resolve(BASE, ...segs);
  if (
    !file.startsWith(BASE + path.sep) ||
    !fs.existsSync(file) ||
    !fs.statSync(file).isFile()
  ) {
    return new NextResponse("Not found", { status: 404 });
  }
  const ext = path.extname(file).toLowerCase();
  const mime = INLINE_MIME[ext];
  const name = encodeURIComponent(path.basename(file));
  const stream = Readable.toWeb(fs.createReadStream(file)) as ReadableStream;
  return new NextResponse(stream, {
    headers: {
      "Content-Type": mime ?? "application/octet-stream",
      "Content-Length": String(fs.statSync(file).size),
      "Content-Disposition": `${mime ? "inline" : "attachment"}; filename*=UTF-8''${name}`,
      "Cache-Control": "private, max-age=300",
    },
  });
}
