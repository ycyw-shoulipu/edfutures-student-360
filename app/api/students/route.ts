import { NextResponse } from "next/server";
import { getData } from "@/lib/cache";
import { eventSystemsOf } from "@/lib/sources";

export const dynamic = "force-dynamic";

/** 演示「SSR + API 同进程」：与页面读同一份缓存数据。 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const system = searchParams.get("system");
  const { students } = getData();

  const rows = [...students.values()]
    .filter((st) => !system || eventSystemsOf(st).has(system))
    .map((st) => ({
      sid: st.sid,
      name: st.name,
      school: st.school,
      systems: [...eventSystemsOf(st)], // 口径与页面一致：只列有事件的系统
      events: st.events.length,
    }));

  return NextResponse.json({ count: rows.length, students: rows });
}
