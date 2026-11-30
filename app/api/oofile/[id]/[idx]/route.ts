import { NextResponse } from "next/server";
import Database from "better-sqlite3";
import path from "node:path";

export const dynamic = "force-dynamic";

/**
 * OceaniaOne 项目提交附件：文件以 base64 dataUrl 内嵌在 project_submissions.document_files
 * （JSON 数组）里，没有磁盘文件——此路由按 提交id+序号 从库中解码输出。只读。
 */
const DB_PATH = path.resolve(process.cwd(), "..", "OceaniaOne2026/server/data/oceaniaone.db");

const INLINE_MIME = new Set(["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp"]);

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; idx: string }> },
) {
  const { id, idx } = await params;
  const subId = Number(id), fileIdx = Number(idx);
  if (!Number.isInteger(subId) || !Number.isInteger(fileIdx) || fileIdx < 0) {
    return new NextResponse("Not found", { status: 404 });
  }
  const db = new Database(DB_PATH, { readonly: true, fileMustExist: true });
  try {
    const row = db
      .prepare("SELECT document_files FROM project_submissions WHERE id = ?")
      .get(subId) as { document_files?: string } | undefined;
    if (!row?.document_files) return new NextResponse("Not found", { status: 404 });
    const files = JSON.parse(row.document_files);
    const f = Array.isArray(files) ? files[fileIdx] : null;
    const m = /^data:([^;,]+);base64,(.+)$/s.exec(String(f?.dataUrl ?? ""));
    if (!f || !m) return new NextResponse("Not found", { status: 404 });
    const mime = String(f.mimeType || m[1]);
    const buf = Buffer.from(m[2], "base64");
    const name = encodeURIComponent(String(f.name ?? "attachment"));
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": mime,
        "Content-Length": String(buf.length),
        "Content-Disposition": `${INLINE_MIME.has(mime) ? "inline" : "attachment"}; filename*=UTF-8''${name}`,
        "Cache-Control": "private, max-age=300",
      },
    });
  } finally {
    db.close();
  }
}
