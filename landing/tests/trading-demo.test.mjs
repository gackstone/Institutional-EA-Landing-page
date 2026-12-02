import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const landingDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = fs.readFileSync(path.join(landingDir, "index.html"), "utf8");
const css = fs.readFileSync(path.join(landingDir, "css", "style.css"), "utf8");
const script = fs.readFileSync(path.join(landingDir, "js", "trading-demo.js"), "utf8");

test("live demo screens preserve the laptop and phone frame artwork", () => {
  assert.match(html, /src="assets\/mockup-desktop\.svg"[\s\S]*?class="hero-mockup-img"/);
  assert.match(html, /src="assets\/mockup-phone-main\.svg"[\s\S]*?class="how-phone-img"/);
  assert.match(html, /data-demo-device="laptop"/);
  assert.match(html, /data-demo-device="phone"/);
  assert.match(html, /SIMULATED SESSION · NO TRADES/);
  assert.match(html, /MONITORING VIEW · NO TRADING COMMANDS/);
});

test("demo timeline coordinates the desktop and mobile read-only views", () => {
  for (const state of ["start", "bridge", "synced", "pause", "resume", "stop", "reset"]) {
    assert.match(script, new RegExp(`name: "${state}"`));
  }
  assert.match(script, /new IntersectionObserver/);
  assert.match(script, /visibleScreens\.size === 0/);
  assert.match(script, /prefers-reduced-motion: reduce/);
  assert.match(script, /observer\.disconnect\(\)/);
  assert.match(script, /window\.clearTimeout\(timer\)/);
  assert.doesNotMatch(script, /\bfetch\s*\(|XMLHttpRequest|WebSocket|supabase|mt5/i);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.demo-cursor\s*\{\s*display: none/);
});
