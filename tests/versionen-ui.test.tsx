// @vitest-environment jsdom
// Oberfläche: Filter nach Version und Phase unter „Gesamt“ und Versionen der Umsetzung im Dialog „Umsetzung mit Claude“.

import { render } from "preact";
import { act } from "preact/test-utils";
import { beforeAll, describe, expect, it } from "vitest";
import { store } from "../src/app/store";
import { NO_PHASE, NO_VERSION } from "../src/domain/view";
import { memoryBlobs } from "../src/storage/blobs";
import { App } from "../src/ui/App";

const root = document.createElement("div");
document.body.appendChild(root);
const $ = (sel: string) => root.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...root.querySelectorAll(sel)] as HTMLElement[];
const byText = (sel: string, t: string) => $$(sel).find((e) => (e.textContent ?? "").includes(t))!;
const click = (el: Element) =>
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
// Mit AK_VORSCHAU schreibt der Test die Oberfläche zusätzlich als HTML-Datei (für Bildschirmfotos).
const vorschau = async (name: string) => {
  const dir = process.env.AK_VORSCHAU;
  if (!dir) return;
  const fs = await import("node:fs");
  const path = await import("node:path");
  fs.mkdirSync(dir, { recursive: true });
  const css = "file:///" + path.resolve("src/styles.css").replace(/\\/g, "/");
  fs.writeFileSync(path.join(dir, name + ".html"), `<!doctype html><html lang="de" data-theme="light"><head><meta charset="utf-8"><link rel="stylesheet" href="${css}"></head><body>${document.body.innerHTML}</body></html>`);
};
const versionSet = () => $$(".filters .set").find((e) => e.getAttribute("aria-label") === "Version") ?? null;
const phaseSet = () => $$(".filters .set").find((e) => e.getAttribute("aria-label") === "Phase") ?? null;
const chips = (set: HTMLElement | null) => [...(set?.querySelectorAll(".chip") ?? [])].map((c) => c.textContent);
const live = () => store.project!.reqs.filter((r) => !r.deletedAt);
const feedbackFile = (j: unknown) => {
  const file = new File(["x"], "rueckmeldung.json");
  Object.defineProperty(file, "text", { configurable: true, value: async () => JSON.stringify(j) });
  return file;
};

beforeAll(async () => {
  store.blobs = memoryBlobs();
  // jsdom kennt keine Downloads
  URL.createObjectURL = () => "blob:test";
  URL.revokeObjectURL = () => {};
  HTMLAnchorElement.prototype.click = () => {};
  await act(() => render(<App />, root));
  await click(byText("button", "Beispielprojekt laden"));
});

describe("Filter nach Version", () => {
  it("steht unter Gesamt › Alle Anforderungen neben Priorität und Status", async () => {
    await click(byText(".subbar .tab", "Alle Anforderungen"));
    const set = versionSet()!;
    expect([...set.querySelectorAll(".chip")].map((c) => c.textContent)).toEqual(["Alle", "v1.0", "v1.1", "Nicht eingeplant"]);
    expect($$(".filters .set .tiny").map((e) => e.textContent)).toEqual(["Priorität", "Status", "Version", "Phase"]);
    const [v1, v2] = store.project!.versions;
    expect($$(".row").length).toBe(live().length);
    await click(byText(".filters .chip", "v1.1"));
    await vorschau("filter-version");
    expect(store.ui.fVersion).toBe(v2.id);
    expect($$(".row").length).toBe(live().filter((r) => r.versionId === v2.id).length);
    await click(byText(".filters .chip", "Nicht eingeplant"));
    expect($$(".row").length).toBe(live().filter((r) => !r.versionId).length);
    // zusammen mit dem Status
    await click(byText(".filters .chip", "v1.0"));
    await click(byText(".filters .chip", "Erledigt"));
    expect($$(".row").length).toBe(live().filter((r) => r.versionId === v1.id && r.status === "done").length);
    await click($$(".filters .set")[1].querySelector(".chip")!); // Status: Alle
    await click(versionSet()!.querySelector(".chip")!); // Version: Alle
    expect($$(".row").length).toBe(live().length);
  });

  it("gilt auch in der Liste eines Frontends, nicht aber im Board", async () => {
    await click($$(".mainnav .navitem").find((e) => e.firstChild?.textContent === "Kundenfrontend")!);
    expect(versionSet()).not.toBeNull();
    await click(byText(".filters .chip", "v1.1"));
    await click(byText(".subbar .tab", "Board"));
    expect(versionSet()).toBeNull();
    // das Board zeigt weiter alles der gewählten Version
    expect($$(".board .card").length).toBeGreaterThan(0);
    await click(byText(".subbar .tab", "Liste"));
    await click(versionSet()!.querySelector(".chip")!);
  });

  it("führt aus der Übersicht in die nach Version gefilterte Liste", async () => {
    await click($$(".mainnav .navitem").find((e) => e.firstChild?.textContent === "Gesamt")!);
    await click(byText(".subbar .tab", "Übersicht"));
    await click(byText(".prog.head", "v1.1"));
    expect([store.view, store.ui.fVersion, store.ui.selFe]).toEqual(["liste", store.project!.versions[1].id, null]);
    expect(byText(".filters .chip.on", "v1.1")).toBeTruthy();
    await click(byText(".subbar .tab", "Übersicht"));
    await click(byText(".prog.head", "Nicht eingeplant"));
    expect(store.ui.fVersion).toBe(NO_VERSION);
    await click(versionSet()!.querySelector(".chip")!);
  });
});

describe("Filter nach Phase", () => {
  it("zeigt die Phasen der gewählten Version, bei „Alle“ die aller Versionen mit Versionsnamen", async () => {
    await click(byText(".subbar .tab", "Alle Anforderungen"));
    const [v1, v2] = store.project!.versions;
    const mit = (v: typeof v1) => v.phases.map((x) => v.name + " · " + x.name);
    expect(chips(phaseSet())).toEqual(["Alle", ...mit(v1), ...mit(v2), "Ohne Phase"]);
    // Version wählen: nur noch deren Phasen, ohne Versionsnamen
    await click(byText(".filters .chip", "v1.0"));
    expect(chips(phaseSet())).toEqual(["Alle", ...v1.phases.map((x) => x.name), "Ohne Phase"]);
    const ph = v1.phases[1];
    await click(byText(".filters .chip", ph.name));
    await vorschau("filter-phase");
    expect(store.ui.fPhase).toBe(ph.id);
    expect($$(".row").length).toBe(live().filter((r) => r.phaseId === ph.id).length);
    expect($$(".row").length).toBeGreaterThan(0);
    // „Alle“ Versionen: die Phase bleibt gewählt
    await click(versionSet()!.querySelector(".chip")!);
    expect(store.ui.fPhase).toBe(ph.id);
    expect(byText(".filters .chip.on", ph.name).textContent).toBe("v1.0 · " + ph.name);
    // eine andere Version: die Phase passt nicht mehr und fällt weg
    await click(byText(".filters .chip", "v1.1"));
    expect(store.ui.fPhase).toBe("");
    expect($$(".row").length).toBe(live().filter((r) => r.versionId === v2.id).length);
    // bei „Nicht eingeplant“ gibt es keine Phasen
    await click(byText(".filters .chip", "Nicht eingeplant"));
    expect(phaseSet()).toBeNull();
    await click(versionSet()!.querySelector(".chip")!);
  });

  it("„Ohne Phase“ zeigt eingeplante Anforderungen ohne Phase", async () => {
    const r = live().find((x) => x.versionId)!;
    const alt = r.phaseId;
    await act(() => store.edit((p) => void (p.reqs.find((x) => x.id === r.id)!.phaseId = null)));
    await click(byText(".filters .chip", "Ohne Phase"));
    expect(store.ui.fPhase).toBe(NO_PHASE);
    expect($$(".row").length).toBe(1);
    expect($(".row")!.textContent).toContain(r.key);
    await click(phaseSet()!.querySelector(".chip")!);
    await act(() => store.edit((p) => void (p.reqs.find((x) => x.id === r.id)!.phaseId = alt)));
  });

  it("gilt nicht im Board", async () => {
    await click(byText(".filters .chip", store.project!.versions[0].phases[0].name));
    await click($$(".mainnav .navitem").find((e) => e.firstChild?.textContent === "Kundenfrontend")!);
    await click(byText(".subbar .tab", "Board"));
    expect(phaseSet()).toBeNull();
    expect($$(".board .card").length).toBeGreaterThan(0);
    await click(byText(".subbar .tab", "Liste"));
    await click(phaseSet()!.querySelector(".chip")!);
    await click($$(".mainnav .navitem").find((e) => e.firstChild?.textContent === "Gesamt")!);
  });

  it("führt aus der Übersicht in die nach Phase gefilterte Liste", async () => {
    await click(byText(".subbar .tab", "Übersicht"));
    const v = store.project!.versions[1];
    // die erste Phasenzeile unter der Versionszeile
    const kopf = $$(".prog.head").find((e) => e.querySelector(".cut")!.textContent === v.name)!;
    await click(kopf.parentElement!.querySelector(".prog.sub")!);
    expect([store.view, store.ui.fVersion, store.ui.selFe]).toEqual(["liste", v.id, null]);
    expect(store.ui.fPhase).toBe(v.phases[0].id);
    expect(byText(".filters .chip.on", v.phases[0].name)).toBeTruthy();
    expect($$(".row").length).toBe(live().filter((r) => r.phaseId === v.phases[0].id).length);
    await click(versionSet()!.querySelector(".chip")!);
    await click(phaseSet()!.querySelector(".chip")!);
  });
});

describe("Versionen der Umsetzung", () => {
  it("benennt den Auftrag beim Export, vermerkt ihn mit der Rückmeldung und zeigt die Versionen", async () => {
    const p = store.project!;
    const v = p.versions[0];
    await act(() => store.set({ dialog: "order", boardVersion: v.id, orderPhase: v.phases[0].id }));
    const dlg = () => $(".dialog")!;
    expect(byText(".dialog button", "exportieren").textContent).toBe("Auftrag V0.01 exportieren (ZIP)");
    expect(dlg().textContent).not.toContain("3 · Versionen");
    await act(() => store.exportOrder(v.id, v.phases[0].id));
    expect($(".toast")!.textContent).toMatch(/^Auftrag V0\.01 mit \d+ Anforderungen exportiert/);
    const rel = store.project!.releases[0];
    expect([rel.name, rel.doneAt, rel.scope]).toEqual(["V0.01", null, "v1.0 · Phase 1 · Grundgerüst"]);
    expect(dlg().textContent).toContain("3 · Versionen");
    expect(byText(".release-list .fb-row", "V0.01").textContent).toContain("exportiert, Rückmeldung steht aus");
    // erneuter Export vor der Rückmeldung: gleiche Nummer
    expect(byText(".dialog button", "exportieren").textContent).toBe("Auftrag V0.01 exportieren (ZIP)");

    // Rückmeldung zu diesem Auftrag
    const r = store.project!.reqs.find((x) => x.key === "REQ-002")!;
    await act(() => store.loadFeedback(feedbackFile({ format: "anforderungskatalog-rueckmeldung-v1", orderId: rel.id, projectId: p.id, items: [{ id: r.id, key: r.key, status: "review", note: "Anmeldung gebaut." }] })));
    expect(dlg().textContent).toContain("Vorschau der Rückmeldung V0.01");
    expect(dlg().textContent).toContain("Der Auftrag wird als Version V0.01 vermerkt.");
    await vorschau("rueckmeldung-vorschau");
    await click(byText(".dialog button", "Übernehmen"));
    expect($(".toast")!.textContent).toBe("Rückmeldung V0.01 für 1 Anforderungen übernommen");
    const row = byText(".release-list .fb-row", "V0.01");
    expect(row.textContent).toContain("1 Anforderung");
    expect(row.textContent).toContain("REQ-002");
    expect(row.textContent).not.toContain("Rückmeldung steht aus");
    expect(byText(".dialog button", "exportieren").textContent).toBe("Auftrag V0.02 exportieren (ZIP)");

    // Das Detail der Anforderung nennt die Version
    await act(() => store.set({ dialog: null, selReq: r.id }));
    expect($(".drawer .impl")!.textContent).toMatch(/^Umgesetzt in V0\.01 am /);
  });

  it("benennt frühere Aufträge aus einer Rückmeldung mit Versionsliste und lässt offene Aufträge verwerfen", async () => {
    const p = store.project!;
    const r = p.reqs.find((x) => x.key === "REQ-002")!;
    const s = p.reqs.find((x) => x.key === "REQ-004")!;
    await act(() => store.set({ selReq: null, dialog: "order" }));
    // ein neuer Auftrag ist schon exportiert (V0.02), dann kommt die Liste der früheren
    const v = p.versions[0];
    await act(() => store.exportOrder(v.id, v.phases[1].id));
    const list = {
      format: "anforderungskatalog-rueckmeldung-v1",
      orderId: "versionen-test",
      projectId: p.id,
      items: [],
      releases: [
        { orderId: "auftrag-2026-10-01-alt01", name: "V0.01", createdAt: "2026-10-01T09:00:00.000Z", scope: "v1.0 · Phase 1 · Grundgerüst", reqIds: [s.id] },
        { orderId: "auftrag-2026-10-02-alt02", name: "V0.02", createdAt: "2026-10-02T09:00:00.000Z", scope: "v1.0 · Phase 1 · Grundgerüst", reqIds: [r.id, s.id] },
      ],
    };
    await act(() => store.loadFeedback(feedbackFile(list)));
    const dlg = $(".dialog")!;
    expect(dlg.textContent).toContain("Frühere Aufträge werden als Versionen benannt: 2");
    await vorschau("versionsliste-vorschau");
    expect(dlg.textContent).toContain("V0.01 · 01.10.2026 · v1.0 · Phase 1 · Grundgerüst · 1 Anforderung");
    expect(dlg.textContent).toContain("V0.02 · 02.10.2026 · v1.0 · Phase 1 · Grundgerüst · 2 Anforderungen");
    await click(byText(".dialog button", "Übernehmen"));
    expect($(".toast")!.textContent).toBe("2 Versionen benannt");
    // die benannten gehen vor, die übrigen rücken nach hinten, die jüngste steht oben
    expect($$(".release-list .fb-row b.mono").map((e) => e.textContent)).toEqual(["V0.04", "V0.03", "V0.02", "V0.01"]);
    await vorschau("versionen-dialog");
    expect(store.project!.releases.map((x) => [x.name, x.id.startsWith("auftrag-2026-10-0"), x.doneAt === null])).toEqual([
      ["V0.01", true, false],
      ["V0.02", true, false],
      ["V0.03", false, false],
      ["V0.04", false, true],
    ]);
    // der noch offene Auftrag lässt sich verwerfen
    await click(byText(".release-list .fb-row", "V0.04").querySelector("button")!);
    expect($(".toast")!.textContent).toBe("Auftrag V0.04 verworfen");
    expect($$(".release-list .fb-row b.mono").map((e) => e.textContent)).toEqual(["V0.03", "V0.02", "V0.01"]);
    expect(byText(".dialog button", "exportieren").textContent).toBe("Auftrag V0.04 exportieren (ZIP)");
    // REQ-002 wurde in V0.02 und V0.03 gebaut
    await act(() => store.set({ dialog: null, selReq: r.id }));
    expect($(".drawer .impl")!.textContent).toContain("Gebaut in V0.02, V0.03");
    await vorschau("detail-versionen");
  });
});
