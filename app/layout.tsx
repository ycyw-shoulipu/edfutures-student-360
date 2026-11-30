import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Student 360",
  description: "跨系统学生全景画像原型（本地）",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <div className="wrap">
          <div className="banner">
            原型 · 数据截至 2026-11-27 · 仅供内部评估 ·
            能力维度为行为数据推导的相对分位，非正式评分
          </div>
          {children}
        </div>
      </body>
    </html>
  );
}
