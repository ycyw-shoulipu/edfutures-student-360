# Student 360 原型（Next.js 版）

跨 8 个教学系统的学生全景画像。技术形态与 EdFutures 中央平台一致：
Next.js 16（SSR 组件 + API 同进程）+ better-sqlite3 只读连接。

## 启动

```bash
npm install   # 如需代理：https_proxy=http://20.222.180.29:3128 npm install
npm run dev   # http://127.0.0.1:8360
```

## 结构

- `app/page.tsx` — 学生列表（RSC 直接读数据，无 API 层）
- `app/student/[sid]/page.tsx` — 学生 360 页（画像卡 + SVG 雷达 + 跨系统时间轴）
- `app/api/students/route.ts` — 同进程 REST API 示例（`?system=UWR` 过滤）
- `lib/sources.ts` — 8 系统只读适配器（列名差异/占位名/乱码邮箱的坑都处理在这层）
  + 集团档案充实（`data/user_extension_profiles.json`：学校以 `local_school_code` 为准，
  邮箱精确匹配 + 唯一 @ 前缀兜底，官方姓名仅作无名学生的兜底；
  `data/school_overrides.json`：人工查询补充的学校映射，优先级最高）
- `lib/metrics.ts` — 6 维能力推导 + cohort 分位归一
- `_python/` — 旧 Python 标准库版，留作对照（口径一致：347 学生 / 202 跨系统）

## 口径与隐私

- 数据源为 `../` 下各项目的 `data/` 目录，全部以 `readonly: true` 打开，绝不写入
- join key = `lower(email)`；只统计学生角色；能力雷达为行为推导的相对分位，非正式评分
- 仅绑 127.0.0.1，学生数据不出本机，**不要**部署公网
