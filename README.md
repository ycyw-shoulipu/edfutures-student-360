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

## 公网部署（2026-11-30 加）

数据里是学生个人信息，公网部署必须设访问口令：

```bash
S360_ACCESS_KEY=<长随机串> npm run start   # 或 npm run dev
```

- 设了 `S360_ACCESS_KEY` 后，所有页面跳 `/login` 输口令、API 返回 401，
  输对后种 30 天 HttpOnly cookie（实现：`proxy.ts` + `app/login/page.tsx`，
  proxy.ts 是 Next 16 对 middleware.ts 的新命名）
- **不设**该环境变量则完全无闸，本机开发行为不变
- 口令只是"防随手打开"的最低门槛，公网部署还务必：
  1. 用长随机口令（如 `openssl rand -hex 24`），不要用人能猜到的词
  2. 必须 HTTPS（cookie 在生产模式带 `Secure`，纯 HTTP 下种不上）
  3. 最好在 nginx 层再加 IP 白名单——共享口令无法区分访问者、可被转发
- 页面已带 `noindex, nofollow`，防搜索引擎收录

## 子路径部署（2026-11-30）

站点部署在 `https://edfutures.ycyw.com/student360`，`next.config.ts` 里
`basePath: "/student360"`（常量在 `lib/site.ts`，裸 `<a href>` 如附件链接要手动拼）。
注意本地 `npm run dev` 同样带前缀：http://127.0.0.1:8360/student360 。

pm2 用 `ecosystem.config.js` 启动；nginx 反代**原样透传路径**（Next 自己处理前缀）：

```nginx
location /student360/ {
  proxy_pass http://127.0.0.1:5000;   # 不要带尾斜杠路径改写
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```
