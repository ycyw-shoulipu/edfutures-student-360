/** Module-level cache: load all sources once per server process. */
import { loadAll, type Student } from "./sources";
import { percentileScores } from "./metrics";

let students: Map<string, Student> | null = null;
let axisScores: Map<string, Map<string, number>> | null = null;
let bySid: Map<string, Student> | null = null;

export function getData() {
  if (!students) {
    students = loadAll();
    axisScores = percentileScores(students);
    bySid = new Map([...students.values()].map((st) => [st.sid, st]));
  }
  return { students: students!, axisScores: axisScores!, bySid: bySid! };
}
