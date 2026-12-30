// Datenmodell des Anforderungskatalogs.
//
// Jeder abgleichbare Datensatz trägt "u" (letzte Änderung in ms). Beim Zusammenführen
// zweier Stände gewinnt je Datensatz der neuere. Gelöschte Datensätze stehen mit
// Löschzeitpunkt in "gone", damit sie auf anderen Geräten nicht wieder auftauchen.

export type Prio = "M" | "S" | "C" | "W";
export type Status = "open" | "wip" | "review" | "done";
export type PreType = "tech" | "user";

/** Farben für Menüpunkte. Die Farbwerte stehen je Design in styles.css (--c-<Schlüssel>). */
export const COLORS = ["rot", "orange", "gelb", "gruen", "tuerkis", "blau", "violett", "pink"] as const;
export type Color = (typeof COLORS)[number];
export const COLOR_LABEL: Record<Color, string> = { rot: "Rot", orange: "Orange", gelb: "Gelb", gruen: "Grün", tuerkis: "Türkis", blau: "Blau", violett: "Violett", pink: "Pink" };

/** Steckbrief: Rahmenbedingungen, die für die Umsetzung eines Projekts nötig sind und in keiner einzelnen Anforderung stehen. */
export interface Brief {
  purpose: string;
  users: string;
  tech: string;
  hosting: string;
  auth: string;
  data: string;
  design: string;
  codePath: string;
  taboos: string;
  u: number;
}
export const BRIEF_FIELDS: { key: Exclude<keyof Brief, "u">; label: string; hint: string }[] = [
  { key: "purpose", label: "Zweck", hint: "Wozu gibt es das Programm, welches Problem löst es?" },
  { key: "users", label: "Nutzergruppen", hint: "Wer arbeitet damit, in welcher Rolle, wie viele Personen?" },
  { key: "tech", label: "Technik", hint: "Vorgaben zu Sprache, Frameworks, Datenbank. Leer lassen, wenn frei wählbar." },
  { key: "hosting", label: "Betrieb und Hosting", hint: "Wo soll es laufen: eigener Server, Cloud, nur im Browser?" },
  { key: "auth", label: "Anmeldung und Rechte", hint: "Wie melden sich Nutzer an, welche Rolle darf was?" },
  { key: "data", label: "Daten und Schnittstellen", hint: "Welche Daten entstehen, was ist vertraulich, welche Systeme sind anzubinden?" },
  { key: "design", label: "Gestaltung", hint: "Farben, Schrift, Vorbilder, hell oder dunkel, Handy oder nur PC." },
  { key: "codePath", label: "Ablageort des Codes", hint: "Ordner auf diesem PC und, falls vorhanden, das Git-Repo. Beispiel: C:\\Users\\Henrik\\Documents\\CLaude\\Energieportal" },
  { key: "taboos", label: "Ausdrücklich nicht", hint: "Was nicht gebaut oder nicht angefasst werden soll." },
];

/** Inhalt einer Anforderung, soweit er für die Umsetzung zählt. */
export interface ImplSnap {
  title: string;
  desc: string;
  story: string;
  criteria: string[];
}
/** Vermerk einer Umsetzung, gesetzt beim Einlesen einer Rückmeldung. */
export interface Impl {
  at: number;
  /** Kennung des Auftrags */
  order: string;
  note: string;
  /** Stand, der umgesetzt wurde. Weicht der heutige Inhalt ab, gilt die Anforderung als „geändert seit Umsetzung“. */
  snap: ImplSnap;
}

/** Ein Frontend des Produkts (Admin, Kunde, Dienstleister …) mit eigenem Menübaum. */
export interface Frontend {
  id: string;
  name: string;
  o: number;
  u: number;
}
export interface MenuNode {
  id: string;
  name: string;
  parent: string | null;
  /** Frontend, zu dem der Baum gehört. Maßgeblich ist der Hauptmenüpunkt; Unterpunkte führen den Wert nur mit. */
  fe: string | null;
  color: Color | null;
  /** Reihenfolge unter Geschwistern */
  o: number;
  u: number;
}
export interface Phase {
  id: string;
  name: string;
  o: number;
  u: number;
}
export interface Version {
  id: string;
  name: string;
  phases: Phase[];
  o: number;
  u: number;
}
export interface Prereq {
  id: string;
  title: string;
  type: PreType;
  done: boolean;
  o: number;
  u: number;
}
export interface Criterion {
  id: string;
  text: string;
  /** Haken des Nutzers: von ihm geprüft und abgenommen. Eine Rückmeldung setzt ihn nie. */
  done: boolean;
  /** Laut letzter Rückmeldung läuft der automatische Test zu diesem Kriterium grün. */
  tested?: boolean;
}
/** Nur die Beschreibung des Anhangs. Der Inhalt liegt getrennt (IndexedDB bzw. eigene Datei im Repo). */
export interface Attachment {
  id: string;
  name: string;
  type: string;
  size: number;
}
export interface HistoryEntry {
  date: string;
  from: string;
  to: string;
}
export interface Story {
  role: string;
  goal: string;
  benefit: string;
}
export interface Req {
  id: string;
  /** REQ-012, Teilanforderungen REQ-012.1 */
  key: string;
  title: string;
  menuId: string | null;
  /** Frontend. Mit Menüpunkt folgt es dessen Baum, ohne Menüpunkt gilt dieser Wert. */
  fe: string | null;
  /** Weitere Frontends, die diese Anforderung betrifft */
  also: string[];
  /** gesetzt = Teilanforderung dieser Anforderung (nur eine Ebene). Ort (Menüpunkt, Frontend) folgt dann der großen Anforderung. */
  parentId: string | null;
  /** null = noch nie über einen Auftrag umgesetzt */
  impl: Impl | null;
  prio: Prio;
  status: Status;
  versionId: string | null;
  phaseId: string | null;
  prereqIds: string[];
  desc: string;
  story: Story;
  criteria: Criterion[];
  attachments: Attachment[];
  history: HistoryEntry[];
  createdAt: number;
  /** gesetzt = liegt im Papierkorb */
  deletedAt: number | null;
  u: number;
}
/**
 * Ablauf über Frontends hinweg: eine Folge von Anforderungen (je Schritt eine).
 * Wechselt der Ablauf das Frontend, regelt eine Anforderung die Übergabe.
 */
export interface Process {
  id: string;
  name: string;
  /** Anforderungs-IDs in Ablauf-Reihenfolge, jede höchstens einmal */
  steps: string[];
  /** "vonReqId>nachReqId" → ID der Anforderung, die die Übergabe regelt */
  handovers: Record<string, string>;
  o: number;
  u: number;
}
/** Notiz: Titel, Datum, kurzer Text, PDF zum Ansehen und bearbeitbare Arbeitsdatei (z. B. Xournal++ .xopp). */
export interface Note {
  id: string;
  title: string;
  /** JJJJ-MM-TT */
  date: string;
  text: string;
  pdf: Attachment | null;
  /** Arbeitsdatei zum Weiterschreiben */
  src: Attachment | null;
  /** verknüpfte Anforderungen */
  reqIds: string[];
  createdAt: number;
  o: number;
  u: number;
}
/**
 * Umgesetzte Version eines Projekts: ein Auftrag an Claude, fortlaufend benannt V0.01, V0.02 …
 * Die Nummer bekommt der Auftrag beim Export; fest wird sie mit der Rückmeldung.
 */
export interface Release {
  /** Kennung des Auftrags, z. B. auftrag-2026-12-30-0gwzp */
  id: string;
  /** V0.01, V0.02 … */
  name: string;
  /** Erstellung des Auftrags (ms) */
  at: number;
  /** Version und Phase des Auftrags, z. B. „V1.0 · Phase 4 - Feinschliff“ */
  scope: string;
  /** Anforderungen, die mit dieser Version umgesetzt oder teilweise umgesetzt wurden */
  reqIds: string[];
  /** Zeitpunkt der Rückmeldung; null = exportiert, Rückmeldung steht noch aus */
  doneAt: number | null;
  u: number;
}
export interface Project {
  format: 1;
  id: string;
  name: string;
  /** höchste vergebene laufende Nummer (REQ-007 → 7) */
  seq: number;
  /** nie leer (außer bei gelöschten Projekten) */
  frontends: Frontend[];
  /** false = Projekt aus der Zeit vor den Frontends; die App fragt einmal, ob die Hauptmenüpunkte Frontends werden sollen */
  feAsked: boolean;
  brief: Brief;
  menu: MenuNode[];
  versions: Version[];
  prereqs: Prereq[];
  reqs: Req[];
  processes: Process[];
  notes: Note[];
  /** Umgesetzte Versionen (Aufträge), älteste zuerst */
  releases: Release[];
  /** Löschmarken: Datensatz-ID → Löschzeitpunkt */
  gone: Record<string, number>;
  createdAt: number;
  /** gesetzt = Projekt gelöscht (bleibt als leere Marke für den Abgleich) */
  deletedAt: number | null;
  /** letzte Änderung an Name oder Löschzustand */
  u: number;
}

export const PRIO: Record<Prio, { label: string; rank: number }> = {
  M: { label: "Must", rank: 0 },
  S: { label: "Should", rank: 1 },
  C: { label: "Could", rank: 2 },
  W: { label: "Won’t", rank: 3 },
};
export const PRIOS: Prio[] = ["M", "S", "C", "W"];
export const STATUS: Record<Status, { label: string; rank: number }> = {
  open: { label: "Offen", rank: 0 },
  wip: { label: "In Arbeit", rank: 1 },
  review: { label: "Zu prüfen", rank: 2 },
  done: { label: "Erledigt", rank: 3 },
};
export const STATUSES: Status[] = ["open", "wip", "review", "done"];
export const PRE_TYPE: Record<PreType, string> = { tech: "Technisch", user: "Anwenderbezogen" };
