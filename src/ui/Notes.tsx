// Notizen: links die Liste, rechts die gewählte Notiz mit Angaben, Dateien, verknüpften Anforderungen und dem PDF.
// Geschrieben wird in einem Zeichenprogramm (z. B. Xournal++); hier liegen PDF und Arbeitsdatei.
// Am Handy: Liste, Antippen zeigt die Notiz mit „PDF öffnen“.

import { useEffect, useRef, useState } from "preact/hooks";
import type { Store } from "../app/store";
import { cmpKey } from "../domain/model";
import type { Attachment, Note, Project } from "../domain/types";
import { liveReqs } from "../domain/view";
import { fmtDateTime, fmtSize, val } from "./parts";

/** Adresse einer Datei zum Anzeigen oder Herunterladen; null = lädt, "" = nicht verfügbar. */
function useFileUrl(s: Store, pid: string, a: Attachment | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (!a) return;
    s.attachmentUrl(pid, a)
      .then((u) => alive && setUrl(u ?? ""))
      .catch(() => alive && setUrl(""));
    return () => {
      alive = false;
    };
  }, [a?.id, s.cfg]);
  return a ? url : "";
}

export const fmtDate = (d: string) => (/^\d{4}-\d\d-\d\d$/.test(d) ? d.slice(8, 10) + "." + d.slice(5, 7) + "." + d.slice(0, 4) : d);

/** Neueste zuerst: nach Datum, dann nach Anlage. */
export const sortNotes = (notes: Note[]) => [...notes].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

function FileRow({ s, pid, label, a, hint }: { s: Store; pid: string; label: string; a: Attachment | null; hint: string }) {
  const url = useFileUrl(s, pid, a);
  return (
    <div class="note-file">
      <span class="label">{label}</span>
      {a ? (
        <span class="grow cut small" title={a.name + " · " + fmtSize(a.size)}>
          {url ? (
            <a href={url} download={a.name} target="_blank" rel="noopener">
              {a.name}
            </a>
          ) : (
            a.name
          )}{" "}
          <span class="dim">· {fmtSize(a.size)}</span>
          {url === "" && <span class="warn"> · {s.cfg ? "nicht verfügbar" : "liegt auf einem anderen Gerät"}</span>}
        </span>
      ) : (
        <span class="grow small dim">{hint}</span>
      )}
    </div>
  );
}

function NoteEditor({ s, p, n }: { s: Store; p: Project; n: Note }) {
  const ro = s.ui.mobile;
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const pdfUrl = useFileUrl(s, p.id, n.pdf);
  const live = liveReqs(p).sort((a, b) => cmpKey(a.key, b.key));
  const linked = n.reqIds.map((id) => p.reqs.find((r) => r.id === id)).filter((r) => !!r);
  const free = live.filter((r) => !n.reqIds.includes(r.id));
  return (
    <section class="box note-edit">
      <div class="box-head">
        {ro ? (
          <b>{n.title || "Ohne Titel"}</b>
        ) : (
          <input class="ghost note-title" value={n.title} placeholder="Titel der Notiz" aria-label="Titel der Notiz" onInput={(e) => s.editNote(n.id, (x) => (x.title = val(e)))} />
        )}
        {ro ? (
          <span class="small muted">{fmtDate(n.date)}</span>
        ) : (
          <input class="field" type="date" value={n.date} aria-label="Datum" onInput={(e) => val(e) && s.editNote(n.id, (x) => (x.date = val(e)))} />
        )}
        {!ro && (
          <button
            type="button"
            class="btn sm quiet danger-hover"
            onClick={() => {
              if (confirm("Notiz „" + (n.title || "Ohne Titel") + "“ mit ihren Dateien löschen?")) s.removeNote(n.id);
            }}
          >
            Löschen
          </button>
        )}
      </div>
      <div class="note-body">
        {ro ? (
          n.text && <span style="white-space:pre-wrap">{n.text}</span>
        ) : (
          <textarea class="field" rows={3} value={n.text} placeholder="Kurzer Text: worum geht es, was ist offen …" aria-label="Text der Notiz" onInput={(e) => s.editNote(n.id, (x) => (x.text = val(e)))} />
        )}

        <div
          class={"note-files" + (over ? " over" : "")}
          onDragOver={(e) => {
            if (ro) return;
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            if (ro) return;
            e.preventDefault();
            setOver(false);
            if (e.dataTransfer?.files.length) void s.addNoteFiles(n.id, e.dataTransfer.files);
          }}
        >
          <FileRow s={s} pid={p.id} label="PDF" a={n.pdf} hint="Noch kein PDF. In Xournal++: Datei → Als PDF exportieren." />
          <FileRow s={s} pid={p.id} label="Arbeitsdatei" a={n.src} hint="Noch keine Arbeitsdatei (.xopp) zum Weiterschreiben." />
          {!ro && (
            <div class="hrow">
              <button type="button" class="btn sm" onClick={() => input.current?.click()}>
                {n.pdf || n.src ? "Neue Fassung hochladen …" : "Dateien hochladen …"}
              </button>
              <span class="tiny dim">PDF und .xopp hierher ziehen oder wählen. Eine neue Datei ersetzt die alte derselben Art.</span>
              <input
                ref={input}
                type="file"
                multiple
                accept=".pdf,.xopp,application/pdf"
                style="display:none"
                onChange={(e) => {
                  const el = e.target as HTMLInputElement;
                  if (el.files?.length) void s.addNoteFiles(n.id, el.files);
                  el.value = "";
                }}
              />
            </div>
          )}
        </div>

        <div class="note-links">
          <span class="label">Verknüpfte Anforderungen</span>
          <div class="hrow" style="flex-wrap:wrap;gap:6px">
            {linked.map((r) => (
              <span key={r!.id} class="tag note-req">
                <button type="button" class="linklike" onClick={() => s.set({ selReq: r!.id })} title="Anforderung öffnen">
                  <span class="mono">{r!.key}</span> {r!.title || "Ohne Titel"}
                </button>
                {!ro && (
                  <button type="button" class="icon-btn" aria-label={"Verknüpfung zu " + r!.key + " lösen"} onClick={() => s.toggleNoteReq(n.id, r!.id)}>
                    ×
                  </button>
                )}
              </span>
            ))}
            {linked.length === 0 && <span class="small dim">Keine. Eine Notiz kann für sich stehen.</span>}
          </div>
          {!ro && free.length > 0 && (
            <select
              class="field"
              value=""
              aria-label="Anforderung verknüpfen"
              onChange={(e) => {
                const v = val(e);
                (e.target as HTMLSelectElement).value = "";
                if (v) s.toggleNoteReq(n.id, v);
              }}
            >
              <option value="">+ Anforderung verknüpfen …</option>
              {free.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.key} · {r.title || "Ohne Titel"}
                </option>
              ))}
            </select>
          )}
        </div>
        <span class="tiny dim">Zuletzt geändert {fmtDateTime(n.u)}</span>
      </div>

      {n.pdf &&
        (ro ? (
          <div class="note-body" style="padding-top:0">
            {pdfUrl ? (
              <a class="btn primary" href={pdfUrl} target="_blank" rel="noopener">
                PDF öffnen
              </a>
            ) : (
              <span class="small dim">{pdfUrl === null ? "PDF lädt …" : "PDF liegt auf einem anderen Gerät"}</span>
            )}
          </div>
        ) : pdfUrl ? (
          <iframe class="note-pdf" src={pdfUrl} title={"PDF: " + (n.title || n.pdf.name)} />
        ) : (
          <div class="note-body dim small">{pdfUrl === null ? "PDF lädt …" : "PDF liegt auf einem anderen Gerät und ist dort noch nicht abgeglichen."}</div>
        ))}
    </section>
  );
}

export function NotesView({ s, p }: { s: Store; p: Project }) {
  const ro = s.ui.mobile;
  const notes = sortNotes(p.notes);
  const sel = p.notes.find((n) => n.id === s.ui.selNote) ?? null;
  const keyOf = (id: string) => p.reqs.find((r) => r.id === id)?.key ?? "";

  // Am Handy: entweder Liste oder Notiz.
  if (ro && sel)
    return (
      <div class="notes">
        <button type="button" class="btn sm" onClick={() => s.set({ selNote: null })}>
          ← Alle Notizen
        </button>
        <NoteEditor s={s} p={p} n={sel} />
      </div>
    );

  return (
    <div class="notes">
      <div class="notes-grid">
        <section class="box notes-list">
          <div class="box-head">
            <b>Notizen</b>
            <span class="mono dim">{notes.length}</span>
            {!ro && (
              <button type="button" class="btn sm primary" style="margin-left:auto" onClick={() => s.addNote()}>
                + Notiz
              </button>
            )}
          </div>
          {notes.map((n) => (
            <button key={n.id} type="button" class={"note-row" + (sel?.id === n.id ? " on" : "")} onClick={() => s.set({ selNote: n.id })}>
              <span class="grow" style="min-width:0;display:flex;flex-direction:column;gap:2px">
                <span class={"cut" + (n.title ? "" : " untitled")} style="font-weight:600">
                  {n.title || "Ohne Titel"}
                </span>
                <span class="tiny dim cut">
                  {fmtDate(n.date)}
                  {n.pdf ? " · PDF" : ""}
                  {n.src ? " · Arbeitsdatei" : ""}
                  {n.reqIds.length ? " · " + n.reqIds.map(keyOf).filter(Boolean).join(", ") : ""}
                </span>
              </span>
            </button>
          ))}
          {notes.length === 0 && (
            <div class="vbox" style="border:none">
              <span>Hier liegen deine handschriftlichen Notizen zum Projekt.</span>
              <span class="small muted">
                Schreibe in Xournal++ (kostenlos, A4 hoch und quer, Stift, Formen) und lade das exportierte PDF und die .xopp-Datei hoch. Verknüpfe die Notiz bei Bedarf mit Anforderungen.
              </span>
            </div>
          )}
        </section>
        {!ro && (sel ? <NoteEditor s={s} p={p} n={sel} /> : notes.length > 0 && <div class="dim" style="padding:24px">Wähle links eine Notiz.</div>)}
      </div>
    </div>
  );
}
