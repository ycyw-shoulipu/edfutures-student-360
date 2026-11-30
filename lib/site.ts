/**
 * 站点基础路径（2026-11-30）：生产环境部署在 https://edfutures.ycyw.com/student360。
 * next.config.ts 的 basePath 从这里取；手写的 <a href>（next/link 之外的裸链接）
 * 也要用它手动拼前缀——Next 只自动给 next/link 加 basePath。
 */
export const BASE_PATH = "/student360";
