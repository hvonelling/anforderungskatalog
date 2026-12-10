// Menüstruktur eines Frontends: Auswahl in der Unterleiste, Pflege im Dialog „Menüpunkte verwalten“
// (Anlegen, Umbenennen, Färben, Löschen). Dazu Umbenennen und Löschen des Frontends selbst.

import type { JSX } from "preact";
import { useEffect, useRef } from "preact/hooks";
import type { Store } from "../app/store";
import { COLOR_LABEL, COLORS, type MenuNode, type Project } from "../domain/types";
import { inFrontend, liveReqs, type MenuIndex } from "../domain/view";
import { Dialog, stop, val } from "./parts";

export function EditInput({ s, onCommit, onCancel }: { s: Store; onCommit: () => void; onCancel: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <input
      ref={ref}
      class="field grow"
      style="padding:2px 6px;border-color:var(--gold)"
      value={s.ui.editName}
      onInput={(e) => s.set({ editName: val(e) })}
      onKeyDown={(e) => {
        if (e.key === "Enter") onCommit();
        if (e.key === "Escape") {
          e.stopPropagation();
          onCancel();
        }
      }}
      onBlur={onCommit}
      onClick={stop}
    />
  );
}

/** Auswahlliste der Menüpunkte eines Frontends für die Unterleiste. */
export function MenuPick({ s, p, ix, fe }: { s: Store; p: Project; ix: MenuIndex; fe: string }) {
  const live = liveReqs(p);
  const name = ix.feName(fe);
  const opts: { id: string; label: string }[] = [];
  const walk = (list: MenuNode[], depth: number) =>
    list.forEach((m) => {
      if (depth > 50) return;
      opts.push({ id: m.id, label: " ".repeat(depth) + m.name });
      walk(ix.kids(m.id), depth + 1);
    });
  walk(ix.roots(fe), 0);
  const cur = s.ui.selMenu && ix.byId.get(s.ui.selMenu)?.fe === fe ? s.ui.selMenu : "";
  return (
    <div class="menu-pick">
      <span class="label">Menüpunkt</span>
      <select class="field" value={cur} aria-label="Menüpunkt wählen" onChange={(e) => s.set({ selMenu: val(e) || null })}>
        <option value="">Alles in {name} ({live.filter((r) => inFrontend(r, fe)).length})</option>
        {opts.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      <button type="button" class="btn sm quiet only-desk" onClick={() => s.set({ dialog: "menu" })}>
        Menüpunkte verwalten …
      </button>
    </div>
  );
}

export function MenuDialog({ s, p, ix }: { s: Store; p: Project; ix: MenuIndex }) {
  const ui = s.ui;
  const selFe = s.selFe;
  const fe = p.frontends.find((f) => f.id === selFe) ?? null;
  const live = liveReqs(p);
  const countIn = (id: string) => {
    const set = ix.subOf(id);
    return live.filter((r) => r.menuId && set.has(r.menuId)).length;
  };
  const pick = (id: string | null) => s.set({ selMenu: id, colorMenu: null });
  const act = (fn: () => void) => (e: Event) => {
    e.stopPropagation();
    fn();
  };

  const rows: JSX.Element[] = [];
  const walk = (list: MenuNode[], depth: number) =>
    list.forEach((m) => {
      const has = ix.kids(m.id).length > 0;
      const col = !!ui.collapsed[m.id];
      const on = ui.selMenu === m.id;
      const ed = ui.editMenu === m.id;
      rows.push(
        <div key={m.id} class={"node" + (on ? " on" : "")} style={{ paddingLeft: 6 + depth * 16 + "px" }} onClick={() => pick(m.id)}>
          <span class="chev" onClick={has ? act(() => s.toggleCollapsed(m.id)) : undefined}>
            {has ? (col ? "▸" : "▾") : ""}
          </span>
          {m.color && <i class={"cdot c-" + m.color} title={COLOR_LABEL[m.color]} />}
          {ed ? (
            <EditInput s={s} onCommit={s.commitMenu} onCancel={() => s.set({ editMenu: null })} />
          ) : (
            <span class="grow cut" onDblClick={act(() => s.set({ editMenu: m.id, editName: m.name }))}>
              {m.name}
            </span>
          )}
          {on && !ed && (
            <span style="display:flex;gap:2px">
              <button type="button" class="act" title="Untermenü hinzufügen" onClick={act(() => s.addMenu(m.id))}>
                +
              </button>
              <button type="button" class="act tiny" title="Farbe wählen" onClick={act(() => s.set({ colorMenu: ui.colorMenu === m.id ? null : m.id }))}>
                ●
              </button>
              <button type="button" class="act tiny" title="Umbenennen" onClick={act(() => s.set({ editMenu: m.id, editName: m.name }))}>
                ✎
              </button>
              <button type="button" class="act" title="Löschen" onClick={act(() => s.removeMenu(m.id))}>
                ×
              </button>
            </span>
          )}
          <span class="mono count">{countIn(m.id)}</span>
        </div>,
      );
      if (ui.colorMenu === m.id)
        rows.push(
          <div key={m.id + ":farbe"} class="palette" style={{ paddingLeft: 28 + depth * 16 + "px" }} role="group" aria-label={"Farbe für " + m.name}>
            {COLORS.map((c) => (
              <button key={c} type="button" class={"swatch c-" + c + (m.color === c ? " on" : "")} title={COLOR_LABEL[c]} aria-label={COLOR_LABEL[c]} onClick={() => s.setMenuColor(m.id, c)} />
            ))}
            <button type="button" class="swatch none" title="Keine Farbe" aria-label="Keine Farbe" onClick={() => s.setMenuColor(m.id, null)}>
              ×
            </button>
          </div>,
        );
      if (has && !col) walk(ix.kids(m.id), depth + 1);
    });

  if (fe) walk(ix.roots(fe.id), 0);
  else
    for (const f of p.frontends) {
      if (ix.multi)
        rows.push(
          <div key={"fe:" + f.id} class="fe-head" onClick={() => s.selectFe(f.id)} title={"Nur " + f.name + " zeigen"}>
            <span class="grow cut">{f.name}</span>
            <span class="mono count">{live.filter((r) => r.fe === f.id).length}</span>
          </div>,
        );
      walk(ix.roots(f.id), 0);
    }
  const total = fe ? live.filter((r) => inFrontend(r, fe.id)).length : live.length;

  return (
    <Dialog title={fe ? "Menüpunkte: " + fe.name : "Menüpunkte"} onClose={() => s.set({ dialog: null, editMenu: null, colorMenu: null })}>
      {fe && (
        <div class="fe-actions">
          <span class="label grow">Frontend „{fe.name}“</span>
          <button type="button" class="btn sm quiet" onClick={() => s.set({ dialog: null, editFe: fe.id, editName: fe.name })}>
            Umbenennen
          </button>
          {ix.multi && (
            <button
              type="button"
              class="btn sm quiet"
              onClick={() => {
                if (confirm("Frontend „" + fe.name + "“ löschen? Menüpunkte und Anforderungen bleiben erhalten und wandern in ein anderes Frontend.")) {
                  s.deleteFrontend(fe.id);
                  s.set({ dialog: null });
                }
              }}
            >
              Löschen
            </button>
          )}
        </div>
      )}
      <div class="side-head">
        <span class="label">Menüstruktur</span>
        <button type="button" class="btn sm" title="Hauptmenüpunkt hinzufügen" onClick={() => s.addMenu(null)}>
          + Menü
        </button>
      </div>
      <div class="tree">
        <div class={"node all" + (ui.selMenu ? "" : " on")} onClick={() => pick(null)}>
          <span class="grow cut">{fe ? "Alles in " + fe.name : "Alle Anforderungen"}</span>
          <span class="mono count">{total}</span>
        </div>
        {rows}
      </div>
      <span class="note">Antippen wählt den Menüpunkt für Liste, Board und Tabelle. Doppelklick benennt um, ● wählt eine Farbe.</span>
    </Dialog>
  );
}
