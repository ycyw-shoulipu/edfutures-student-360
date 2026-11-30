/**
 * pm2 部署配置（2026-11-30）
 *
 * 用法（在 student-360/ 目录下）：
 *   npm ci && npm run build
 *   pm2 start ecosystem.config.js
 *   pm2 save
 *
 * 访问口令：不在此文件里写死（避免进 git）。在服务器上建 .env.local：
 *   echo 'S360_ACCESS_KEY=<长随机串>' > .env.local
 * Next 启动时自动加载。
 */
module.exports = {
  apps: [
    {
      name: "edfutures-student-360",
      // 直接调 next 二进制而不是 npm 包一层：pm2 能正确传递停止信号，
      // 日志里进程树也干净
      script: "node_modules/next/dist/bin/next",
      args: "start -H 127.0.0.1 -p 8360",
      // sources.ts 用 process.cwd()/../ 找各源项目的数据目录，
      // cwd 必须固定在 student-360/，不能随 pm2 启动位置漂移
      cwd: __dirname,
      env: {
        NODE_ENV: "production", // 生产模式：登录 cookie 带 Secure，仅 HTTPS 下生效
      },
      // 数据全部在首次请求时加载进内存（约 160 名学生 + 事件），
      // 内存给足，避免 pm2 误判超限反复重启
      max_memory_restart: "512M",
    },
  ],
};
