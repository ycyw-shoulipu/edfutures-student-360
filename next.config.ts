import type { NextConfig } from "next";
import { BASE_PATH } from "./lib/site";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  // 子路径部署：edfutures.ycyw.com/student360（本地 dev 同样带此前缀）
  basePath: BASE_PATH,
};

export default nextConfig;
