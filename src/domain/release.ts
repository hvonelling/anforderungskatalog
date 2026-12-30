// Umgesetzte Versionen: Jeder Auftrag an Claude bekommt fortlaufend einen Namen V0.01, V0.02 …
//
// Regeln:
// - Der Export vergibt die nächste Nummer nach der höchsten zurückgemeldeten Version.
// - Wird erneut exportiert, bevor die Rückmeldung da ist, übernimmt der neue Auftrag die Nummer des alten.
// - Fest wird die Nummer mit der Rückmeldung. Kommt eine Rückmeldung zu einem Auftrag, den das Tool nicht kennt
//   (etwa einem Export aus der Zeit vor der Zählung), bekommt er die nächste freie Nummer.
// - Eine Rückmeldung kann eine Liste früherer Versionen mitbringen (Feld releases). Deren Namen gehen vor,
//   ein anderer Auftrag mit demselben Namen rückt nach hinten.
// - Bleiben nach einem Abgleich zwei Aufträge mit demselben Namen, behält ihn der zuerst zurückgemeldete.

import type { Project, Release } from "./types";

export const releaseName = (n: number) => "V0." + String(n).padStart(2, "0");
/** Laufende Nummer aus dem Namen, 0 = kein gültiger Name */
export const releaseNo = (name: string) => Number(/^V0\.(\d+)$/.exec(name.trim())?.[1] ?? 0);
const maxNo = (list: Release[]) => list.reduce((m, r) => Math.max(m, releaseNo(r.name)), 0);

/** Name, den ein jetzt exportierter Auftrag bekommt. */
export const nextReleaseName = (p: Project) => releaseName(maxNo(p.releases.filter((r) => r.doneAt !== null)) + 1);

/** Versionen in Reihenfolge der Nummer, die jüngste zuletzt. */
export const sortReleases = (list: Release[]) => [...list].sort((a, b) => releaseNo(a.name) - releaseNo(b.name) || a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** Zurückgemeldete Versionen, in denen eine Anforderung umgesetzt wurde. */
export const releasesOf = (p: Project, reqId: string) => sortReleases(p.releases.filter((r) => r.doneAt !== null && r.reqIds.includes(reqId)));
export const releaseByOrder = (p: Project, orderId: string) => p.releases.find((r) => r.id === orderId) ?? null;

/** Auftrag exportiert: Nummer vormerken. Ein noch offener Auftrag mit derselben Nummer wird dabei ersetzt. */
export function reserveRelease(p: Project, orderId: string, at: number, scope: string): Release {
  const name = nextReleaseName(p);
  p.releases = p.releases.filter((r) => r.id !== orderId && !(r.doneAt === null && r.name === name));
  const rel: Release = { id: orderId, name, at, scope, reqIds: [], doneAt: null, u: 0 };
  p.releases.push(rel);
  tidyReleases(p);
  return rel;
}

/** Auftrag noch nicht zurückgemeldet und nicht mehr gebraucht: Vormerkung löschen. */
export function discardRelease(p: Project, orderId: string) {
  p.releases = p.releases.filter((r) => !(r.id === orderId && r.doneAt === null));
}

/** Datum aus der Kennung eines Auftrags (auftrag-2026-12-30-0gwzp), sonst null. */
export function orderDate(orderId: string): number | null {
  const m = /^auftrag-(\d{4})-(\d\d)-(\d\d)-/.exec(orderId);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], 12) : null;
}

/**
 * Rückmeldung eingelesen: Version festschreiben. Ein bekannter Auftrag behält seine Nummer,
 * ein unbekannter bekommt die nächste freie.
 */
export function completeRelease(p: Project, orderId: string, o: { at?: number; scope?: string; reqIds: string[] }, now: number): Release {
  let rel = releaseByOrder(p, orderId);
  if (!rel) {
    rel = { id: orderId, name: "", at: o.at ?? now, scope: o.scope ?? "", reqIds: [], doneAt: null, u: 0 };
    p.releases.push(rel);
  }
  const taken = new Set(p.releases.filter((r) => r !== rel).map((r) => r.name));
  if (!releaseNo(rel.name) || taken.has(rel.name)) rel.name = releaseName(maxNo(p.releases) + 1);
  if (!rel.scope && o.scope) rel.scope = o.scope;
  rel.reqIds = [...new Set([...rel.reqIds, ...o.reqIds])];
  rel.doneAt = rel.doneAt ?? now;
  tidyReleases(p);
  return rel;
}

/** Frühere Versionen aus einer Rückmeldung übernehmen. Ihre Namen gehen vor. */
export function importReleases(p: Project, list: { orderId: string; name: string; at: number; scope: string; reqIds: string[] }[], now: number): number {
  const names = new Set(list.map((x) => x.name));
  const ids = new Set(list.map((x) => x.orderId));
  // Andere Aufträge mit einem dieser Namen rücken nach hinten.
  for (const r of p.releases) if (!ids.has(r.id) && names.has(r.name)) r.name = "";
  for (const x of list) {
    const old = releaseByOrder(p, x.orderId);
    const rel: Release = old ?? { id: x.orderId, name: x.name, at: x.at, scope: x.scope, reqIds: [], doneAt: null, u: 0 };
    rel.name = x.name;
    rel.at = x.at;
    if (x.scope) rel.scope = x.scope;
    rel.reqIds = [...new Set([...rel.reqIds, ...x.reqIds])];
    rel.doneAt = rel.doneAt ?? now;
    if (!old) p.releases.push(rel);
  }
  tidyReleases(p);
  return list.length;
}

/**
 * Namen eindeutig machen und Verweise bereinigen. Hängt nur vom Inhalt ab, damit zwei Geräte
 * aus demselben Stand dasselbe Ergebnis bekommen.
 */
export function tidyReleases(p: Project) {
  const reqs = new Set(p.reqs.map((r) => r.id));
  const seen = new Set<string>();
  p.releases = p.releases.filter((r) => r.id && !seen.has(r.id) && !!seen.add(r.id));
  for (const r of p.releases) r.reqIds = [...new Set(r.reqIds)].filter((id) => reqs.has(id));
  const byTime = (a: Release, b: Release) => (a.doneAt ?? 0) - (b.doneAt ?? 0) || a.at - b.at || (a.id < b.id ? -1 : 1);
  const done = p.releases.filter((r) => r.doneAt !== null).sort(byTime);
  const open = p.releases.filter((r) => r.doneAt === null).sort(byTime);
  const used = new Set<string>();
  const later: Release[] = [];
  for (const r of [...done, ...open]) {
    const no = releaseNo(r.name);
    const name = no ? releaseName(no) : ""; // einheitliche Schreibweise V0.07
    if (!name || used.has(name)) later.push(r);
    else {
      r.name = name;
      used.add(name);
    }
  }
  let n = [...used].reduce((m, x) => Math.max(m, releaseNo(x)), 0);
  for (const r of later) {
    n += 1;
    r.name = releaseName(n);
  }
  p.releases = sortReleases(p.releases);
}
