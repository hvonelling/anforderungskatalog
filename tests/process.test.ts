import { describe, expect, it } from "vitest";
import { clone, demoProject, importProject, mergeProject, newReq, normalizeProject, stamp, tidy } from "../src/domain/model";
import { handoverKey, processesOf, processInfo } from "../src/domain/process";
import type { Project } from "../src/domain/types";

function edit(p: Project, now: number, fn: (d: Project) => void): Project {
  const d = clone(p);
  fn(d);
  tidy(d);
  stamp(p, d, now);
  return d;
}
const key = (p: Project, k: string) => p.reqs.find((r) => r.key === k)!;

/** Beispiel mit zweitem Frontend „Admin“, in dem REQ-012 liegt. */
function twoLanes(): Project {
  const p = demoProject(1000);
  p.frontends.push({ id: "fadm", name: "Admin", o: 1, u: 1000 });
  const r = newReq(p, null, "fadm", 1001);
  r.title = "Bestellung freigeben";
  r.versionId = p.versions[0].id;
  r.phaseId = p.versions[0].phases[0].id;
  return tidy(p);
}

describe("Prozesse", () => {
  it("bringt das Beispiel mit einem Prozess mit", () => {
    const p = demoProject(1000);
    expect(p.processes.map((x) => x.name)).toEqual(["Bestellung nachverfolgen"]);
    expect(p.processes[0].steps.map((id) => p.reqs.find((r) => r.id === id)!.key)).toEqual(["REQ-002", "REQ-007", "REQ-008", "REQ-009"]);
  });

  it("findet Lücken: spätere Phase, Won’t, fehlende Übergabe", () => {
    const p = twoLanes();
    const pr = p.processes[0];
    pr.steps = [key(p, "REQ-004").id, key(p, "REQ-012").id, key(p, "REQ-007").id, key(p, "REQ-010").id];
    const info = processInfo(p, pr);
    expect(info.lanes.map((f) => f.name)).toEqual(["Kundenfrontend", "Admin"]);
    expect(info.steps.map((s) => s.lane)).toEqual([0, 1, 0, 0]);
    expect(info.steps[1].gaps).toEqual(["Übergabe fehlt"]);
    expect(info.steps[2].gaps).toEqual(["später eingeplant als Vorgänger (v1.0 · Phase 2 nach v1.0 · Phase 1)", "Übergabe fehlt"]);
    expect(info.steps[3].gaps).toEqual(["nicht eingeplant, Vorgänger schon", "Priorität Won’t"]);
    expect(info.gapCount).toBe(5);
    // Übergabe geregelt: Lücke verschwindet, die Anforderung steht am Pfeil.
    pr.handovers[handoverKey(pr.steps[0], pr.steps[1])] = key(p, "REQ-002").id;
    const again = processInfo(p, pr);
    expect(again.steps[1].gaps).toEqual([]);
    expect(again.links[0]).toMatchObject({ change: true, missing: false });
    expect(again.links[0].handover!.key).toBe("REQ-002");
    expect(processesOf(p, key(p, "REQ-007").id)).toEqual([{ proc: pr, nr: 3 }]);
  });

  it("räumt Schritte und Übergaben auf, wenn Anforderungen oder Nachbarschaften verschwinden", () => {
    const p = twoLanes();
    const pr = p.processes[0];
    const [a, b] = pr.steps;
    pr.handovers[handoverKey(a, b)] = key(p, "REQ-012").id;
    pr.handovers["x>y"] = key(p, "REQ-012").id;
    pr.steps.push(a); // doppelt
    tidy(p);
    expect(pr.steps.length).toBe(4);
    expect(Object.keys(pr.handovers)).toEqual([handoverKey(a, b)]);
    p.reqs = p.reqs.filter((r) => r.id !== b);
    tidy(p);
    expect(pr.steps).not.toContain(b);
    expect(pr.handovers).toEqual({});
  });

  it("führt Prozesse je Datensatz zusammen und übersteht Laden und Import", () => {
    const base = demoProject(1000);
    const a = edit(base, 2000, (x) => {
      x.processes[0].name = "Bestellweg";
    });
    const b = edit(base, 3000, (x) => {
      x.processes.push({ id: "x2", name: "Anmelden", steps: [x.reqs[1].id], handovers: {}, o: 1, u: 0 });
    });
    const m = mergeProject(a, b);
    expect(m.processes.map((x) => x.name)).toEqual(["Bestellweg", "Anmelden"]);
    expect(mergeProject(b, a).processes).toEqual(m.processes);
    const gone = edit(m, 4000, (x) => {
      x.processes.pop();
    });
    expect(mergeProject(gone, b).processes.map((x) => x.name)).toEqual(["Bestellweg"]);
    // Älterer Stand ohne Prozesse lädt mit leerer Liste.
    const old = clone(m) as Partial<Project>;
    delete old.processes;
    expect(normalizeProject(old).processes).toEqual([]);
    // Import vergibt neue Kennungen und zieht die Verweise nach.
    const imp = importProject(clone(m), 5000).project;
    const pr = imp.processes[0];
    expect(pr.id).not.toBe(m.processes[0].id);
    expect(pr.steps.map((id) => imp.reqs.find((r) => r.id === id)!.key)).toEqual(["REQ-002", "REQ-007", "REQ-008", "REQ-009"]);
  });
});
