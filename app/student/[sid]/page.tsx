import Link from "next/link";
import { notFound } from "next/navigation";
import { getData } from "@/lib/cache";
import { radarFor, AXIS_EXPLAIN } from "@/lib/metrics";
import { SYSTEMS, contentSystems, contentEventSystems } from "@/lib/sources";
import { BASE_PATH } from "@/lib/site";
import { Radar } from "@/components/Radar";
import { SystemBadges } from "@/components/SystemBadges";

export const dynamic = "force-dynamic";

export default async function StudentPage({
  params,
}: {
  params: Promise<{ sid: string }>;
}) {
  const { sid } = await params;
  const { bySid, axisScores } = getData();
  const st = bySid.get(sid);
  if (!st) notFound();

  const axes = radarFor(st, axisScores);

  // 时间轴按月分组（倒序）
  const byMonth = new Map<string, typeof st.events>();
  for (const ev of st.events) {
    const month = (ev.ts || "").slice(0, 7) || "日期未知";
    const list = byMonth.get(month) ?? [];
    list.push(ev);
    byMonth.set(month, list);
  }
  const months = [...byMonth.keys()].sort().reverse();

  // 图例只列时间轴里真实出现的事件来源（名册身份 EdFutures 若无事件则不出现；
  // 将来若有未覆盖源头的 learning_evidence 进来，它会自动出现）
  const eventSystems = new Set(st.events.map((ev) => ev.system));
  // 账号在册但零产出的内容系统（如 UWR 批量预建从未使用的账号）
  const accountOnly = contentSystems(st).filter((s) => !eventSystems.has(s));

  return (
    <>
      <p><Link href="/" className="sub">← 返回学生列表</Link></p>
      <h1>{st.name}</h1>
      <p className="sub">{st.email}</p>
      <div><SystemBadges systems={eventSystems} /></div>
      <div className="grid2" style={{ marginTop: 20 }}>
        <div className="panel">
          <h2 style={{ marginTop: 0 }}>能力维度（ cohort 分位 0–100 ）</h2>
          <Radar axes={axes} />
          {axes.map((a) => (
            <div className="kv" key={a.key}>
              <b>{a.label}</b>
              {a.value > 0 ? `超过 ${a.value}% 同伴` : "0（无产出）"}
            </div>
          ))}
          <div className="radar-note">
            六个维度全部由学生在 EdFutures 各学习项目中留下的真实行为记录推导，
            不是考试成绩，也不是老师打分。「超过 X% 同伴」是与同期 {bySid.size} 名学生的相对位置，
            不是百分制分数。点开下方说明可看每个维度的具体含义。
          </div>
          {/* 给不熟悉各项目系统的读者（校领导/老师等）的大白话说明，2026-12-01 */}
          <details className="explain">
            <summary>这些维度是怎么来的？</summary>
            {axes.map((a) => (
              <div className="explain-item" key={a.key}>
                <b>{a.label}</b>
                <p>{AXIS_EXPLAIN[a.key]}</p>
                <p className="src">数据来源：{a.source} · 原始量 {a.raw}</p>
              </div>
            ))}
            <div className="explain-item">
              <b>分数怎么算</b>
              <p>
                每个维度先把行为计数换算成一个「原始量」（见上方各维度的数据来源行），
                再和同期 {bySid.size} 名学生比较得到相对位置：「超过 95% 同伴」表示这一维度上
                比 95% 的学生高。完全没有该类产出的学生显示为 0，不参与比较。
                因此分数只在同一维度内可比较（张三的写作 vs 李四的写作），
                不同维度之间（写作 95 vs 活跃 60）不代表强弱关系。
              </p>
            </div>
          </details>
        </div>
        <div>
          <div className="panel">
            <h2 style={{ marginTop: 0 }}>画像卡</h2>
            <div className="kv"><b>学校</b>{st.school || "—"}</div>
            <div className="kv"><b>中央在册</b>{st.systems.has("EdFutures") ? "是" : "否"}</div>
            <div className="kv"><b>内容系统</b>{contentEventSystems(st).length} 个</div>
            {accountOnly.length > 0 && (
              <div className="kv">
                <b>账号在册（无产出）</b>
                {accountOnly.map((s) => SYSTEMS[s]?.label ?? s).join("、")}
              </div>
            )}
            <div className="kv"><b>事件总数</b>{st.events.length}</div>
            {Object.entries(st.raw).map(([k, v]) => (
              <div className="kv" key={k}><b>{k}</b>{v}</div>
            ))}
            {st.roleFlags.size > 0 && (
              <div className="kv"><b>注意</b>{[...st.roleFlags].sort().join("；")}</div>
            )}
          </div>
          <div className="panel" style={{ marginTop: 16 }}>
            <h2 style={{ marginTop: 0 }}>学习轨迹时间轴</h2>
            <div className="legend">
              {Object.entries(SYSTEMS)
                .filter(([key]) => eventSystems.has(key))
                .map(([key, meta]) => (
                  <span key={key}>
                    <i style={{ background: meta.color }}></i>{meta.label}
                  </span>
                ))}
            </div>
            <div className="tl">
              {months.length === 0 && <p className="sub">无事件记录</p>}
              {months.map((month) => (
                <div key={month}>
                  <div className="tl-month">{month}</div>
                  {byMonth.get(month)!.map((ev, i) => {
                    const color = SYSTEMS[ev.system]?.color ?? "#94a3b8";
                    return (
                      <div className="tl-ev" key={i} style={{ "--dot": color } as React.CSSProperties}>
                        <span className="t">{(ev.ts || "").slice(5, 10)}</span>
                        <b>
                          {ev.href ? (
                            // 链接只挂在文件名上（最后一个 " · " 或 ": " 之后），前缀保持纯文本
                            (() => {
                              const m = /^(.*(?: · |: ))(.+)$/.exec(ev.title);
                              const head = m?.[1] ?? "";
                              const fname = m?.[2] ?? ev.title;
                              return (
                                <>
                                  {head}
                                  <a href={`${BASE_PATH}${ev.href}`} target="_blank" rel="noreferrer" title="点击查看/下载">
                                    {fname}
                                  </a>
                                </>
                              );
                            })()
                          ) : (
                            ev.title
                          )}
                        </b>{" "}
                        <span className="badge" style={{ background: color }}>
                          {SYSTEMS[ev.system]?.label ?? ev.system}
                        </span>
                        {ev.detail && <div className="detail">{ev.detail}</div>}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
