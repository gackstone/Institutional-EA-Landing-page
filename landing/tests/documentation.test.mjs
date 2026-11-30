import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const landingDir = path.resolve(__dirname, "..");

test("documentation navigation links to the landing page section", () => {
  const html = fs.readFileSync(path.join(landingDir, "index.html"), "utf8");
  assert.match(html, /<a href="#documentation" class="nav-link">Docs<\/a>/);
  assert.match(html, /<section class="section docs-section" id="documentation"/);
});

test("documentation accordion has six linked, accessible panels and a risk disclosure", () => {
  const html = fs.readFileSync(path.join(landingDir, "index.html"), "utf8");
  const triggers = [...html.matchAll(/<button class="docs-trigger"[^>]*id="([^"]+)"[^>]*aria-expanded="(true|false)"[^>]*aria-controls="([^"]+)"/g)];
  const panelIds = [...html.matchAll(/<div class="docs-panel" id="([^"]+)" role="region" aria-labelledby="([^"]+)"/g)];

  assert.equal(triggers.length, 6);
  assert.equal(panelIds.length, 6);
  assert.equal(triggers.filter(([, , expanded]) => expanded === "true").length, 1);
  for (const [, triggerId, , panelId] of triggers) {
    assert.ok(panelIds.some(([, id, labelledBy]) => id === panelId && labelledBy === triggerId));
  }
  for (const label of ["Overview", "How it works", "Engine &amp; risk", "Features", "Performance", "Quick setup"]) {
    assert.ok(html.includes(label), `Missing documentation panel: ${label}`);
  }
  assert.match(html, /Trading involves risk of loss\. Past performance does not guarantee future results\./);
});

test("documentation toggles are initialized without changing release wiring", () => {
  const mainJs = fs.readFileSync(path.join(landingDir, "js", "main.js"), "utf8");
  assert.match(mainJs, /function initDocsAccordion\(\)/);
  assert.match(mainJs, /initDocsAccordion\(\);/);
  assert.match(mainJs, /loadLatestRelease\(\);/);
  assert.match(mainJs, /initSmartScreenHelp\(\);/);
});
