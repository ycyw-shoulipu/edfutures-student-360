import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Student 360",
  description: "跨系统学生全景画像原型（本地）",
  // 含学生数据，公网部署时禁止搜索引擎收录（2026-11-30）
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <div className="wrap">
          {children}
        </div>
      </body>
    </html>
  );
}
