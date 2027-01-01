// Versionen der Umsetzung (V0.01, V0.02 …) und Filter nach eingeplanter Version.

import { describe, expect, it } from "vitest";
import { clone, demoProject, mergeProject, normalizeProject, sameProject, stamp, tidy } from "../src/domain/model";
import { applyFeedback, buildOrder, FEEDBACK_FORMAT, orderMarkdown, parseFeedback, previewFeedback, type Feedback, type FeedbackItem } from "../src/domain/order";
import { completeRelease, discardRelease, nextReleaseName, releaseName, releaseNo, releasesOf, reserveRelease } from "../src/domain/release";
import type { Project } from "../src/domain/types";
import { filterReqs, menuIndex, NO_PHASE, NO_VERSION, overview } from "../src/domain/view";

const req = (p: Project, key: string) => p.reqs.find((r) => r.key === key)!;
const names = (p: Project) => p.releases.map((r) => [r.name, r.id, r.doneAt === null ? "offen" : "fertig"]);
const fb = (p: Project, orderId: string, items: FeedbackItem[], extra: Partial<Feedback> = {}): Feedback => ({ format: FEEDBACK_FORMAT, orderId, projectId: p.id, items, ...extra });
function edit(p: Project, now: number, fn: (d: Project) => void): Project {
  const d = clone(p);
  fn(d);
  tidy(d);
  stamp(p, d, now);
  return d;
}
/** Beispielprojekt; Phase 1 von v1.0 enthält REQ-002 (offen) und REQ-004 (erledigt). */
function setup() {
  const p = demoProject(1000);
  const v = p.versions[0];
  return { p, v, ph1: v.phases[0], ph2: v.phases[1] };
}

describe("Versionen der Umsetzung", () => {
  it("benennt Aufträge fortlaufend V0.01, V0.02 …, fest wird der Name mit der Rückmeldung", () => {
    const { p, v, ph1, ph2 } = setup();
    expect([releaseName(1), releaseName(12), releaseNo("V0.07"), releaseNo("V.0.07"), releaseNo("auftrag-x")]).toEqual(["V0.01", "V0.12", 7, 0, 0]);
    const o1 = buildOrder(p, v.id, ph1.id, Date.UTC(2026, 11, 31))!;
    expect(o1.name).toBe("V0.01");
    expect(orderMarkdown(o1)).toContain("# Umsetzungsauftrag V0.01: Kundenportal (Beispiel)");
    reserveRelease(p, o1.id, Date.UTC(2026, 11, 31), "v1.0 · Phase 1 · Grundgerüst");
    expect(names(p)).toEqual([["V0.01", o1.id, "offen"]]);
    // Rückmeldung: umgesetzt und teilweise umgesetzt zählen zur Version
    applyFeedback(p, fb(p, o1.id, [{ id: req(p, "REQ-002").id, status: "review", note: "gebaut" }, { id: req(p, "REQ-004").id, status: "wip" }]), 5000);
    expect(names(p)).toEqual([["V0.01", o1.id, "fertig"]]);
    expect(p.releases[0]).toMatchObject({ scope: "v1.0 · Phase 1 · Grundgerüst", doneAt: 5000, reqIds: [req(p, "REQ-002").id, req(p, "REQ-004").id] });
    expect(req(p, "REQ-002").history[0].from).toBe("Rückmeldung V0.01");
    // der nächste Auftrag bekommt die nächste Nummer
    const o2 = buildOrder(p, v.id, ph2.id)!;
    expect([o2.name, nextReleaseName(p)]).toEqual(["V0.02", "V0.02"]);
    reserveRelease(p, o2.id, 6000, "v1.0 · Phase 2");
    applyFeedback(p, fb(p, o2.id, [{ id: req(p, "REQ-002").id, status: "review" }]), 7000);
    expect(names(p).map((x) => x[0])).toEqual(["V0.01", "V0.02"]);
    // eine Anforderung, die in mehreren Versionen gebaut wurde, kennt alle
    expect(releasesOf(p, req(p, "REQ-002").id).map((r) => r.name)).toEqual(["V0.01", "V0.02"]);
    expect(releasesOf(p, req(p, "REQ-004").id).map((r) => r.name)).toEqual(["V0.01"]);
  });

  it("ein erneuter Export vor der Rückmeldung übernimmt die Nummer; Verwerfen gibt sie frei", () => {
    const { p } = setup();
    reserveRelease(p, "auftrag-a", 1000, "");
    reserveRelease(p, "auftrag-b", 2000, "");
    expect(names(p)).toEqual([["V0.01", "auftrag-b", "offen"]]);
    discardRelease(p, "auftrag-b");
    expect(p.releases).toEqual([]);
    expect(nextReleaseName(p)).toBe("V0.01");
    // eine schon zurückgemeldete Version lässt sich nicht verwerfen
    reserveRelease(p, "auftrag-c", 3000, "");
    completeRelease(p, "auftrag-c", { reqIds: [] }, 4000);
    discardRelease(p, "auftrag-c");
    expect(names(p)).toEqual([["V0.01", "auftrag-c", "fertig"]]);
  });

  it("eine Rückmeldung zu einem unbekannten Auftrag bekommt die nächste freie Nummer", () => {
    const { p } = setup();
    const r = req(p, "REQ-002");
    reserveRelease(p, "auftrag-2026-12-31-neu01", Date.UTC(2026, 11, 31), "");
    // Auftrag aus der Zeit vor der Zählung, die Rückmeldung kommt danach
    const pre = previewFeedback(p, fb(p, "auftrag-2026-12-30-zqisn", [{ id: r.id, status: "review" }]));
    expect(pre.release).toBe("V0.02");
    applyFeedback(p, fb(p, "auftrag-2026-12-30-zqisn", [{ id: r.id, status: "review" }]), 9000);
    expect(names(p)).toEqual([
      ["V0.01", "auftrag-2026-12-31-neu01", "offen"],
      ["V0.02", "auftrag-2026-12-30-zqisn", "fertig"],
    ]);
    // Datum aus der Kennung, Version und Phase aus der Planung der Anforderung
    expect(p.releases[1]).toMatchObject({ at: Date.UTC(2026, 11, 30, 12), scope: "v1.0 · Phase 1 · Grundgerüst" });
    // nichts Umgesetztes gemeldet: keine Version
    const q = fb(p, "auftrag-2026-12-31-leer1", [{ id: r.id, status: "open", note: "nicht begonnen" }]);
    expect(previewFeedback(p, q).release).toBe(null);
    applyFeedback(p, q, 9500);
    expect(p.releases.length).toBe(2);
    expect(r.history[0].from).toBe("Rückmeldung");
  });

  it("frühere Aufträge lassen sich per Rückmeldung nachträglich als Versionen benennen", () => {
    const { p } = setup();
    const [a, b, c] = ["REQ-001", "REQ-002", "REQ-004"].map((k) => req(p, k).id);
    // vorher schon ein neuer Auftrag exportiert: er rückt hinter die benannten
    reserveRelease(p, "auftrag-2026-12-31-neu01", 1000, "");
    const raw = {
      format: FEEDBACK_FORMAT,
      orderId: "versionen-2026-12-30",
      projectId: p.id,
      items: [],
      releases: [
        { orderId: "auftrag-2026-10-10-v2y0e", name: "V0.01", createdAt: "2026-10-10T08:36:00.000Z", scope: "V1.0 · Phase 1", reqIds: [a, b, "gibtsnicht"] },
        { orderId: "auftrag-2026-10-11-mr07k", name: "V0.2", createdAt: "2026-10-11T10:13:00.000Z", scope: "V1.0 · Phase 1", reqIds: [b] },
        { orderId: "auftrag-2026-10-12-1iqfi", name: "V0.03", scope: "V1.0 · Phase 1", reqIds: [c] },
        { orderId: "kaputt", name: "Version drei", reqIds: [] },
      ],
    };
    const f = parseFeedback(raw);
    expect(f.releases!.map((x) => [x.name, x.at])).toEqual([
      ["V0.01", Date.parse("2026-10-10T08:36:00.000Z")],
      ["V0.02", Date.parse("2026-10-11T10:13:00.000Z")],
      ["V0.03", Date.UTC(2026, 9, 12, 12)],
    ]);
    const pre = previewFeedback(p, f);
    expect([pre.release, pre.releases.map((x) => [x.name, x.count, x.known])]).toEqual([
      null,
      [
        ["V0.01", 2, false],
        ["V0.02", 1, false],
        ["V0.03", 1, false],
      ],
    ]);
    applyFeedback(p, f, 9000);
    expect(names(p)).toEqual([
      ["V0.01", "auftrag-2026-10-10-v2y0e", "fertig"],
      ["V0.02", "auftrag-2026-10-11-mr07k", "fertig"],
      ["V0.03", "auftrag-2026-10-12-1iqfi", "fertig"],
      ["V0.04", "auftrag-2026-12-31-neu01", "offen"],
    ]);
    expect(p.releases[0].reqIds).toEqual([a, b]);
    expect(releasesOf(p, b).map((r) => r.name)).toEqual(["V0.01", "V0.02"]);
    // die Datei selbst ergibt keine Version; ein zweites Einlesen ändert nichts
    applyFeedback(p, parseFeedback(raw), 9900);
    expect(names(p).length).toBe(4);
    expect(previewFeedback(p, parseFeedback(raw)).releases.every((x) => x.known)).toBe(true);
    // der nächste Export folgt auf die höchste zurückgemeldete Version
    expect(nextReleaseName(p)).toBe("V0.04");
  });

  it("führt die Versionen zweier Geräte zusammen und löst doppelte Namen auf", () => {
    const base = setup().p;
    const r = req(base, "REQ-002").id;
    // Beide Geräte lesen ohne Verbindung je eine Rückmeldung zu einem unbekannten Auftrag ein.
    const a = edit(base, 2000, (p) => applyFeedback(p, fb(p, "auftrag-2026-12-30-aaaaa", [{ id: r, status: "review" }]), 2000));
    const b = edit(base, 3000, (p) => applyFeedback(p, fb(p, "auftrag-2026-12-30-bbbbb", [{ id: r, status: "review" }]), 3000));
    expect([a.releases[0].name, b.releases[0].name]).toEqual(["V0.01", "V0.01"]);
    const ab = mergeProject(a, b);
    const ba = mergeProject(b, a);
    expect(sameProject(ab, ba)).toBe(true);
    // die zuerst zurückgemeldete behält ihren Namen
    expect(names(ab)).toEqual([
      ["V0.01", "auftrag-2026-12-30-aaaaa", "fertig"],
      ["V0.02", "auftrag-2026-12-30-bbbbb", "fertig"],
    ]);
    // verworfen auf einem Gerät bleibt verworfen
    const c = edit(ab, 4000, (p) => reserveRelease(p, "auftrag-2026-12-31-ccccc", 4000, ""));
    const d = edit(c, 5000, (p) => discardRelease(p, "auftrag-2026-12-31-ccccc"));
    expect(mergeProject(c, d).releases.map((x) => x.id)).toEqual(["auftrag-2026-12-30-aaaaa", "auftrag-2026-12-30-bbbbb"]);
  });

  it("ergänzt ältere Stände ohne Versionen beim Laden und hält sie über Speichern und Laden", () => {
    const { p } = setup();
    const old = JSON.parse(JSON.stringify(p));
    delete old.releases;
    expect(normalizeProject(old).releases).toEqual([]);
    applyFeedback(p, fb(p, "auftrag-2026-12-30-xxxxx", [{ id: req(p, "REQ-002").id, status: "review" }]), 5000);
    const back = normalizeProject(JSON.parse(JSON.stringify(p)));
    expect(back.releases).toEqual(p.releases);
    // gelöschte Anforderungen fallen beim Aufräumen aus der Version
    const gone = clone(back);
    gone.reqs = gone.reqs.filter((r) => r.key !== "REQ-002");
    tidy(gone);
    expect(gone.releases[0].reqIds).toEqual([]);
  });
});

describe("Filter nach Version", () => {
  it("zeigt die Anforderungen einer eingeplanten Version oder die nicht eingeplanten", () => {
    const { p } = setup();
    const ix = menuIndex(p);
    const f = (version: string) => filterReqs(p, ix, { menuId: null, prio: "", status: "", search: "", gap: null, version }).map((r) => r.key);
    const all = f("");
    const [v1, v2] = p.versions;
    const inV1 = p.reqs.filter((r) => !r.deletedAt && r.versionId === v1.id).map((r) => r.key);
    const inV2 = p.reqs.filter((r) => !r.deletedAt && r.versionId === v2.id).map((r) => r.key);
    const none = p.reqs.filter((r) => !r.deletedAt && !r.versionId).map((r) => r.key);
    expect(inV1.length && inV2.length && none.length).toBeTruthy();
    expect(f(v1.id).sort()).toEqual(inV1.sort());
    expect(f(v2.id).sort()).toEqual(inV2.sort());
    expect(f(NO_VERSION).sort()).toEqual(none.sort());
    expect([...f(v1.id), ...f(v2.id), ...f(NO_VERSION)].sort()).toEqual([...all].sort());
    // eine gelöschte Version filtert nicht mehr; ihre Anforderungen gelten als nicht eingeplant
    expect(f("gibtsnicht").sort()).toEqual([...all].sort());
    const q = clone(p);
    q.versions = q.versions.filter((v) => v.id !== v2.id);
    const g = filterReqs(q, menuIndex(q), { menuId: null, prio: "", status: "", search: "", gap: null, version: NO_VERSION }).map((r) => r.key);
    expect(g.sort()).toEqual([...none, ...inV2].sort());
    // zusammen mit Status und Priorität
    const s = filterReqs(p, ix, { menuId: null, prio: "M", status: "open", search: "", gap: null, version: v1.id });
    expect(s.every((r) => r.versionId === v1.id && r.prio === "M" && r.status === "open")).toBe(true);
  });
});

describe("Filter nach Phase", () => {
  const keys = (p: Project, f: { version?: string; phase?: string; status?: "" | "open" }) =>
    filterReqs(p, menuIndex(p), { menuId: null, prio: "", status: f.status ?? "", search: "", gap: null, version: f.version ?? "", phase: f.phase ?? "" })
      .map((r) => r.key)
      .sort();
  const live = (p: Project) => p.reqs.filter((r) => !r.deletedAt);

  it("zeigt die Anforderungen einer Phase, auch zusammen mit Version und Status", () => {
    const { p } = setup();
    const [v1, v2] = p.versions;
    for (const v of p.versions)
      for (const ph of v.phases) {
        const soll = live(p).filter((r) => r.versionId === v.id && r.phaseId === ph.id).map((r) => r.key).sort();
        expect(soll.length).toBeGreaterThan(0);
        expect(keys(p, { phase: ph.id })).toEqual(soll);
        // passt die Phase zur Version, ändert die Version nichts; sonst bleibt nichts übrig
        expect(keys(p, { version: v.id, phase: ph.id })).toEqual(soll);
        expect(keys(p, { version: (v === v1 ? v2 : v1).id, phase: ph.id })).toEqual([]);
      }
    // alle Phasen einer Version zusammen ergeben die Version
    expect(v1.phases.flatMap((ph) => keys(p, { phase: ph.id })).sort()).toEqual(keys(p, { version: v1.id }));
    // zusammen mit dem Status
    const ph = v1.phases[0];
    expect(keys(p, { phase: ph.id, status: "open" })).toEqual(live(p).filter((r) => r.phaseId === ph.id && r.status === "open").map((r) => r.key).sort());
  });

  it("„Ohne Phase“ zeigt eingeplante Anforderungen ohne gültige Phase; eine gelöschte Phase filtert nicht mehr", () => {
    const { p } = setup();
    const q = clone(p);
    const [v1, v2] = q.versions;
    const [a, b] = live(q).filter((r) => r.versionId === v1.id);
    a.phaseId = null;
    const weg = v2.phases[1];
    v2.phases = v2.phases.filter((x) => x.id !== weg.id);
    const verwaist = live(q).filter((r) => r.phaseId === weg.id).map((r) => r.key);
    expect(verwaist.length).toBeGreaterThan(0);
    expect(keys(q, { phase: NO_PHASE })).toEqual([a.key, ...verwaist].sort());
    expect(keys(q, { version: v1.id, phase: NO_PHASE })).toEqual([a.key]);
    // nicht eingeplante Anforderungen gehören nicht dazu
    expect(keys(q, { phase: NO_PHASE }).some((k) => live(q).find((r) => r.key === k)!.versionId === null)).toBe(false);
    // gelöschte Phase: kein Filter
    expect(keys(q, { phase: weg.id })).toEqual(keys(q, {}));
    expect(b.phaseId).not.toBeNull();
    // die Übersicht nennt dieselbe Kennung für „Ohne Phase“
    const o = overview(q);
    expect(o.versions.find((v) => v.id === v1.id)!.phases.at(-1)).toMatchObject({ id: NO_PHASE, name: "Ohne Phase" });
  });
});
