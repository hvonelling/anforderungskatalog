// Gerüst der Seite. jsdom kennt kein Layout; geprüft wird die Regel, die das Überragen verhindert.
// Nachgemessen in Edge bei 390 px (iPhone) und 1400 px: kein seitlicher Überlauf.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/styles.css", "utf8").replace(/\r\n/g, "\n");

describe("Gerüst", () => {
  it("die Spalte der Seite ist so breit wie das Fenster, nicht wie der breiteste Inhalt", () => {
    // Ohne diese Angabe wächst die Grid-Spalte auf die Breite nicht umbrechender Inhalte
    // (Reiterzeile, Kopf), und am iPhone ragen Kopf, Filter, Listenzeilen und „+ Anforderung“ rechts hinaus.
    const shell = css.slice(css.indexOf(".shell {"), css.indexOf("}", css.indexOf(".shell {")));
    expect(shell).toMatch(/display: grid;/);
    expect(shell).toMatch(/grid-template-columns: minmax\(0, 1fr\);/);
  });
});
