import { describe, expect, it } from "vitest";
import { allAttachments, clone, demoProject, importProject, mergeProject, normalizeProject, stamp, tidy } from "../src/domain/model";
import type { Note, Project } from "../src/domain/types";

function edit(p: Project, now: number, fn: (d: Project) => void): Project {
  const d = clone(p);
  fn(d);
  tidy(d);
  stamp(p, d, now);
  return d;
}
const note = (id: string, reqIds: string[], extra: Partial<Note> = {}): Note => ({
  id, title: "Notiz " + id, date: "2026-12-15", text: "", pdf: { id: "a" + id, name: id + ".pdf", type: "application/pdf", size: 3 }, src: null, reqIds, createdAt: 1, o: 0, u: 0, ...extra,
});

describe("Notizen", () => {
  it("führt je Notiz zusammen und hält Verknüpfungen gültig", () => {
    const base = demoProject(1000);
    const a = edit(base, 2000, (x) => {
      x.notes.push(note("n1", [x.reqs[0].id, "weg", x.reqs[0].id]));
    });
    expect(a.notes[0].reqIds).toEqual([a.reqs[0].id]);
    const b = edit(base, 3000, (x) => {
      x.notes.push(note("n2", [], { o: 1 }));
    });
    const m = mergeProject(a, b);
    expect(m.notes.map((n) => n.id)).toEqual(["n1", "n2"]);
    expect(mergeProject(b, a).notes).toEqual(m.notes);
    expect(allAttachments(m).map((x) => x.id)).toEqual(["an1", "an2"]);
    const gone = edit(m, 4000, (x) => {
      x.notes = x.notes.filter((n) => n.id !== "n2");
    });
    expect(mergeProject(gone, b).notes.map((n) => n.id)).toEqual(["n1"]);
  });

  it("lädt ältere Stände ohne Notizen und zieht beim Import Kennungen und Dateien nach", () => {
    const old = clone(demoProject(1000)) as Partial<Project>;
    delete old.notes;
    expect(normalizeProject(old).notes).toEqual([]);
    const p = demoProject(1000);
    p.notes.push(note("n1", [p.reqs[1].id], { src: { id: "ax", name: "n1.xopp", type: "", size: 5 } }));
    const imp = importProject({ format: "anforderungskatalog-export-v1", project: p, files: { an1: "data:application/pdf;base64,AAA=" } }, 5000);
    const n = imp.project.notes[0];
    expect(n.id).not.toBe("n1");
    expect(n.reqIds.map((id) => imp.project.reqs.find((r) => r.id === id)!.key)).toEqual(["REQ-002"]);
    expect(n.pdf!.id).not.toBe("an1");
    expect(imp.files[n.pdf!.id]).toBe("data:application/pdf;base64,AAA=");
    expect(n.src).toBe(null); // Datei fehlte im Export
  });
});
