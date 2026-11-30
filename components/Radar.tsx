import type { AxisScore } from "@/lib/metrics";

/** 6 轴雷达：内联 SVG，无 JS 依赖。画布比图形大一圈，保证轴标签不被裁掉。 */
export function Radar({ axes }: { axes: AxisScore[] }) {
  const n = axes.length;
  const W = 400, H = 300;   // viewBox；实际显示宽度随面板缩放
  const cx = W / 2, cy = H / 2;
  const r = 88;             // 图形半径
  const LABEL_R = 1.25;     // 标签到圆心的距离（半径的倍数）

  const pt = (i: number, frac: number): [number, number] => {
    const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [cx + r * frac * Math.cos(ang), cy + r * frac * Math.sin(ang)];
  };

  const ring = (frac: number) =>
    axes.map((_, i) => pt(i, frac).map((v) => v.toFixed(1)).join(",")).join(" ");

  const valuePts = axes.map((a, i) => pt(i, Math.max(a.value, 2) / 100));

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      style={{ width: "100%", height: "auto", display: "block" }}
      role="img"
      aria-label="能力雷达图"
    >
      {[0.25, 0.5, 0.75, 1].map((frac) => (
        <polygon key={frac} points={ring(frac)} fill="none" stroke="#e2e8f0" strokeWidth="1" />
      ))}
      {axes.map((a, i) => {
        const [x, y] = pt(i, 1);
        const [lx, ly] = pt(i, LABEL_R);
        const anchor = Math.abs(lx - cx) < 8 ? "middle" : lx > cx ? "start" : "end";
        return (
          <g key={a.key}>
            <line x1={cx} y1={cy} x2={x} y2={y} stroke="#e2e8f0" />
            <text x={lx} y={ly} textAnchor={anchor} fontSize="13" fill="#64748b">
              {a.label}{" "}
              <tspan fontWeight={600} fill="#1a2233">{a.value}</tspan>
            </text>
          </g>
        );
      })}
      <polygon
        points={valuePts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")}
        fill="#2563eb22" stroke="#2563eb" strokeWidth="2" strokeLinejoin="round"
      />
      {valuePts.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3.5" fill="#2563eb" />
      ))}
    </svg>
  );
}
