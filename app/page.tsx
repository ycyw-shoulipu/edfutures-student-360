import Link from "next/link";
import { getData } from "@/lib/cache";
import { SYSTEMS, contentEventSystems, eventSystemsOf } from "@/lib/sources";
import { SystemBadges } from "@/components/SystemBadges";

export const dynamic = "force-dynamic";

export default async function IndexPage({
  searchParams,
}: {
  searchParams: Promise<{ sys?: string; q?: string }>;
}) {
  const { sys, q } = await searchParams;
  const { students } = getData();

  const total = students.size;
  const multi = [...students.values()].filter((s) => contentEventSystems(s).length >= 2).length;
  const totalEvents = [...students.values()].reduce((n, s) => n + s.events.length, 0);
  const perSystem = Object.fromEntries(
    Object.keys(SYSTEMS).map((s) => [
      s, [...students.values()].filter((st) => eventSystemsOf(st).has(s)).length,
    ]),
  );

  const query = (q ?? "").toLowerCase();
  const rows = [...students.values()]
    .sort((a, b) =>
      b.events.length - a.events.length ||           // 数据丰富度（事件数）优先
      contentEventSystems(b).length - contentEventSystems(a).length ||
      a.name.localeCompare(b.name))                  // 最后按姓名
    .filter((st) => !sys || eventSystemsOf(st).has(sys))
    .filter((st) => !query || (st.name + st.email).toLowerCase().includes(query));

  // 按学校分组（基于当前筛选后的 rows）
  const schoolCounts = new Map<string, number>();
  for (const st of rows) {
    const key = st.school || "（未登记学校）";
    schoolCounts.set(key, (schoolCounts.get(key) ?? 0) + 1);
  }
  const schoolRows = [...schoolCounts.entries()].sort((a, b) => b[1] - a[1]);
  const TOP_SCHOOLS = 12;
  const chartRows = schoolRows.slice(0, TOP_SCHOOLS);
  const restSchools = schoolRows.slice(TOP_SCHOOLS);
  if (restSchools.length > 0) {
    chartRows.push([
      `其他（${restSchools.length} 所学校）`,
      restSchools.reduce((n, [, c]) => n + c, 0),
    ]);
  }
  const maxSchoolCount = chartRows[0]?.[1] ?? 1;

  return (
    <>
      <h1>Student 360 · 学生全景画像</h1>
      <p className="sub">跨 8 个教学系统的学生数据汇总 · 点击学生姓名查看 360 画像</p>
      <div className="cards">
        <div className="stat"><b>{total}</b><span>学生总数（跨系统去重）</span></div>
        <div className="stat"><b>{multi}</b><span>跨 ≥2 个内容系统</span></div>
        <div className="stat"><b>{totalEvents}</b><span>学习事件总数</span></div>
      </div>
      <form className="toolbar" method="get" action="/">
        <Link className={`chip ${!sys ? "on" : ""}`} href="/">全部项目</Link>
        {Object.entries(SYSTEMS)
          .filter(([key]) => key !== "EdFutures") // 中央是身份层，不作内容筛选
          .map(([key, meta]) => (
            <Link key={key} className={`chip ${sys === key ? "on" : ""}`} href={`/?sys=${key}`}>
              {meta.label} {perSystem[key]}
            </Link>
          ))}
        <input className="search" name="q" placeholder="搜索姓名或邮箱…" defaultValue={q ?? ""} />
      </form>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>
          按学校分布 <span className="sub">（当前筛选 {rows.length} 人）</span>
        </h2>
        <div className="bars">
          {chartRows.map(([school, n]) => (
            <div className="bar-row" key={school} title={`${school}：${n} 人`}>
              <span className="bar-label">{school}</span>
              <span className="bar-track">
                <span
                  className="bar-fill"
                  style={{ width: `${Math.max((n / maxSchoolCount) * 100, 1.5)}%` }}
                />
              </span>
              <span className="bar-val">{n}</span>
            </div>
          ))}
          {chartRows.length === 0 && <p className="sub">当前筛选无学生</p>}
        </div>
      </div>
      <table className="list" style={{ marginTop: 16 }}>
        <thead>
          <tr><th>姓名</th><th>学校</th><th>系统数</th><th>来源系统</th><th>事件数</th></tr>
        </thead>
        <tbody>
          {rows.map((st) => (
            <tr key={st.sid}>
              <td>
                <Link href={`/student/${st.sid}`}>{st.name}</Link>
                {st.raw["身份"]?.includes("Staff") && (
                  <span className="badge" style={{ background: "#b45309", marginLeft: 6 }}>
                    教职
                  </span>
                )}
              </td>
              <td className="sub">{st.school || st.email.split("@")[1]}</td>
              <td>{contentEventSystems(st).length || "—"}</td>
              <td><SystemBadges systems={eventSystemsOf(st)} /></td>
              <td className="sub">{st.events.length}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sub" style={{ marginTop: 10 }}>共 {rows.length} 人</p>
    </>
  );
}
