import { IDENTITY_SYSTEM, SYSTEMS } from "@/lib/sources";

/** 内容系统徽章（中央平台是身份层，不在这里出现）。 */
export function SystemBadges({ systems }: { systems: Set<string> }) {
  return (
    <>
      {Object.entries(SYSTEMS)
        .filter(([key]) => systems.has(key) && key !== IDENTITY_SYSTEM)
        .map(([key, meta]) => (
          <span key={key} className="badge" style={{ background: meta.color }}>
            {meta.label}
          </span>
        ))}
    </>
  );
}
