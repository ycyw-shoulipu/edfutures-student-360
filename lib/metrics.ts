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

// 数据来源说明：项目名与 SYSTEMS 徽章保持一致用中文（2026-12-01），面向不熟悉内部系统的读者
export const AXIS_SOURCES: Record<string, string> = {
  writing: "反思/日志/档案写作、城市论文的篇数与字数（澳洲研学、电影艺术与视觉特效、AI创业营、水下机器人、未来城市）",
  iteration: "任务重试、测验重考、日报评级迭代、项目重交、想法素材迭代（水下机器人、AI创业营、澳洲研学、未来城市）",
  collab: "同伴互评与互相鼓励的发出与收到（澳洲研学、电影艺术与视觉特效、AI创业营）",
  completion: "任务完成、项目提交、日报与作品上传、量表完成、科考单元、团队交付物（各项目）",
  ai: "AI 教练对话等 AI 工具交互（目前仅 AI创业营 一个来源）",
  activity: "登录、行为日志、考勤、积分流水（各项目）",
};

/**
 * 面向非技术读者的大白话解释（2026-12-01）：页面「这些维度是怎么来的」说明块用。
 * 原则：不提系统名、不提数据库，只说"看什么行为"；系统名留在 AXIS_SOURCES 里作溯源小字。
 */
export const AXIS_EXPLAIN: Record<string, string> = {
  writing: "写了多少东西。学习日志、反思、研究报告、作品档案等，写的篇数越多、字数越多，这个维度越高。",
  iteration: "有没有反复打磨。同一个任务重做、测验重考、日报改了再交、作品多次修改提交，都算迭代——衡量的是不轻易满足于第一次的劲头。",
  collab: "和同学互相反馈。给同伴写评价、收到同伴的评价、互相点赞鼓励都算；其中「给出去的」权重更高，鼓励主动为同学付出。",
  completion: "把事情做完。完成任务、提交项目、上传作品、填完量表等——看的是有始有终。",
  ai: "会不会用 AI 帮自己学习。目前来自学生与 AI 教练的真实对话次数，对话越多、越深入越高。",
  activity: "来了多少次。登录、签到、日常学习操作留下的痕迹，反映持续的参与度。",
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
