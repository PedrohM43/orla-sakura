import test from "node:test";
import assert from "node:assert/strict";
import { changesPolicy, defaults } from "../core/settings";

test("aparência, apps, medição e suspensão preservam política e alarme", () => {
  assert.equal(changesPolicy(undefined, defaults), false);
  assert.equal(
    changesPolicy(defaults, {
      ...defaults,
      scene: 4,
      dock: false,
      siteRailHidden: true,
      railSide: "right",
      openSide: "left",
      panelPinned: true,
      theme: "black",
      monitor: true,
      sleep: 45,
      trusted: [],
      blocked: [],
      ramLimit: 1250,
    }),
    false,
  );
  const saved = { trusted: ["site.test"], blocked: ["ad.test"] };
  assert.equal(changesPolicy(saved, structuredClone(saved)), false);
});

test("alterações reais reconfiguram a rede e os scripts", () => {
  for (const patch of [
    { mode: "aggressive" as const },
    { preload: true },
    { fingerprint: false },
    { gestures: true },
    { threatProtection: false },
    { trusted: ["site.test"] },
    { blocked: ["tracker.test"] },
  ]) {
    assert.equal(changesPolicy(defaults, { ...defaults, ...patch }), true);
    assert.equal(changesPolicy(patch, defaults), true);
  }
  assert.equal(
    changesPolicy({ blocked: ["a.test"] }, { blocked: ["b.test"] }),
    true,
  );
  assert.equal(changesPolicy(defaults, undefined), true);
});
