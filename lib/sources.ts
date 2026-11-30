/**
 * Data source adapters: read-only extraction from each system's database/JSON
 * into unified Student + Event structures. Never writes to any source file.
 * (TypeScript port of _python/sources.py — keep behavior in sync.)
 */
import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "..");

// 8 个系统的固定分类色（已过 CVD/对比度校验，顺序不可换）
export const SYSTEMS: Record<string, { color: string; label: string }> = {
  EdFutures: { color: "#2563eb", label: "中央平台" },
  OceaniaOne: { color: "#d97706", label: "澳洲研学" },
  AiEntrepreneur: { color: "#059669", label: "AI创业营" },
  FilmProd: { color: "#dc2626", label: "电影制片" },
  UWR: { color: "#0891b2", label: "水下机器人" },
  LeadershipLab: { color: "#7c3aed", label: "领导力实验室" },
  qujing: { color: "#65a30d", label: "曲靖科考" },
  FutureCity: { color: "#db2777", label: "未来城市" },
};

const DOMAIN_RE = /@([a-z0-9.-]+\.(?:com|cn|demo|ycyw))/i;

export function normEmail(raw: unknown): string | null {
  if (!raw) return null;
  let e = String(raw).trim().toLowerCase();
  if (!e.includes("@")) return null;
  const m = DOMAIN_RE.exec(e);
  if (m) e = e.slice(0, e.indexOf("@")) + "@" + m[1];
  return e;
}

/** 过滤占位名字：'___'、'—'、'-' 等纯符号串视为无名字；剥离名字首尾的装饰符号。 */
export function cleanName(raw: unknown): string | null {
  if (!raw) return null;
  const n = String(raw).trim().replace(/^[_\s—–-]+|[_\s—–-]+$/g, "");
  if (!n || !/[A-Za-z一-鿿]/.test(n)) return null;
  return n;
}

export const sidOf = (email: string) =>
  createHash("sha256").update(email).digest("hex").slice(0, 12);

/**
 * 中央平台是身份主档（花名册），不是内容源：
 * 徽章与「覆盖系统数」只统计内容系统，中央在册状态单独展示。
 */
export const IDENTITY_SYSTEM = "EdFutures";
export const contentSystems = (st: { systems: Set<string> }) =>
  [...st.systems].filter((s) => s !== IDENTITY_SYSTEM);

function ro(rel: string): Database.Database | null {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) return null;
  return new Database(p, { readonly: true, fileMustExist: true });
}

export interface Event {
  ts: string;
  system: string;
  kind: string;
  title: string;
  detail: string;
}

export interface Metrics {
  writing_chars: number;
  writing_pieces: number;
  iteration: number;
  collab_given: number;
  collab_received: number;
  completion: number;
  ai: number;
  activity: number;
}

export class Student {
  email: string;
  names = new Map<string, string>();
  school = "";
  systems = new Set<string>();
  roleFlags = new Set<string>();
  events: Event[] = [];
  raw: Record<string, string> = {};
  metrics: Metrics = {
    writing_chars: 0, writing_pieces: 0, iteration: 0,
    collab_given: 0, collab_received: 0, completion: 0, ai: 0, activity: 0,
  };
  constructor(email: string) {
    this.email = email;
  }
  get sid() {
    return sidOf(this.email);
  }
  get name(): string {
    const priority = ["Profiles", "EdFutures", "AiEntrepreneur", "OceaniaOne", "FilmProd", "UWR"];
    const ordered = [
      ...priority.map((s) => this.names.get(s)),
      ...this.names.values(),
    ];
    for (const n of ordered) if (n && !n.includes("@")) return n;
    for (const n of ordered) if (n) return n.split("@")[0];
    return this.email.split("@")[0];
  }
}

type Getter = (email: string, system: string, name?: unknown) => Student;

export function loadAll(): Map<string, Student> {
  const students = new Map<string, Student>();
  const get: Getter = (email, system, name) => {
    let st = students.get(email);
    if (!st) {
      st = new Student(email);
      students.set(email, st);
    }
    st.systems.add(system);
    const n = cleanName(name);
    if (n && ![...st.names.values()].includes(n) && !st.names.has(system)) {
      st.names.set(system, n);
    }
    return st;
  };

  edfutures(students, get);
  aientrepreneur(students, get);
  filmprod(students, get);
  uwr(students, get);
  oceaniaone(students, get);
  leadershiplab(students, get);
  qujing(students, get);
  futurecity(students, get);

  enrichFromProfiles(students);

  // 过滤「仅中央在册」用户：只在 EdFutures 花名册登记过、没有任何内容系统
  // 账号（因此也不可能有学习事件）。中央平台是身份层而非内容源，这类人对
  // 360 画像没有信息量，不参与展示与统计（2026-11-27 起过滤，共 83 人；
  // 如后续他们的数据经 learning_evidence 同步进来，会重新出现在此）。
  for (const [email, st] of students) {
    if (contentSystems(st).length === 0) students.delete(email);
  }

  for (const st of students.values()) {
    st.events.sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
  }
  return students;
}

type Rows = Record<string, unknown>[];
const all = (db: Database.Database, sql: string): Rows => db.prepare(sql).all() as Rows;

// ------------------------------------------------- 集团档案（官方名册扩展）
/**
 * user_extension_profiles.json：全机构用户扩展档案，学校信息的权威来源。
 * local_school_code = 学校官方 Code（如 YCIS-HK），local_school_id = 学校编号。
 * 匹配：邮箱精确匹配优先；匹配不上时用 @ 前缀兜底（仅限全文件内唯一的前缀，
 * 用于救回源头写错域名的情况，如 @ycis.com ↔ @ywies.com）。
 */
interface Profile {
  user_id: string;
  user_type: string;
  local_school_id: number;
  local_school_code: string;
  email: string;
  first_name?: string;
  last_name?: string;
  chinese_name?: string;
}

function loadProfiles(): { byEmail: Map<string, Profile>; byLocal: Map<string, Profile | null> } {
  const byEmail = new Map<string, Profile>();
  const byLocal = new Map<string, Profile | null>();
  const p = path.join(process.cwd(), "data", "user_extension_profiles.json");
  if (!fs.existsSync(p)) return { byEmail, byLocal };
  let rows: Profile[] = [];
  try {
    rows = JSON.parse(fs.readFileSync(p, "utf-8"));
  } catch {
    return { byEmail, byLocal };
  }
  for (const r of rows) {
    const e = normEmail(r.email);
    if (!e) continue;
    if (!byEmail.has(e)) byEmail.set(e, r);
    const local = e.split("@")[0];
    const prev = byLocal.get(local);
    if (prev === undefined) byLocal.set(local, r);
    else if (prev !== r) byLocal.set(local, null); // 前缀有歧义，不可用于兜底
  }
  return { byEmail, byLocal };
}

/** 人工查询补充的学校映射（school_overrides.json），优先级高于集团档案。 */
function loadSchoolOverrides(): Map<string, string> {
  const map = new Map<string, string>();
  const p = path.join(process.cwd(), "data", "school_overrides.json");
  if (!fs.existsSync(p)) return map;
  try {
    const data = JSON.parse(fs.readFileSync(p, "utf-8")) as Record<string, string>;
    for (const [k, v] of Object.entries(data)) {
      if (k.startsWith("_")) continue;
      const e = normEmail(k);
      if (e && v) map.set(e, String(v).trim());
    }
  } catch { /* ignore */ }
  return map;
}

/** 用集团档案充实学生：学校改为官方 code，登记档案信息，官方姓名兜底。 */
function enrichFromProfiles(students: Map<string, Student>) {
  const { byEmail, byLocal } = loadProfiles();
  if (!byEmail.size) return;
  // 旧学校全称 → 官方 code 的多数票映射（用于统一没档案学生的学校口径）
  const nameToCode = new Map<string, Map<string, number>>();
  for (const st of students.values()) {
    const p = byEmail.get(st.email) ?? byLocal.get(st.email.split("@")[0]);
    if (!p) continue;
    const code = String(p.local_school_code ?? "").trim();
    if (code) {
      if (st.school && st.school !== code) {
        const votes = nameToCode.get(st.school) ?? new Map<string, number>();
        votes.set(code, (votes.get(code) ?? 0) + 1);
        nameToCode.set(st.school, votes);
      }
      st.school = code;
    }
    st.raw["身份"] = String(p.user_type ?? ""); // 集团档案权威身份：Student / Staff / Staff,Parent
    st.raw["集团档案"] = p.user_id;
    if (p.local_school_id) st.raw["学校编号"] = String(p.local_school_id);
    const official =
      cleanName(p.chinese_name) ||
      cleanName([p.first_name, p.last_name].filter(Boolean).join(" "));
    const hasRealName = [...st.names.values()].some((n) => n && !n.includes("@"));
    if (official && !hasRealName) st.names.set("Profiles", official);
  }
  // 人工补充映射：最高优先级，覆盖档案与旧来源
  const overrides = loadSchoolOverrides();
  for (const st of students.values()) {
    const code = overrides.get(st.email);
    if (code) {
      st.school = code;
      st.raw["学校来源"] = "人工补充查询";
    }
  }
  // 没有档案的学生：学校全称按多数票统一成官方 code，避免图表里两种写法并存
  for (const st of students.values()) {
    if (st.raw["集团档案"] || st.raw["学校来源"] || !st.school) continue;
    const votes = nameToCode.get(st.school);
    if (votes) st.school = [...votes.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }
}

// ---------------------------------------------------------------- EdFutures
/**
 * 中央 learning_evidence 里，凡 source_app 属于我们已直接读取源头的系统，
 * 一律跳过（源头数据更全：含未同步部分，且避免同一内容双重计分）。
 * 中央证据表只用于接「本地拿不到源头库」的未来系统。
 */
const COVERED_SOURCE_APPS = new Set(["aientrepreneur"]);

function edfutures(students: Map<string, Student>, get: Getter) {
  const db = ro("EdFutures/data/edfutures.sqlite");
  if (!db) return;
  const ids = new Map<number, string>();
  for (const r of all(db,
    "SELECT u.id, u.email, u.name, u.name_zh, s.name AS school FROM users u " +
    "LEFT JOIN schools s ON s.id = u.school_id WHERE u.role='student'")) {
    const e = normEmail(r.email);
    if (!e) continue;
    ids.set(r.id as number, e);
    const st = get(e, "EdFutures", cleanName(r.name_zh) || r.name);
    if (r.school && !st.school) st.school = String(r.school);
  }
  for (const r of all(db,
    "SELECT student_user_id AS uid, kind, title, body, occurred_on, source_app " +
    "FROM learning_evidence WHERE student_user_id IS NOT NULL")) {
    const e = ids.get(r.uid as number);
    if (!e) continue;
    const st = students.get(e)!;
    if (COVERED_SOURCE_APPS.has(String(r.source_app ?? ""))) {
      // 已从源头取过：只记录同步条数作展示，不计事件/指标
      const n = Number(st.raw["中央已同步证据"]?.match(/\d+/)?.[0] ?? 0) + 1;
      st.raw["中央已同步证据"] = `${n} 条（内容以源头为准）`;
      continue;
    }
    const body = String(r.body ?? "");
    st.events.push({ ts: String(r.occurred_on ?? ""), system: "EdFutures",
      kind: String(r.kind), title: String(r.title || r.kind), detail: body.slice(0, 400) });
    if (r.kind === "journal" || r.kind === "reflection") {
      st.metrics.writing_pieces += 1;
      st.metrics.writing_chars += body.length;
    }
    st.metrics.activity += 1;
  }
  db.close();
}

// ----------------------------------------------------------- AiEntrepreneur
function aientrepreneur(students: Map<string, Student>, get: Getter) {
  const db = ro("AiEntrepreneur/data/entrepreneurship.sqlite");
  if (!db) return;
  const ids = new Map<string, string>();
  for (const r of all(db,
    "SELECT id, email, name_en, name_zh, school_name FROM users WHERE type='student'")) {
    const e = normEmail(r.email);
    if (!e) continue;
    ids.set(String(r.id), e);
    const st = get(e, "AiEntrepreneur", r.name_zh || r.name_en);
    if (r.school_name && !st.school) st.school = String(r.school_name);
  }
  for (const r of all(db, "SELECT user_id, session_key, body, updated_at FROM journals")) {
    const e = ids.get(String(r.user_id));
    if (!e) continue;
    const st = students.get(e)!;
    const body = String(r.body ?? "");
    st.events.push({ ts: String(r.updated_at ?? ""), system: "AiEntrepreneur",
      kind: "日报", title: `日报 · ${r.session_key}`, detail: body.slice(0, 400) });
    st.metrics.writing_pieces += 1;
    st.metrics.writing_chars += body.length;
  }
  for (const r of all(db, "SELECT user_id, role_name, duty FROM company_members")) {
    const e = ids.get(String(r.user_id));
    if (e) students.get(e)!.raw["创业营角色"] =
      r.duty ? `${r.role_name}（${r.duty}）` : String(r.role_name ?? "");
  }
  for (const r of all(db,
    "SELECT submitted_by, number, quality_band, feedback, submitted_at FROM reports")) {
    const e = ids.get(String(r.submitted_by));
    if (!e) continue;
    const st = students.get(e)!;
    st.events.push({ ts: String(r.submitted_at ?? ""), system: "AiEntrepreneur",
      kind: "公司日报",
      title: `公司日报 #${r.number}` + (r.quality_band ? ` · 评级 ${r.quality_band}` : ""),
      detail: String(r.feedback ?? "").slice(0, 300) });
    st.metrics.completion += 1;
    if (r.quality_band) st.metrics.iteration += 1;
  }
  for (const r of all(db,
    "SELECT user_id, stream, body, created_at FROM coach_messages WHERE role='user'")) {
    const e = ids.get(String(r.user_id));
    if (!e) continue;
    const st = students.get(e)!;
    st.events.push({ ts: String(r.created_at ?? ""), system: "AiEntrepreneur",
      kind: "AI对话", title: `AI 教练 · ${r.stream}`, detail: String(r.body ?? "").slice(0, 200) });
    st.metrics.ai += 1;
  }
  for (const r of all(db,
    "SELECT author_user_id, peer_email, body, created_at FROM shoutouts")) {
    const e = ids.get(String(r.author_user_id));
    if (e) {
      const st = students.get(e)!;
      st.events.push({ ts: String(r.created_at ?? ""), system: "AiEntrepreneur",
        kind: "互评", title: "发出同伴认可", detail: String(r.body ?? "").slice(0, 200) });
      st.metrics.collab_given += 1;
    }
    const pe = normEmail(r.peer_email);
    if (pe && students.has(pe)) students.get(pe)!.metrics.collab_received += 1;
  }
  for (const r of all(db, "SELECT user_id FROM attendance")) {
    const e = ids.get(String(r.user_id));
    if (e) students.get(e)!.metrics.activity += 1;
  }
  db.close();
}

// ---------------------------------------------------------------- FilmProd
function filmprod(students: Map<string, Student>, get: Getter) {
  const db = ro("FilmProd2026/data/filmprod2026.db");
  if (!db) return;
  const ids = new Map<number, string>();
  for (const r of all(db,
    "SELECT id, email, english_name, chinese_name FROM users WHERE role='student'")) {
    const e = normEmail(r.email);
    if (!e) continue;
    ids.set(r.id as number, e);
    get(e, "FilmProd", r.chinese_name || r.english_name);
  }
  const ansByRef = new Map<number, string[]>();
  for (const r of all(db, "SELECT reflection_id, answer_text FROM reflection_answers")) {
    const list = ansByRef.get(r.reflection_id as number) ?? [];
    list.push(String(r.answer_text ?? ""));
    ansByRef.set(r.reflection_id as number, list);
  }
  for (const r of all(db,
    "SELECT id, user_id, day_date, is_submitted, created_at FROM reflections")) {
    const e = ids.get(r.user_id as number);
    if (!e) continue;
    const st = students.get(e)!;
    const answers = ansByRef.get(r.id as number) ?? [];
    const excerpt = answers.filter(Boolean).slice(0, 2).map((a) => a.slice(0, 120)).join(" / ");
    st.events.push({ ts: String(r.day_date || r.created_at || ""), system: "FilmProd",
      kind: "反思",
      title: `每日反思 · ${r.day_date}` + (r.is_submitted ? "（已提交）" : ""),
      detail: excerpt.slice(0, 400) });
    st.metrics.writing_pieces += 1;
    st.metrics.writing_chars += answers.reduce((s, a) => s + a.length, 0);
  }
  for (const r of all(db,
    "SELECT author_id, about_user_id, comment, created_at FROM shoutouts")) {
    const e = ids.get(r.author_id as number);
    if (e) {
      const st = students.get(e)!;
      st.events.push({ ts: String(r.created_at ?? ""), system: "FilmProd",
        kind: "互评", title: "发出同伴认可", detail: String(r.comment ?? "").slice(0, 200) });
      st.metrics.collab_given += 1;
    }
    const about = ids.get(r.about_user_id as number);
    if (about) students.get(about)!.metrics.collab_received += 1;
  }
  for (const r of all(db,
    "SELECT user_id, kind, original_name, caption, created_at FROM attachments")) {
    const e = ids.get(r.user_id as number);
    if (!e) continue;
    const st = students.get(e)!;
    st.events.push({ ts: String(r.created_at ?? ""), system: "FilmProd", kind: "作品",
      title: `上传 ${r.kind}: ${r.original_name}`, detail: String(r.caption ?? "").slice(0, 200) });
    st.metrics.completion += 1;
  }
  db.close();
}

// --------------------------------------------------------------------- UWR
function uwr(students: Map<string, Student>, get: Getter) {
  const db = ro("UWR2026/server/data/uwr.db");
  if (!db) return;
  const ids = new Map<number, string>();
  for (const r of all(db,
    "SELECT id, email, username FROM users " +
    "WHERE UPPER(role)='STUDENT' AND email IS NOT NULL AND email != ''")) {
    const e = normEmail(r.email);
    if (!e) continue;
    ids.set(r.id as number, e);
    get(e, "UWR", r.username);
  }
  // 任务尝试：按学生汇总学习曲线
  const missions = new Map<number, { ts: string; mid: string; dur: number }[]>();
  for (const r of all(db,
    "SELECT user_id, mission_id, duration_s, created_at FROM mission_attempts")) {
    if (!ids.has(r.user_id as number)) continue;
    const list = missions.get(r.user_id as number) ?? [];
    list.push({ ts: String(r.created_at ?? ""), mid: String(r.mission_id), dur: Number(r.duration_s) });
    missions.set(r.user_id as number, list);
  }
  for (const [uid, attempts] of missions) {
    const st = students.get(ids.get(uid)!)!;
    attempts.sort((a, b) => (a.ts < b.ts ? -1 : 1));
    const first = attempts[0].dur, last = attempts[attempts.length - 1].dur;
    st.raw["UWR 任务"] = first && last
      ? `${attempts.length} 次尝试，耗时 ${first.toFixed(1)}s → ${last.toFixed(1)}s`
      : `${attempts.length} 次尝试`;
    for (const a of attempts) {
      st.events.push({ ts: a.ts, system: "UWR", kind: "任务",
        title: a.dur ? `任务 ${a.mid} · ${a.dur.toFixed(1)}s` : `任务 ${a.mid}`, detail: "" });
    }
    st.metrics.iteration += attempts.length;
    st.metrics.completion += 1;
  }
  // 安全测验：重试轨迹
  const safety = new Map<number, { ts: string; passed: number }[]>();
  for (const r of all(db,
    "SELECT user_id, passed, created_at FROM safety_attempts")) {
    if (!ids.has(r.user_id as number)) continue;
    const list = safety.get(r.user_id as number) ?? [];
    list.push({ ts: String(r.created_at ?? ""), passed: Number(r.passed) });
    safety.set(r.user_id as number, list);
  }
  for (const [uid, tries] of safety) {
    const st = students.get(ids.get(uid)!)!;
    tries.sort((a, b) => (a.ts < b.ts ? -1 : 1));
    const passedN = tries.filter((t) => t.passed).length;
    st.raw["UWR 安全测验"] = `${tries.length} 次作答，通过 ${passedN} 次`;
    st.events.push({ ts: tries[0].ts, system: "UWR", kind: "安全测验",
      title: `安全测验 ${tries.length} 次（通过 ${passedN}）`, detail: "" });
    st.metrics.iteration += tries.length;
  }
  for (const r of all(db, "SELECT user_id, text, created_at FROM reflections")) {
    const e = ids.get(r.user_id as number);
    if (!e) continue;
    const st = students.get(e)!;
    const text = String(r.text ?? "");
    st.events.push({ ts: String(r.created_at ?? ""), system: "UWR",
      kind: "反思", title: "活动反思", detail: text.slice(0, 400) });
    st.metrics.writing_pieces += 1;
    st.metrics.writing_chars += text.length;
  }
  for (const r of all(db,
    "SELECT student_id, text, created_at FROM portfolio_responses")) {
    const e = ids.get(r.student_id as number);
    if (!e) continue;
    const st = students.get(e)!;
    const text = String(r.text ?? "");
    st.events.push({ ts: String(r.created_at ?? ""), system: "UWR",
      kind: "档案", title: "档案写作", detail: text.slice(0, 400) });
    st.metrics.writing_pieces += 1;
    st.metrics.writing_chars += text.length;
  }
  for (const r of all(db,
    "SELECT actor_id FROM audit_log WHERE actor_id IS NOT NULL")) {
    const e = ids.get(r.actor_id as number);
    if (e) students.get(e)!.metrics.activity += 1;
  }
  db.close();
}

// --------------------------------------------------------------- OceaniaOne
function oceaniaone(students: Map<string, Student>, get: Getter) {
  const db = ro("OceaniaOne2026/server/data/oceaniaone.db");
  if (!db) return;
  const ids = new Map<number, string>();
  for (const r of all(db,
    "SELECT id, email, full_name, school FROM users WHERE role='student'")) {
    const e = normEmail(r.email);
    if (!e) continue;
    ids.set(r.id as number, e);
    const st = get(e, "OceaniaOne", r.full_name);
    if (r.school && !st.school) st.school = String(r.school);
  }
  for (const r of all(db,
    "SELECT user_id, entry_date, title, activity_responses, created_at FROM journal_entries")) {
    const e = ids.get(r.user_id as number);
    if (!e) continue;
    const st = students.get(e)!;
    const resp = String(r.activity_responses ?? "");
    st.events.push({ ts: String(r.entry_date || r.created_at || ""), system: "OceaniaOne",
      kind: "研学日志", title: String(r.title || `研学日志 · ${r.entry_date}`),
      detail: resp.slice(0, 400) });
    st.metrics.writing_pieces += 1;
    st.metrics.writing_chars += resp.length;
  }
  for (const r of all(db,
    "SELECT author_id, about_user_id, comment, created_at FROM peer_comments")) {
    const e = ids.get(r.author_id as number);
    if (e) {
      const st = students.get(e)!;
      st.events.push({ ts: String(r.created_at ?? ""), system: "OceaniaOne",
        kind: "互评", title: "发出同伴评价", detail: String(r.comment ?? "").slice(0, 200) });
      st.metrics.collab_given += 1;
    }
    const about = ids.get(r.about_user_id as number);
    if (about) students.get(about)!.metrics.collab_received += 1;
  }
  for (const r of all(db,
    "SELECT user_id, project_key, resubmission_count, created_at FROM project_submissions")) {
    const e = ids.get(r.user_id as number);
    if (!e) continue;
    const st = students.get(e)!;
    const resub = Number(r.resubmission_count ?? 0);
    st.events.push({ ts: String(r.created_at ?? ""), system: "OceaniaOne", kind: "项目",
      title: `项目提交 · ${r.project_key}` + (resub ? `（第 ${resub + 1} 次）` : ""), detail: "" });
    st.metrics.completion += 1;
    st.metrics.iteration += resub;
  }
  for (const r of all(db, "SELECT student_id FROM point_transactions")) {
    const e = ids.get(r.student_id as number);
    if (e) students.get(e)!.metrics.activity += 1;
  }
  for (const r of all(db,
    "SELECT student_id, published_score FROM student_transcripts WHERE published_score IS NOT NULL")) {
    const e = ids.get(r.student_id as number);
    if (e) students.get(e)!.raw["研学成绩单"] = `AI 成绩单评分 ${r.published_score}`;
  }
  db.close();
}

// ------------------------------------------------------------ LeadershipLab
function leadershiplab(students: Map<string, Student>, get: Getter) {
  const db = ro("LeadershipLab/data/ycyw-leadership.sqlite");
  if (!db) return;
  const ids = new Map<string, string>();
  for (const r of all(db, "SELECT id, email, display_name FROM users")) {
    const e = normEmail(r.email);
    if (!e) continue;
    ids.set(String(r.id), e);
    const st = get(e, "LeadershipLab", r.display_name);
    st.roleFlags.add("LeadershipLab 角色未验证"); // users 表无角色列
  }
  for (const r of all(db,
    "SELECT student_id, status, submitted_at FROM questionnaire_attempts")) {
    const e = ids.get(String(r.student_id));
    if (!e) continue;
    const st = students.get(e)!;
    st.events.push({ ts: String(r.submitted_at ?? ""), system: "LeadershipLab",
      kind: "量表", title: `Team Quest 量表（${r.status}）`, detail: "" });
    st.metrics.completion += 1;
    st.metrics.activity += 1;
  }
  db.close();
}

// ------------------------------------------------------------------ qujing
function qujing(students: Map<string, Student>, get: Getter) {
  const base = path.join(ROOT, "qujing-paleo-academy/data");
  const acc = path.join(base, "accounts.jsonl");
  if (!fs.existsSync(acc)) return;
  const byHash = new Map<string, string>();
  for (const line of fs.readFileSync(acc, "utf-8").split("\n")) {
    if (!line.trim()) continue;
    let row: Record<string, unknown>;
    try { row = JSON.parse(line); } catch { continue; }
    const e = normEmail(row.email);
    if (!e) continue;
    const st = get(e, "qujing", row.name);
    st.roleFlags.add("qujing 自报身份");
    byHash.set(createHash("sha256").update(e).digest("hex").slice(0, 24), e);
    const signed = row.signedAt;
    let ts = "";
    if (typeof signed === "number") {
      ts = new Date(signed > 1e12 ? signed : signed * 1000).toISOString().slice(0, 10);
    } else if (signed) {
      ts = String(signed).slice(0, 10);
    }
    st.events.push({ ts, system: "qujing", kind: "登录", title: "登录学习站", detail: "" });
    st.metrics.activity += 1;
  }
  const traces = path.join(base, "traces.jsonl");
  if (fs.existsSync(traces)) {
    for (const line of fs.readFileSync(traces, "utf-8").split("\n")) {
      if (!line.trim()) continue;
      let row: Record<string, unknown>;
      try { row = JSON.parse(line); } catch { continue; }
      const e = normEmail(row.email);
      if (e && students.has(e) && (row.type === "unit" || row.type === "module")) {
        students.get(e)!.metrics.activity += 1;
      }
    }
  }
  const workdir = path.join(base, "work");
  if (fs.existsSync(workdir)) {
    for (const fn of fs.readdirSync(workdir)) {
      const e = byHash.get(fn.replace(".json", ""));
      if (!e) continue;
      let work: { units?: Record<string, { at?: string }> };
      try { work = JSON.parse(fs.readFileSync(path.join(workdir, fn), "utf-8")); } catch { continue; }
      const units = work.units ?? {};
      const keys = Object.keys(units);
      if (!keys.length) continue;
      const st = students.get(e)!;
      st.raw["科考单元"] = keys.sort().join("、");
      st.metrics.completion += keys.length;
      for (const unit of keys) {
        const at = String(units[unit]?.at ?? "").slice(0, 10);
        st.events.push({ ts: at, system: "qujing", kind: "单元",
          title: `完成单元 · ${unit}`, detail: "" });
      }
    }
  }
}

// -------------------------------------------------------------- FutureCity
function futurecity(students: Map<string, Student>, get: Getter) {
  const base = path.join(ROOT, "Future-city/data");
  const cls = path.join(base, "class.json");
  if (!fs.existsSync(cls)) return;
  const data = JSON.parse(fs.readFileSync(cls, "utf-8"));
  for (const team of data.teams ?? []) {
    for (const m of team.members ?? []) {
      const e = normEmail(typeof m === "object" ? m.email : m);
      if (!e) continue;
      const st = get(e, "FutureCity", typeof m === "object" ? m.name : null);
      st.raw["未来城市小队"] = String(team.name || team.id);
    }
  }
  const act = path.join(base, "activity.json");
  if (fs.existsSync(act)) {
    let events: Record<string, unknown>[] = [];
    try {
      const parsed = JSON.parse(fs.readFileSync(act, "utf-8"));
      events = Array.isArray(parsed) ? parsed : (parsed.events ?? []);
    } catch { /* ignore */ }
    for (const ev of events) {
      const e = normEmail(ev.email ?? ev.user);
      if (e && students.has(e)) students.get(e)!.metrics.activity += 1;
    }
  }
}
