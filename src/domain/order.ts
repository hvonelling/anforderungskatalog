// Umsetzungsauftrag („Für Claude“) und Rückmeldung.
//
// Ein Auftrag fasst die Anforderungen einer Phase so zusammen, dass sie ohne das Tool verständlich sind:
// Verweise sind aufgelöst, der Steckbrief liegt bei. Nach der Umsetzung kommt eine Rückmeldung zurück,
// die Status, erfüllte Kriterien, Notizen und geklärte Ergänzungen in den Katalog überträgt.

import { changedSinceImpl, cmpKey, implSnap, newReq, nextOrder, storySentence, uid, vpLabel } from "./model";
import { completeRelease, importReleases, nextReleaseName, orderDate, releaseByOrder, releaseName, releaseNo } from "./release";
import { BRIEF_FIELDS, PRE_TYPE, PRIO, STATUS, type Attachment, type ImplSnap, type Prio, type Project, type Req, type Status, type Story } from "./types";
import { liveReqs, menuIndex, partsOf, withParts } from "./view";

export const ORDER_FORMAT = "anforderungskatalog-auftrag-v1";
export const FEEDBACK_FORMAT = "anforderungskatalog-rueckmeldung-v1";

export interface OrderReq {
  id: string;
  key: string;
  title: string;
  frontend: string;
  alsoFrontends: string[];
  menuPath: string;
  priority: string;
  status: string;
  description: string;
  userStory: string;
  /** done = vom Nutzer abgenommen, tested = Test grün laut letzter Rückmeldung */
  criteria: { id: string; text: string; done: boolean; tested: boolean }[];
  prerequisites: { title: string; type: string; done: boolean }[];
  /** Kennung der großen Anforderung, zu der diese gehört */
  partOf: string | null;
  parts: string[];
  /** Pfade der Anhänge innerhalb der ZIP-Datei */
  attachments: { file: string; name: string; type: string }[];
  /** gesetzt, wenn die Anforderung schon einmal umgesetzt und danach geändert wurde */
  changedSince: { implementedAt: string; note: string; before: ImplSnap } | null;
}
export interface Order {
  format: typeof ORDER_FORMAT;
  id: string;
  /** fortlaufender Name der Version, die dieser Auftrag ergibt (V0.01, V0.02 …) */
  name: string;
  createdAt: string;
  project: { id: string; name: string };
  version: { id: string; name: string };
  phase: { id: string; name: string };
  frontends: string[];
  brief: Record<string, string>;
  /** Steckbrief-Felder, die noch leer sind */
  briefMissing: string[];
  /** umzusetzen in diesem Auftrag */
  requirements: OrderReq[];
  /** zur Einordnung, nicht umzusetzen */
  context: {
    alreadyImplemented: { key: string; title: string; status: string }[];
    wont: { key: string; title: string }[];
    otherPhases: { phase: string; key: string; title: string; status: string }[];
  };
}

export interface OrderPlan {
  /** umzusetzen: offen, in Arbeit, oder geändert seit Umsetzung */
  todo: Req[];
  /** schon umgesetzt und unverändert */
  done: Req[];
  wont: Req[];
  /** Hinweise auf dünne Anforderungen (Kennung → was fehlt) */
  thin: { key: string; missing: string[] }[];
}

/** Welche Anforderungen einer Phase kämen in den Auftrag? */
export function planOrder(p: Project, versionId: string, phaseId: string): OrderPlan {
  const inPhase = liveReqs(p).filter((r) => r.versionId === versionId && r.phaseId === phaseId);
  const wont = inPhase.filter((r) => r.prio === "W");
  const rest = inPhase.filter((r) => r.prio !== "W");
  const todo = rest.filter((r) => r.status === "open" || r.status === "wip" || changedSinceImpl(r));
  const thin = todo
    .map((r) => ({ key: r.key, missing: [!r.title.trim() && "Titel", !r.desc.trim() && !storySentence(r) && "Beschreibung", r.criteria.length === 0 && "Akzeptanzkriterien"].filter((x): x is string => !!x) }))
    .filter((x) => x.missing.length)
    .sort((a, b) => cmpKey(a.key, b.key));
  return { todo, done: rest.filter((r) => !todo.includes(r)), wont, thin };
}

const safeName = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").replace(/^\.+/, "_").slice(0, 80) || "datei";
/** Pfad eines Anhangs in der ZIP-Datei. Eindeutig, auch wenn zwei Anhänge gleich heißen. */
export const attachmentFile = (r: Req, a: Attachment, i: number) => `anhaenge/${r.key}/${String(i + 1).padStart(2, "0")}-${safeName(a.name)}`;

export function buildOrder(p: Project, versionId: string, phaseId: string, now = Date.now()): Order | null {
  const v = p.versions.find((x) => x.id === versionId);
  const ph = v?.phases.find((x) => x.id === phaseId);
  if (!v || !ph) return null;
  const ix = menuIndex(p);
  const plan = planOrder(p, versionId, phaseId);
  const keyOf = (id: string | null) => p.reqs.find((x) => x.id === id)?.key ?? null;
  const one = (r: Req): OrderReq => ({
    id: r.id,
    key: r.key,
    title: r.title,
    frontend: ix.feName(r.fe),
    alsoFrontends: r.also.map((f) => ix.feName(f)).filter(Boolean),
    menuPath: r.menuId && ix.byId.has(r.menuId) ? ix.pathOf(r.menuId) : "",
    priority: PRIO[r.prio].label,
    status: STATUS[r.status].label,
    description: r.desc,
    userStory: storySentence(r),
    criteria: r.criteria.map((c) => ({ id: c.id, text: c.text, done: c.done, tested: !!c.tested })),
    prerequisites: r.prereqIds
      .map((i) => p.prereqs.find((q) => q.id === i))
      .filter((q): q is NonNullable<typeof q> => !!q)
      .map((q) => ({ title: q.title, type: PRE_TYPE[q.type], done: q.done })),
    partOf: keyOf(r.parentId),
    parts: partsOf(p, r.id).map((x) => x.key),
    attachments: r.attachments.map((a, i) => ({ file: attachmentFile(r, a, i), name: a.name, type: a.type })),
    changedSince: r.impl && changedSinceImpl(r) ? { implementedAt: new Date(r.impl.at).toISOString(), note: r.impl.note, before: r.impl.snap } : null,
  });
  const brief: Record<string, string> = {};
  for (const f of BRIEF_FIELDS) brief[f.label] = p.brief[f.key].trim();
  const stamp = new Date(now).toISOString();
  return {
    format: ORDER_FORMAT,
    id: "auftrag-" + stamp.slice(0, 10) + "-" + uid().slice(0, 5),
    name: nextReleaseName(p),
    createdAt: stamp,
    project: { id: p.id, name: p.name },
    version: { id: v.id, name: v.name },
    phase: { id: ph.id, name: ph.name },
    frontends: p.frontends.map((f) => f.name),
    brief,
    briefMissing: BRIEF_FIELDS.filter((f) => !p.brief[f.key].trim()).map((f) => f.label),
    requirements: withParts(plan.todo).map((x) => one(x.r)),
    context: {
      alreadyImplemented: plan.done.sort((a, b) => cmpKey(a.key, b.key)).map((r) => ({ key: r.key, title: r.title, status: STATUS[r.status].label })),
      wont: plan.wont.sort((a, b) => cmpKey(a.key, b.key)).map((r) => ({ key: r.key, title: r.title })),
      otherPhases: liveReqs(p)
        .filter((r) => r.versionId === v.id && r.phaseId !== ph.id && r.prio !== "W")
        .sort((a, b) => cmpKey(a.key, b.key))
        .map((r) => ({ phase: v.phases.find((x) => x.id === r.phaseId)?.name ?? "Ohne Phase", key: r.key, title: r.title, status: STATUS[r.status].label })),
    },
  };
}

/** Der Auftrag als lesbarer Text (liegt als AUFTRAG.md neben der JSON-Datei). */
export function orderMarkdown(o: Order): string {
  const L: string[] = [];
  L.push(`# Umsetzungsauftrag ${o.name}: ${o.project.name}`, "", `${o.version.name} · ${o.phase.name} · erstellt ${o.createdAt.slice(0, 10)} · Kennung ${o.id}`, "");
  L.push("Maßgeblich ist `auftrag.json`. Diese Datei zeigt denselben Inhalt in lesbarer Form.", "");
  L.push("## Steckbrief", "");
  for (const [k, v] of Object.entries(o.brief)) L.push(`**${k}:** ${v || "_nicht angegeben_"}`, "");
  if (o.frontends.length > 1) L.push(`**Frontends:** ${o.frontends.join(", ")}`, "");
  L.push(`## Umzusetzen (${o.requirements.length})`, "");
  for (const r of o.requirements) {
    L.push(`### ${r.key} ${r.title || "Ohne Titel"}`, "");
    const place = [r.frontend, r.menuPath].filter(Boolean).join(" › ");
    L.push(`- Priorität: ${r.priority} · Status: ${r.status}` + (place ? ` · Ort: ${place}` : ""));
    if (r.alsoFrontends.length) L.push(`- Betrifft auch: ${r.alsoFrontends.join(", ")}`);
    if (r.partOf) L.push(`- Teil von ${r.partOf}`);
    if (r.parts.length) L.push(`- Teilanforderungen: ${r.parts.join(", ")}`);
    L.push("");
    if (r.description.trim()) L.push(r.description.trim(), "");
    if (r.userStory) L.push(`_${r.userStory}_`, "");
    if (r.criteria.length) {
      L.push("Akzeptanzkriterien:", "");
      for (const c of r.criteria) L.push(`- [${c.done ? "x" : " "}] ${c.text}${c.tested ? " (Test grün)" : ""}`);
      L.push("");
    }
    if (r.prerequisites.length) {
      L.push("Voraussetzungen:", "");
      for (const q of r.prerequisites) L.push(`- ${q.title} (${q.type}, ${q.done ? "erfüllt" : "offen"})`);
      L.push("");
    }
    if (r.attachments.length) {
      L.push("Anhänge:", "");
      for (const a of r.attachments) L.push(`- ${a.file}`);
      L.push("");
    }
    if (r.changedSince) {
      const b = r.changedSince.before;
      L.push(`**Geändert seit der Umsetzung vom ${r.changedSince.implementedAt.slice(0, 10)}.** Umgesetzt war:`, "");
      L.push(`- Titel: ${b.title}`);
      if (b.desc) L.push(`- Beschreibung: ${b.desc.replace(/\n/g, " ")}`);
      if (b.story) L.push(`- User Story: ${b.story}`);
      for (const c of b.criteria) L.push(`- Kriterium: ${c}`);
      if (r.changedSince.note) L.push(`- Notiz von damals: ${r.changedSince.note.replace(/\n/g, " ")}`);
      L.push("");
    }
  }
  if (!o.requirements.length) L.push("_In dieser Phase ist nichts offen._", "");
  const c = o.context;
  if (c.alreadyImplemented.length || c.wont.length || c.otherPhases.length) {
    L.push("## Zur Einordnung (nicht umzusetzen)", "");
    if (c.alreadyImplemented.length) L.push("Schon umgesetzt in dieser Phase:", "", ...c.alreadyImplemented.map((r) => `- ${r.key} ${r.title} (${r.status})`), "");
    if (c.wont.length) L.push("Ausdrücklich nicht (Won’t):", "", ...c.wont.map((r) => `- ${r.key} ${r.title}`), "");
    if (c.otherPhases.length) L.push("Andere Phasen dieser Version:", "", ...c.otherPhases.map((r) => `- ${r.phase}: ${r.key} ${r.title} (${r.status})`), "");
  }
  return L.join("\n");
}

// ---------------------------------------------------------------- Rückmeldung

export interface FeedbackItem {
  /** interne Kennung der Anforderung aus dem Auftrag */
  id: string;
  key?: string;
  /** neuer Status: review (umgesetzt, zu prüfen), wip (teilweise), open (nicht begonnen) */
  status?: Status;
  note?: string;
  /**
   * Kennungen der Kriterien, deren automatischer Test grün ist (bei neuen Kriterien aus addCriteria ihr Text).
   * Das setzt nur die Markierung „Test grün“. Den Haken setzt allein der Nutzer.
   */
  criteriaTested?: string[];
  /** Kennungen abgehakter Kriterien, die der Nutzer neu prüfen soll: Der Haken wird entfernt. */
  criteriaReopen?: string[];
  /** geklärte Ergänzungen aus den Rückfragen */
  update?: { description?: string; addCriteria?: string[] };
}
/**
 * Neue Anforderung, die Claude vorschlägt (etwa aus einem Entwurf). Verweise gehen über Namen,
 * weil Claude die Kennungen im Katalog nicht kennt. Die REQ-Nummer vergibt der Katalog.
 */
export interface FeedbackNewReq {
  /** vorläufige Kennung im Entwurf, z. B. BR-03; nur für Verweise innerhalb der Datei */
  ref: string;
  title: string;
  /** Name des Frontends */
  frontend: string;
  /** Namen weiterer betroffener Frontends */
  also: string[];
  /** Menüpfad, Namen mit " / " getrennt */
  menuPath: string;
  prio: Prio;
  desc: string;
  story: Story;
  criteria: string[];
  /** Name der Version und der Phase; eine fehlende Phase wird in der Version angelegt */
  version: string;
  phase: string;
  /** vorläufige Kennungen der Anforderungen, auf denen diese aufbaut; erscheinen als Satz in der Beschreibung */
  after: string[];
}
/** Frühere Version, die eine Rückmeldung nachträglich benennt (Aufträge aus der Zeit vor der Zählung). */
export interface FeedbackRelease {
  orderId: string;
  /** V0.01 … */
  name: string;
  /** Erstellung des Auftrags (ms) */
  at: number;
  /** Version und Phase, z. B. „V1.0 · Phase 1 - Zähler- & Liegenschaftsliste“ */
  scope: string;
  /** interne Kennungen der damals umgesetzten Anforderungen */
  reqIds: string[];
}
export interface Feedback {
  format: typeof FEEDBACK_FORMAT;
  orderId: string;
  projectId: string;
  createdAt?: string;
  summary?: string;
  items: FeedbackItem[];
  /** fehlt bei älteren Rückmeldungen */
  newRequirements?: FeedbackNewReq[];
  /** frühere Versionen nachträglich benennen; fehlt meist */
  releases?: FeedbackRelease[];
}

const PRIO_NAMES: Record<string, Prio> = { m: "M", must: "M", s: "S", should: "S", c: "C", could: "C", w: "W", "won't": "W", "won’t": "W", wont: "W" };

export function parseFeedback(raw: unknown): Feedback {
  const j = raw as Record<string, unknown>;
  if (!j || typeof j !== "object" || j.format !== FEEDBACK_FORMAT || !(Array.isArray(j.items) || Array.isArray(j.newRequirements) || Array.isArray(j.releases))) throw new Error("Datei ist keine Rückmeldung.");
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const newRequirements = (Array.isArray(j.newRequirements) ? (j.newRequirements as Record<string, unknown>[]) : [])
    .filter((x) => x && typeof x === "object" && str(x.title))
    .map((x, i): FeedbackNewReq => {
      const st = (x.story && typeof x.story === "object" ? x.story : {}) as Record<string, unknown>;
      return {
        ref: str(x.ref) || "#" + (i + 1),
        title: str(x.title),
        frontend: str(x.frontend),
        also: strs(x.also).map((t) => t.trim()),
        menuPath: str(x.menuPath),
        prio: PRIO_NAMES[str(x.priority ?? x.prio).toLowerCase()] ?? "S",
        desc: typeof x.description === "string" ? x.description.trim() : "",
        story: { role: str(st.role), goal: str(st.goal), benefit: str(st.benefit) },
        criteria: strs(x.criteria).map((t) => t.trim()).filter(Boolean),
        version: str(x.version),
        phase: str(x.phase),
        after: strs(x.after),
      };
    });
  return {
    format: FEEDBACK_FORMAT,
    orderId: typeof j.orderId === "string" ? j.orderId : "",
    projectId: typeof j.projectId === "string" ? j.projectId : "",
    createdAt: typeof j.createdAt === "string" ? j.createdAt : undefined,
    summary: typeof j.summary === "string" ? j.summary : undefined,
    newRequirements,
    releases: (Array.isArray(j.releases) ? (j.releases as Record<string, unknown>[]) : [])
      .filter((x) => x && typeof x === "object" && str(x.orderId) && releaseNo(str(x.name)))
      .map(
        (x): FeedbackRelease => ({
          orderId: str(x.orderId),
          name: releaseName(releaseNo(str(x.name))),
          at: Date.parse(str(x.createdAt)) || orderDate(str(x.orderId)) || 0,
          scope: str(x.scope),
          reqIds: strs(x.reqIds),
        }),
      ),
    items: ((Array.isArray(j.items) ? j.items : []) as Record<string, unknown>[])
      .filter((x) => x && typeof x === "object" && typeof x.id === "string")
      .map((x) => {
        const u = (x.update && typeof x.update === "object" ? x.update : {}) as Record<string, unknown>;
        // „Erledigt“ setzt nur der Mensch nach seiner Abnahme: aus done wird review.
        const st = x.status === "done" ? "review" : x.status;
        return {
          id: x.id as string,
          key: typeof x.key === "string" ? x.key : undefined,
          status: st === "open" || st === "wip" || st === "review" ? st : undefined,
          note: typeof x.note === "string" ? x.note : undefined,
          // Ältere Rückmeldungen nennen die getesteten Kriterien „criteriaDone“.
          criteriaTested: [...new Set([...strs(x.criteriaTested), ...strs(x.criteriaDone)])],
          criteriaReopen: strs(x.criteriaReopen),
          update: { description: typeof u.description === "string" ? u.description : undefined, addCriteria: strs(u.addCriteria).map((t) => t.trim()).filter(Boolean) },
        };
      }),
  };
}

export interface FeedbackChange {
  id: string;
  key: string;
  title: string;
  /** null = Status bleibt */
  statusFrom: Status;
  statusTo: Status | null;
  /** bekommen neu die Markierung „Test grün“ */
  criteriaTested: string[];
  /** abgehakte Kriterien, deren Haken entfernt wird */
  criteriaReopened: string[];
  criteriaAdded: string[];
  descChanged: boolean;
  note: string;
}
export interface NewReqPlan {
  n: FeedbackNewReq;
  /** gibt es schon (gleicher Titel im selben Frontend): wird übersprungen */
  exists: string | null;
  feId: string;
  feName: string;
  alsoIds: string[];
  menuId: string | null;
  /** gefundener Menüpfad, leer = ohne Menüpunkt */
  menuFound: string;
  versionId: string | null;
  /** gefundene Phase oder null; newPhase = wird in der Version angelegt */
  phaseId: string | null;
  newPhase: string | null;
  /** „V1.0 · Phase 4 …“ oder „nicht eingeplant“ */
  where: string;
}
export interface FeedbackPreview {
  /** passt die Rückmeldung zu diesem Projekt? */
  projectOk: boolean;
  /** Name, unter dem dieser Auftrag als Version vermerkt wird; null = die Rückmeldung meldet nichts Umgesetztes */
  release: string | null;
  /** frühere Versionen, die die Rückmeldung benennt; count = gefundene Anforderungen */
  releases: { name: string; at: number; scope: string; count: number; known: boolean }[];
  changes: FeedbackChange[];
  /** Einträge, deren Anforderung es nicht (mehr) gibt */
  unknown: string[];
  added: NewReqPlan[];
}

const norm = (t: string) => t.trim().toLowerCase().replace(/\s+/g, " ");

/** Wohin kämen die neuen Anforderungen? Ändert nichts am Projekt. */
export function planNewReqs(p: Project, list: FeedbackNewReq[]): NewReqPlan[] {
  const ix = menuIndex(p);
  const live = liveReqs(p);
  return list.map((n) => {
    const fe = p.frontends.find((f) => norm(f.name) === norm(n.frontend)) ?? p.frontends[0];
    // Menüpfad Schritt für Schritt suchen; es gilt der tiefste gefundene Punkt.
    let menuId: string | null = null;
    let list2 = ix.roots(fe.id);
    for (const seg of n.menuPath.split(" / ").map(norm).filter(Boolean)) {
      const hit = list2.find((m) => norm(m.name) === seg);
      if (!hit) break;
      menuId = hit.id;
      list2 = ix.kids(hit.id);
    }
    const v = p.versions.find((x) => norm(x.name) === norm(n.version)) ?? null;
    const ph = v && n.phase ? (v.phases.find((x) => norm(x.name) === norm(n.phase)) ?? null) : null;
    const newPhase = v && n.phase && !ph ? n.phase : null;
    const dup = live.find((r) => r.fe === fe.id && norm(r.title) === norm(n.title));
    return {
      n,
      exists: dup ? dup.key : null,
      feId: fe.id,
      feName: fe.name,
      alsoIds: p.frontends.filter((f) => f.id !== fe.id && n.also.some((a) => norm(a) === norm(f.name))).map((f) => f.id),
      menuId,
      menuFound: menuId ? ix.pathOf(menuId) : "",
      versionId: v?.id ?? null,
      phaseId: ph?.id ?? null,
      newPhase,
      where: v ? v.name + " · " + (ph?.name ?? newPhase ?? "ohne Phase") : "nicht eingeplant",
    };
  });
}

/** Was würde die Rückmeldung ändern? Ändert nichts am Projekt. */
export function previewFeedback(p: Project, f: Feedback): FeedbackPreview {
  const changes: FeedbackChange[] = [];
  const unknown: string[] = [];
  for (const it of f.items) {
    const r = p.reqs.find((x) => x.id === it.id && !x.deletedAt);
    if (!r) {
      unknown.push(it.key || it.id);
      continue;
    }
    const tested = new Set(it.criteriaTested);
    const reopen = new Set(it.criteriaReopen);
    const add = (it.update?.addCriteria ?? []).filter((t) => !r.criteria.some((c) => c.text.trim() === t));
    changes.push({
      id: r.id,
      key: r.key,
      title: r.title,
      statusFrom: r.status,
      statusTo: it.status && it.status !== r.status ? it.status : null,
      criteriaTested: [...r.criteria.filter((c) => tested.has(c.id) && !c.tested).map((c) => c.text), ...add.filter((t) => tested.has(t))],
      criteriaReopened: r.criteria.filter((c) => reopen.has(c.id) && c.done).map((c) => c.text),
      criteriaAdded: add,
      descChanged: it.update?.description !== undefined && it.update.description.trim() !== r.desc.trim(),
      note: (it.note ?? "").trim(),
    });
  }
  changes.sort((a, b) => cmpKey(a.key, b.key));
  const ids = new Set(p.reqs.map((r) => r.id));
  return {
    projectOk: f.projectId === p.id,
    release: builtIds(p, f).length ? releaseFor(p, f) : null,
    releases: (f.releases ?? []).map((x) => ({ name: x.name, at: x.at, scope: x.scope, count: x.reqIds.filter((id) => ids.has(id)).length, known: !!releaseByOrder(p, x.orderId)?.doneAt })),
    changes,
    unknown,
    added: planNewReqs(p, f.newRequirements ?? []),
  };
}

/** Anforderungen, die die Rückmeldung als umgesetzt oder teilweise umgesetzt meldet. */
function builtIds(p: Project, f: Feedback): string[] {
  return f.items.filter((it) => (it.status === "review" || it.status === "wip") && p.reqs.some((r) => r.id === it.id && !r.deletedAt)).map((it) => it.id);
}
/** Name, den der Auftrag der Rückmeldung als Version bekommt (ohne etwas zu ändern). */
function releaseFor(p: Project, f: Feedback): string {
  const known = releaseByOrder(p, f.orderId);
  const listed = f.releases?.find((x) => x.orderId === f.orderId);
  if (listed) return listed.name;
  const taken = new Set(p.releases.filter((r) => r !== known).map((r) => r.name));
  for (const x of f.releases ?? []) taken.add(x.name);
  if (known && releaseNo(known.name) && !taken.has(known.name)) return known.name;
  const max = [...taken].reduce((m, x) => Math.max(m, releaseNo(x)), 0);
  return releaseName(max + 1);
}

/**
 * Rückmeldung in das Projekt übertragen (das Projekt wird verändert; Aufrufer stempelt und speichert).
 * Der danach geltende Inhalt wird als umgesetzter Stand vermerkt, sobald eine Anforderung als umgesetzt gemeldet ist.
 */
export function applyFeedback(p: Project, f: Feedback, now = Date.now()): number {
  let n = 0;
  // Zuerst frühere Versionen benennen, dann diesen Auftrag als Version vermerken.
  if (f.releases?.length) importReleases(p, f.releases, now);
  const built = builtIds(p, f);
  const first = p.reqs.find((r) => r.id === built[0]);
  const rel = built.length && f.orderId ? completeRelease(p, f.orderId, { at: orderDate(f.orderId) ?? (f.createdAt ? Date.parse(f.createdAt) || now : now), scope: first ? vpLabel(p, first.versionId, first.phaseId) : "", reqIds: built }, now) : null;
  const from = "Rückmeldung" + (rel ? " " + rel.name : "");
  for (const it of f.items) {
    const r = p.reqs.find((x) => x.id === it.id && !x.deletedAt);
    if (!r) continue;
    n++;
    if (it.update?.description !== undefined && it.update.description.trim()) r.desc = it.update.description;
    for (const t of it.update?.addCriteria ?? []) if (!r.criteria.some((c) => c.text.trim() === t)) r.criteria.push({ id: uid("c"), text: t, done: false });
    // „Test grün“ gibt den Stand der letzten Rückmeldung wieder; der Haken bleibt dem Nutzer vorbehalten.
    const tested = new Set(it.criteriaTested);
    const reopen = new Set(it.criteriaReopen);
    const meldetTests = tested.size > 0 || it.status === "review";
    for (const c of r.criteria) {
      if (meldetTests) {
        if (tested.has(c.id) || tested.has(c.text.trim())) c.tested = true;
        else delete c.tested;
      }
      if (reopen.has(c.id)) c.done = false;
    }
    if (it.status) r.status = it.status;
    const note = (it.note ?? "").trim();
    if (it.status === "review") r.impl = { at: now, order: f.orderId, note, snap: implSnap(r) };
    // Die Notiz steht zusätzlich im Verlauf, damit sie auch bei „teilweise“ oder „nicht begonnen“ sichtbar bleibt.
    if (note) r.history.unshift({ date: new Date(now).toISOString(), from, to: STATUS[r.status].label + ": " + note });
  }
  // Neue Anforderungen: fehlende Phasen anlegen, dann anlegen in Reihenfolge der Datei.
  const plans = planNewReqs(p, f.newRequirements ?? []).filter((x) => !x.exists);
  const phaseIds = new Map<string, string>();
  for (const x of plans) {
    if (!x.newPhase || !x.versionId) continue;
    const k = x.versionId + "|" + norm(x.newPhase);
    if (phaseIds.has(k)) continue;
    const v = p.versions.find((y) => y.id === x.versionId)!;
    const id = uid("p");
    v.phases.push({ id, name: x.newPhase, o: nextOrder(v.phases), u: 0 });
    phaseIds.set(k, id);
  }
  const keys = new Map<string, string>();
  const made: [Req, FeedbackNewReq][] = [];
  plans.forEach((x, i) => {
    const r = newReq(p, x.menuId, x.feId, now + i);
    r.title = x.n.title;
    r.also = x.alsoIds;
    r.prio = x.n.prio;
    r.desc = x.n.desc;
    r.story = { ...x.n.story };
    r.criteria = x.n.criteria.map((t) => ({ id: uid("c"), text: t, done: false }));
    r.versionId = x.versionId;
    r.phaseId = x.phaseId ?? (x.newPhase && x.versionId ? (phaseIds.get(x.versionId + "|" + norm(x.newPhase)) ?? null) : null);
    r.history.unshift({ date: new Date(now).toISOString(), from: "Rückmeldung", to: "Angelegt aus " + x.n.ref + (f.orderId ? " (" + f.orderId + ")" : "") });
    keys.set(x.n.ref, r.key);
    made.push([r, x.n]);
    n++;
  });
  // Abhängigkeiten als Satz in der Beschreibung, mit den neuen REQ-Nummern.
  for (const [r, x] of made) {
    const refs = x.after.map((a) => keys.get(a) ?? a);
    if (refs.length) r.desc = (r.desc ? r.desc + "\n\n" : "") + "Baut auf: " + refs.join(", ");
    r.desc = r.desc.replace(/\b[A-Z]{2,3}-\d{2}\b/g, (m) => keys.get(m) ?? m);
    for (const c of r.criteria) c.text = c.text.replace(/\b[A-Z]{2,3}-\d{2}\b/g, (m) => keys.get(m) ?? m);
  }
  return n;
}
