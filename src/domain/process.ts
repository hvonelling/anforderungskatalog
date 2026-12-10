// Prozesse: Abläufe über Frontends hinweg als Schwimmbahnen. Reine Funktionen, damit sie sich einzeln prüfen lassen.

import type { Frontend, Process, Project, Req } from "./types";

export interface StepInfo {
  r: Req;
  /** Position im Ablauf, ab 0 */
  i: number;
  /** Index der Schwimmbahn */
  lane: number;
  /** „v1.0 · Phase 2“ oder „nicht eingeplant“ */
  when: string;
  gaps: string[];
}
export interface LinkInfo {
  from: StepInfo;
  to: StepInfo;
  /** Ablauf wechselt das Frontend */
  change: boolean;
  /** Anforderung, die die Übergabe regelt */
  handover: Req | null;
  missing: boolean;
}
export interface ProcessInfo {
  lanes: Frontend[];
  steps: StepInfo[];
  links: LinkInfo[];
  gapCount: number;
}

export const handoverKey = (from: string, to: string) => from + ">" + to;

/** Rang einer Einplanung: Version für Version, darin Phase für Phase. Nicht eingeplant = unendlich. */
function planRank(p: Project, r: Req): { rank: number; label: string } {
  const vi = p.versions.findIndex((v) => v.id === r.versionId);
  if (vi < 0) return { rank: Infinity, label: "nicht eingeplant" };
  const v = p.versions[vi];
  const pi = v.phases.findIndex((ph) => ph.id === r.phaseId);
  if (pi < 0) return { rank: vi * 1000 + 999, label: v.name + " · ohne Phase" };
  return { rank: vi * 1000 + pi, label: v.name + " · " + v.phases[pi].name.split(" · ")[0] };
}

/**
 * Ablauf eines Prozesses mit seinen Lücken:
 * – Schritt ist später eingeplant als alle Vorgänger (der Ablauf ist erst dann durchgängig nutzbar),
 * – Schritt hat Priorität Won’t oder liegt im Papierkorb,
 * – der Ablauf wechselt das Frontend, ohne dass eine Anforderung die Übergabe regelt.
 */
export function processInfo(p: Project, proc: Process): ProcessInfo {
  const byId = new Map(p.reqs.map((r) => [r.id, r]));
  const reqs = proc.steps.map((id) => byId.get(id)).filter((r): r is Req => !!r);
  const laneIds = p.frontends.map((f) => f.id).filter((id) => reqs.some((r) => r.fe === id));
  const lanes = laneIds.map((id) => p.frontends.find((f) => f.id === id)!);
  const steps: StepInfo[] = [];
  const links: LinkInfo[] = [];
  let maxRank = -Infinity;
  let maxLabel = "";
  reqs.forEach((r, i) => {
    const plan = planRank(p, r);
    const s: StepInfo = { r, i, lane: Math.max(0, laneIds.indexOf(r.fe ?? "")), when: plan.label, gaps: [] };
    if (i > 0 && plan.rank > maxRank) s.gaps.push(plan.rank === Infinity ? "nicht eingeplant, Vorgänger schon" : "später eingeplant als Vorgänger (" + plan.label + " nach " + maxLabel + ")");
    if (r.prio === "W") s.gaps.push("Priorität Won’t");
    if (r.deletedAt) s.gaps.push("liegt im Papierkorb");
    if (i > 0) {
      const from = steps[i - 1];
      const change = from.r.fe !== r.fe;
      const h = byId.get(proc.handovers[handoverKey(from.r.id, r.id)] ?? "");
      const handover = change && h && !h.deletedAt ? h : null;
      const missing = change && !handover;
      if (missing) s.gaps.push("Übergabe fehlt");
      links.push({ from, to: s, change, handover, missing });
    }
    if (plan.rank > maxRank) {
      maxRank = plan.rank;
      maxLabel = plan.label;
    }
    steps.push(s);
  });
  return { lanes, steps, links, gapCount: steps.reduce((n, s) => n + s.gaps.length, 0) };
}

/** Prozesse, in denen eine Anforderung als Schritt vorkommt, mit Schrittnummer ab 1. */
export const processesOf = (p: Project, reqId: string) =>
  p.processes.filter((x) => x.steps.includes(reqId)).map((x) => ({ proc: x, nr: x.steps.indexOf(reqId) + 1 }));
