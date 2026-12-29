import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { MAX_PLAYERS } from "../src/types";
import { bodyFontSize } from "../src/utils/textSize";

// Google only trusts structured data that describes text a visitor can see, so the home
// page's JSON-LD description must appear word for word on both copies of the home screen.
const root = join(__dirname, "..");
const html = readFileSync(join(root, "public/index.html"), "utf8");
const app = readFileSync(join(root, "app/index.tsx"), "utf8");
const appJson = JSON.parse(readFileSync(join(root, "app.json"), "utf8"));

const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
assert.ok(ldMatch, "public/index.html has a JSON-LD script");
const ld = JSON.parse(ldMatch[1]);

const firstMatch = html.match(/<div id="first">([\s\S]*?)<\/div><\/div>/);
assert.ok(firstMatch, "public/index.html has the #first block");
const firstText = firstMatch[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("the JSON-LD description is shown in the plain HTML home screen", () => {
  assert.ok(ld.description.length > 0);
  assert.ok(firstText.includes(ld.description), `#first does not show: ${ld.description}`);
});

test("the JSON-LD description is shown on the app home screen", () => {
  assert.ok(app.includes(ld.description), `app/index.tsx does not show: ${ld.description}`);
});

test("the JSON-LD player count matches the game", () => {
  assert.equal(ld.numberOfPlayers.minValue, 2);
  assert.equal(ld.numberOfPlayers.maxValue, MAX_PLAYERS);
});

test("the meta description says what the game is and fits a search snippet", () => {
  const description: string = appJson.expo.web.description;
  assert.match(description, /^Smoke or Fire is a card drinking game for 2 to 10 players/);
  assert.ok(description.length <= 160, `meta description is ${description.length} characters`);
});

test("the definition line is smaller than the tagline on every screen size", () => {
  const def = app.match(/<Body size=\{(\d+)\}[^>]*>\s*\{DEFINITION\}/);
  assert.ok(def, "app/index.tsx shows DEFINITION in a Body with a size");
  const ui = readFileSync(join(root, "src/components/ui.tsx"), "utf8");
  const tagline = ui.match(/size = (\d+),/);
  assert.ok(tagline, "Body has a default size");
  // useScreen clamps its scale to 0.72..1.5.
  for (let scale = 0.72; scale <= 1.5; scale += 0.01) {
    const a = bodyFontSize(Number(def[1]), scale);
    const b = bodyFontSize(Number(tagline[1]), scale);
    assert.ok(a < b, `at scale ${scale.toFixed(2)} the definition is ${a}px and the tagline ${b}px`);
  }
});
