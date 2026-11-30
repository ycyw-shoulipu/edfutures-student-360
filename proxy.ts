import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * 公网部署的访问口令闸门（2026-11-30）。
 *
 * 背景：本应用展示的是真实学生数据，原本只绑 127.0.0.1 在本机使用。
 * 现在要放到公网给内部同事看，加一个最简单的共享口令：
 *
 *   - 环境变量 S360_ACCESS_KEY 未设置 → 不设闸（本机开发默认行为，完全不变）
 *   - 设置了 S360_ACCESS_KEY → 所有页面/API 都要求 cookie `s360_key` 与口令一致，
 *     不一致时页面重定向到 /login 输入口令，API 直接返回 401
 *
 * 注意：这只是一道"防随手打开"的门槛，不是真正的身份认证——口令共享、
 * 无法区分访问者、可被转发。公网部署时务必配合 HTTPS，最好再加
 * nginx 层 IP 白名单。见 README「公网部署」一节。
 *
 * 文件名叫 proxy.ts 是 Next 16 的新约定（middleware.ts 已弃用，见
 * node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md）。
 */

const COOKIE_NAME = "s360_key";

// 设了口令才生效；每次请求现读 env，改口令重启进程即可生效
function accessKey(): string | undefined {
  const k = process.env.S360_ACCESS_KEY;
  return k && k.length > 0 ? k : undefined;
}

export function proxy(request: NextRequest) {
  const key = accessKey();
  if (!key) return NextResponse.next(); // 未设口令：本机开发，不设闸

  // 登录页本身必须放行，否则永远进不去
  if (request.nextUrl.pathname === "/login") return NextResponse.next();

  if (request.cookies.get(COOKIE_NAME)?.value === key) {
    return NextResponse.next();
  }

  // API 请求不跳登录页（fetch 跟随 302 会拿到 HTML，难排查），直接 401
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const login = new URL("/login", request.url);
  // 记住原本要去的页面，登录后跳回去
  login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  // 排除静态资源与图标，否则 CSS/JS 会被拦、页面裸奔
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
