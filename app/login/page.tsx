import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * 口令输入页（配合 proxy.ts 的 S360_ACCESS_KEY 闸门，2026-11-30）。
 * 仅在设置了 S360_ACCESS_KEY 时才会被用到；本机开发无闸门，此页访问不到内容也无需使用。
 */

async function submitKey(formData: FormData) {
  "use server";
  const key = process.env.S360_ACCESS_KEY;
  if (!key) redirect("/"); // 未设口令时不该来到此页

  const input = String(formData.get("key") ?? "");
  const nextRaw = String(formData.get("next") ?? "/");
  // 只允许站内相对路径，防止 ?next=https://evil.com 开放式跳转
  const next = nextRaw.startsWith("/") && !nextRaw.startsWith("//") ? nextRaw : "/";

  if (input !== key) {
    redirect(`/login?error=1&next=${encodeURIComponent(next)}`);
  }

  const store = await cookies();
  store.set("s360_key", key, {
    httpOnly: true, // JS 读不到，防 XSS 窃取
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production", // 公网必须走 HTTPS 才带 cookie
    maxAge: 60 * 60 * 24 * 30, // 30 天免重复输入
    path: "/",
  });
  redirect(next);
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;

  return (
    <div style={{ maxWidth: 420, margin: "80px auto" }}>
      <div className="panel">
        <h1 style={{ marginTop: 0 }}>Student 360</h1>
        <p className="sub">此站点包含学生数据，请输入访问口令。</p>
        {error && (
          <p style={{ color: "#dc2626" }}>口令不正确，请重试。</p>
        )}
        <form action={submitKey}>
          <input type="hidden" name="next" value={next ?? "/"} />
          <input
            type="password"
            name="key"
            autoFocus
            required
            placeholder="访问口令"
            style={{
              width: "100%",
              padding: "10px 12px",
              fontSize: 15,
              border: "1px solid #cbd5e1",
              borderRadius: 8,
              boxSizing: "border-box",
            }}
          />
          <button
            type="submit"
            style={{
              marginTop: 12,
              width: "100%",
              padding: "10px 12px",
              fontSize: 15,
              border: 0,
              borderRadius: 8,
              background: "#2563eb",
              color: "#fff",
              cursor: "pointer",
            }}
          >
            进入
          </button>
        </form>
      </div>
    </div>
  );
}
