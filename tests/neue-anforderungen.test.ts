// Rückmeldung mit neuen Anforderungen (etwa aus einem Entwurf von Claude).

import { describe, expect, it } from "vitest";
import { demoProject, tidy } from "../src/domain/model";
import { applyFeedback, FEEDBACK_FORMAT, parseFeedback, previewFeedback } from "../src/domain/order";

const datei = (projectId: string) =>
  parseFeedback({
    format: FEEDBACK_FORMAT,
    orderId: "entwurf-test",
    projectId,
    items: [],
    newRequirements: [
      { ref: "BR-01", title: "Lager anlegen", frontend: "Kundenfrontend", menuPath: "Bestellungen / Bestelldetail", priority: "Must", description: "Ein Lager je Liegenschaft.", criteria: ["Name ist Pflicht", " "], version: "v1.0", phase: "Phase 4 - Brennstofflager" },
      { ref: "BR-02", title: "Füllstand erfassen", frontend: "Kundenfrontend", menuPath: "Gibt es nicht", priority: "Could", description: "Wie BR-01, aber mit Wert.", criteria: ["Quelle wie in BR-01"], version: "v1.0", phase: "Phase 4 - Brennstofflager", after: ["BR-01"] },
      { ref: "BR-03", title: "Ohne Version", frontend: "Unbekannt", priority: "Should", version: "v9" },
    ],
  });

describe("Neue Anforderungen per Rückmeldung", () => {
  it("zeigt in der Vorschau, wo die Anforderungen landen", () => {
    const p = demoProject(1000);
    const pre = previewFeedback(p, datei(p.id));
    expect(pre.projectOk).toBe(true);
    expect(pre.added.map((x) => [x.n.ref, x.n.prio, x.menuFound, x.where, x.newPhase])).toEqual([
      ["BR-01", "M", "Bestellungen / Bestelldetail", "v1.0 · Phase 4 - Brennstofflager", "Phase 4 - Brennstofflager"],
      ["BR-02", "C", "", "v1.0 · Phase 4 - Brennstofflager", "Phase 4 - Brennstofflager"],
      ["BR-03", "S", "", "nicht eingeplant", null],
    ]);
    expect(p.reqs.length).toBe(11); // Vorschau ändert nichts
  });

  it("legt sie mit REQ-Nummern, neuer Phase und aufgelösten Verweisen an und überspringt sie beim zweiten Mal", () => {
    const p = demoProject(1000);
    const f = datei(p.id);
    expect(applyFeedback(p, f, 5000)).toBe(3);
    tidy(p);
    const v1 = p.versions[0];
    expect(v1.phases.map((x) => x.name).at(-1)).toBe("Phase 4 - Brennstofflager");
    const neu = p.reqs.slice(-3);
    expect(neu.map((r) => r.key)).toEqual(["REQ-012", "REQ-013", "REQ-014"]);
    expect(neu[0]).toMatchObject({ title: "Lager anlegen", prio: "M", status: "open", versionId: v1.id, phaseId: v1.phases.at(-1)!.id });
    expect(neu[0].criteria.map((c) => c.text)).toEqual(["Name ist Pflicht"]);
    expect(neu[1].menuId).toBe(null);
    expect(neu[1].phaseId).toBe(neu[0].phaseId);
    expect(neu[1].desc).toBe("Wie REQ-012, aber mit Wert.\n\nBaut auf: REQ-012");
    expect(neu[1].criteria[0].text).toBe("Quelle wie in REQ-012");
    expect(neu[2]).toMatchObject({ versionId: null, fe: p.frontends[0].id });
    // Erneutes Einlesen legt nichts doppelt an.
    const pre = previewFeedback(p, f);
    expect(pre.added.map((x) => x.exists)).toEqual(["REQ-012", "REQ-013", "REQ-014"]);
    expect(applyFeedback(p, f, 6000)).toBe(0);
    expect(p.reqs.length).toBe(14);
  });

  it("liest ältere Rückmeldungen ohne neue Anforderungen wie bisher", () => {
    const f = parseFeedback({ format: FEEDBACK_FORMAT, orderId: "a", projectId: "b", items: [{ id: "r1", status: "review" }] });
    expect(f.newRequirements).toEqual([]);
    expect(f.items.length).toBe(1);
  });
});
