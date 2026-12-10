// Prozesse: links die Schrittliste (Reihenfolge, Übergaben), rechts der Ablauf als Schwimmbahnen je Frontend.
// Am Handy nur ansehen.

import type { Store } from "../app/store";
import { processInfo, type StepInfo } from "../domain/process";
import { STATUS, type Project, type Req } from "../domain/types";
import { cmpKey } from "../domain/model";
import { liveReqs, type MenuIndex } from "../domain/view";
import { PrioBadge, StatusDot, val } from "./parts";

// Maße des Ablaufbilds
const LANE = 130;
const COL = 192;
const X0 = 150;
const BW = 152;
const BH = 92;

const label = (r: Req) => r.key + " · " + (r.title || "Ohne Titel");

function Diagram({ s, info, sel }: { s: Store; info: ReturnType<typeof processInfo>; sel: string | null }) {
  const pos = (st: StepInfo) => ({ x: X0 + st.i * COL + 12, y: st.lane * LANE + 20 });
  const w = Math.max(560, X0 + info.steps.length * COL + 20);
  const h = Math.max(1, info.lanes.length) * LANE;
  return (
    <div class="proc-canvas" style={{ width: w + "px", height: h + "px" }}>
      {info.lanes.map((f, i) => (
        <div key={f.id} class={"lane" + (i % 2 ? " alt" : "")} style={{ top: i * LANE + "px", height: LANE + "px" }}>
          <span class="lane-name">{f.name}</span>
        </div>
      ))}
      <svg class="proc-lines" width={w} height={h} aria-hidden="true">
        {info.links.map((l) => {
          const a = pos(l.from);
          const b = pos(l.to);
          const x1 = a.x + BW;
          const x2 = b.x - 7;
          const y1 = a.y + BH / 2;
          const y2 = b.y + BH / 2;
          const mx = Math.round((x1 + b.x) / 2);
          const d = l.change ? `M${x1} ${y1} H${mx} V${y2} H${x2}` : `M${x1} ${y1} H${x2}`;
          const cls = l.missing ? "miss" : "";
          return (
            <g key={l.from.r.id + ">" + l.to.r.id} class={cls}>
              <path d={d} />
              <path class="tip" d={`M${x2} ${y2 - 5} L${x2 + 7} ${y2} L${x2} ${y2 + 5} Z`} />
            </g>
          );
        })}
      </svg>
      {info.links
        .filter((l) => l.change)
        .map((l) => {
          const a = pos(l.from);
          const b = pos(l.to);
          const mx = Math.round((a.x + BW + b.x) / 2);
          const my = Math.round((a.y + b.y + BH) / 2);
          return (
            <span
              key={"c" + l.to.r.id}
              class={"ho-chip" + (l.missing ? " miss" : "")}
              style={{ left: mx + "px", top: my + "px" }}
              title={l.handover ? "Übergabe geregelt durch " + label(l.handover) : "Keine Anforderung regelt diese Übergabe"}
            >
              {l.handover ? l.handover.key : "Übergabe fehlt"}
            </span>
          );
        })}
      {info.steps.map((st) => {
        const { x, y } = pos(st);
        return (
          <button
            key={st.r.id}
            type="button"
            class={"pbox" + (st.gaps.length ? " gap" : "") + (sel === st.r.id ? " on" : "")}
            style={{ left: x + "px", top: y + "px", width: BW + "px", height: BH + "px" }}
            title={st.gaps.length ? "Lücke: " + st.gaps.join(", ") : label(st.r)}
            onClick={() => s.set({ selStep: st.r.id })}
          >
            <span class="pbox-head">
              <span class="mono">{st.r.key}</span>
              <PrioBadge prio={st.r.prio} />
              <StatusDot status={st.r.status} />
            </span>
            <span class={"pbox-title" + (st.r.title ? "" : " untitled")}>{st.r.title || "Ohne Titel"}</span>
            <span class="tiny dim cut">{st.when}</span>
          </button>
        );
      })}
    </div>
  );
}

export function ProcessView({ s, p, ix }: { s: Store; p: Project; ix: MenuIndex }) {
  const ro = s.ui.mobile;
  const proc = s.proc;
  const live = liveReqs(p).sort((a, b) => cmpKey(a.key, b.key));

  if (!proc)
    return (
      <div class="overview">
        <section class="box">
          <div class="box-head">
            <b>Prozesse</b>
          </div>
          <div class="vbox" style="border:none">
            <span>Ein Prozess zeigt, wie Anforderungen über die Frontends hinweg zusammenhängen, etwa: Kunde meldet Zählerstand, Verwalter prüft, Kunde sieht den Verbrauch.</span>
            <span class="small muted">Jeder Schritt ist eine Anforderung. Die Ansicht zeigt Lücken: Schritte, die später eingeplant sind als ihre Vorgänger, Schritte mit Won’t und Wechsel des Frontends, für die keine Anforderung die Übergabe regelt.</span>
            {!ro && (
              <div class="hrow">
                <button type="button" class="btn primary" onClick={() => s.addProcess()}>
                  + Prozess anlegen
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    );

  const info = processInfo(p, proc);
  const sel = info.steps.find((x) => x.r.id === s.ui.selStep) ?? null;
  const free = live.filter((r) => !proc.steps.includes(r.id));
  const byFe = p.frontends.map((f) => ({ f, items: free.filter((r) => r.fe === f.id) })).filter((g) => g.items.length);

  return (
    <div class="proc">
      <div class="proc-bar">
        <span class="label">Prozess</span>
        {p.processes.map((x) => (
          <button key={x.id} type="button" class={"chip" + (x.id === proc.id ? " on" : "")} onClick={() => s.set({ selProc: x.id, selStep: null })}>
            {x.name || "Ohne Namen"}
          </button>
        ))}
        {!ro && (
          <button type="button" class="chip" title="Prozess anlegen" onClick={() => s.addProcess()}>
            + Prozess
          </button>
        )}
      </div>

      <div class="proc-grid">
        <section class="box proc-steps">
          <div class="box-head">
            {ro ? (
              <b>{proc.name}</b>
            ) : (
              <input class="ghost proc-name" value={proc.name} aria-label="Name des Prozesses" onInput={(e) => s.editProcess(proc.id, (x) => (x.name = val(e)))} />
            )}
            {!ro && (
              <button
                type="button"
                class="btn sm quiet danger-hover"
                onClick={() => {
                  if (confirm("Prozess „" + proc.name + "“ löschen? Die Anforderungen bleiben erhalten.")) s.removeProcess(proc.id);
                }}
              >
                Löschen
              </button>
            )}
          </div>
          {info.steps.map((st) => {
            const link = st.i > 0 ? info.links[st.i - 1] : null;
            return (
              <div key={st.r.id}>
                {link?.change && (
                  <div class={"ho-row" + (link.missing ? " miss" : "")}>
                    <span class="small">
                      Übergabe {ix.feName(link.from.r.fe)} → {ix.feName(st.r.fe)}
                    </span>
                    {ro ? (
                      <span class="small">{link.handover ? label(link.handover) : "fehlt"}</span>
                    ) : (
                      <select
                        class="field"
                        value={link.handover?.id ?? ""}
                        aria-label="Anforderung, die die Übergabe regelt"
                        onChange={(e) => s.setHandover(proc.id, link.from.r.id, st.r.id, val(e) || null)}
                      >
                        <option value="">Keine Anforderung – Übergabe fehlt</option>
                        {live.map((r) => (
                          <option key={r.id} value={r.id}>
                            {label(r)}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
                <div class={"step-row" + (sel?.r.id === st.r.id ? " on" : "")}>
                  <button type="button" class="step-main" onClick={() => s.set({ selStep: st.r.id })}>
                    <span class="step-nr">{st.i + 1}</span>
                    <span class="grow" style="min-width:0;display:flex;flex-direction:column">
                      <span class={"cut" + (st.r.title ? "" : " untitled")} style="font-weight:600">
                        {st.r.title || "Ohne Titel"}
                      </span>
                      <span class="tiny dim cut">
                        <span class="mono">{st.r.key}</span> · {ix.feName(st.r.fe)} · {st.when}
                      </span>
                      {st.gaps.length > 0 && <span class="tiny warn">Lücke: {st.gaps.join(", ")}</span>}
                    </span>
                  </button>
                  {!ro && (
                    <span class="step-acts">
                      <button type="button" class="icon-btn plain" aria-label="Nach oben" title="Nach oben" disabled={st.i === 0} onClick={() => s.moveStep(proc.id, st.i, -1)}>
                        ▲
                      </button>
                      <button type="button" class="icon-btn plain" aria-label="Nach unten" title="Nach unten" disabled={st.i === info.steps.length - 1} onClick={() => s.moveStep(proc.id, st.i, 1)}>
                        ▼
                      </button>
                      <button type="button" class="icon-btn" aria-label="Schritt entfernen" title="Schritt entfernen" onClick={() => s.removeStep(proc.id, st.i)}>
                        ×
                      </button>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          {!ro && (
            <div style="padding:12px 16px">
              <select
                class="field"
                style="width:100%"
                value=""
                aria-label="Anforderung als Schritt hinzufügen"
                onChange={(e) => {
                  const v = val(e);
                  (e.target as HTMLSelectElement).value = "";
                  if (v) s.addStep(proc.id, v);
                }}
              >
                <option value="">+ Anforderung als Schritt hinzufügen …</option>
                {byFe.map((g) => (
                  <optgroup key={g.f.id} label={g.f.name}>
                    {g.items.map((r) => (
                      <option key={r.id} value={r.id}>
                        {label(r)}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          )}
          {info.steps.length === 0 && <div class="dim small" style="padding:0 16px 14px">Noch keine Schritte. Wähle oben die erste Anforderung des Ablaufs.</div>}
        </section>

        <section class="box proc-pic">
          <div class="box-head">
            <span class="label">Ablauf · Schwimmbahnen je Frontend</span>
            <span style="margin-left:auto">
              {info.steps.length > 0 && (info.gapCount ? <span class="badge crit">{info.gapCount === 1 ? "1 Lücke" : info.gapCount + " Lücken"}</span> : <span class="badge ok">Durchgängig</span>)}
            </span>
          </div>
          <div class="proc-scroll">{info.steps.length ? <Diagram s={s} info={info} sel={sel?.r.id ?? null} /> : <div class="dim" style="padding:24px">Das Bild entsteht, sobald der Prozess Schritte hat.</div>}</div>
          {sel && (
            <div class="proc-sel">
              <span class="mono muted">{sel.r.key}</span>
              <PrioBadge prio={sel.r.prio} />
              <span class="grow cut" style="font-weight:600">
                {sel.r.title || "Ohne Titel"}
              </span>
              <span class="small muted" style="display:inline-flex;align-items:center;gap:6px">
                <StatusDot status={sel.r.status} /> {STATUS[sel.r.status].label} · {ix.feName(sel.r.fe)} · {sel.when}
              </span>
              <button type="button" class="btn sm" onClick={() => s.set({ selReq: sel.r.id })}>
                Anforderung öffnen →
              </button>
            </div>
          )}
          <div class="note" style="padding:10px 16px">
            Lücken: Schritt später eingeplant als ein Vorgänger · Priorität Won’t · Wechsel des Frontends ohne Anforderung, die die Übergabe regelt.
          </div>
        </section>
      </div>
    </div>
  );
}
