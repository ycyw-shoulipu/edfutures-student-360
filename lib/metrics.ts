/**
 * Derive the 6-axis radar from behavioral metrics, percentile-normalized
 * across all students. Values are cohort-relative (0-100), not absolute scores.
 * (TypeScript port of _python/metrics.py.)
 */
import type { Metrics, Student } from "./sources";

type AxisDef = { key: string; label: string; fn: (m: Metrics) => number };

export const AXES: AxisDef[] = [
  { key: "writing", label: "写作表达",
    fn: (m) => Math.sqrt(m.writing_chars) + m.writing_pieces * 2 },
  { key: "iteration", label: "坚持迭代", fn: (m) => m.iteration },
  { key: "collab", label: "协作互评",
    fn: (m) => m.collab_given * 2 + m.collab_received },
  { key: "completion", label: "探究完成", fn: (m) => m.completion },
  { key: "ai", label: "AI 素养", fn: (m) => m.ai },
  { key: "activity", label: "参与活跃", fn: (m) => Math.sqrt(m.activity) },
];

export const AXIS_SOURCES: Record<string, string> = {
  writing: "反思/日志/档案写作、城市论文的篇数与字数（OceaniaOne、FilmProd、AiEntrepreneur、UWR、FutureCity）",
  iteration: "任务重试、测验重考、日报评级迭代、项目重交、想法素材迭代（UWR、AiEntrepreneur、OceaniaOne、FutureCity）",
  collab: "同伴互评与 shout-out 的发出与收到（OceaniaOne、FilmProd、AiEntrepreneur）",
  completion: "任务完成、项目提交、日报与作品上传、量表完成、科考单元、团队交付物（各系统）",
  ai: "AI 教练对话等 AI 工具交互（目前仅 AiEntrepreneur 一个来源）",
  activity: "登录、行为日志、考勤、积分流水（各系统）",
};

export interface AxisScore {
  key: string;
  label: string;
  value: number; // 0-100 cohort percentile
  raw: number;
  source: string;
}

/** Axis value -> 0..100 by midrank percentile across the cohort. */
export function percentileScores(
  students: Map<string, Student>,
): Map<string, Map<string, number>> {
  const result = new Map<string, Map<string, number>>();
  for (const axis of AXES) {
    const raws = new Map<string, number>();
    for (const st of students.values()) raws.set(st.sid, axis.fn(st.metrics));
    const vals = [...raws.values()].sort((a, b) => a - b);
    const n = vals.length;
    const scores = new Map<string, number>();
    for (const [sid, v] of raws) {
      if (v <= 0 || n === 0) {
        scores.set(sid, 0);
        continue;
      }
      const below = vals.filter((x) => x < v).length;
      const equal = vals.filter((x) => x === v).length;
      scores.set(sid, Math.round(((below + equal / 2) / n) * 100));
    }
    result.set(axis.key, scores);
  }
  return result;
}

export function radarFor(st: Student, axisScores: Map<string, Map<string, number>>): AxisScore[] {
  return AXES.map((axis) => ({
    key: axis.key,
    label: axis.label,
    value: axisScores.get(axis.key)?.get(st.sid) ?? 0,
    raw: Math.round(axis.fn(st.metrics) * 10) / 10,
    source: AXIS_SOURCES[axis.key],
  }));
}
