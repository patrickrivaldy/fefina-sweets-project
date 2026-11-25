import assert from "node:assert/strict";
import test from "node:test";
import { formatTanggal, formatKonversi } from "./format.js";

test("formatTanggal uses WIB regardless of the device time zone", () => {
  const previousZone = process.env.TZ;
  try {
    for (const zone of ["UTC", "Asia/Jakarta", "America/Los_Angeles"]) {
      process.env.TZ = zone;
      assert.equal(formatTanggal("2026-11-25T17:30:00Z", true), "26 Nov 2026, 00.30");
      assert.equal(formatTanggal("2026-11-25"), "25 Nov 2026");
    }
  } finally {
    if (previousZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousZone;
  }
});

test("formatTanggal returns a placeholder for missing or invalid dates", () => {
  for (const value of [null, undefined, "", "invalid", new Date(NaN)]) {
    assert.equal(formatTanggal(value), "-");
  }
});

test("formatKonversi hides rounded zero and preserves useful conversions", () => {
  for (const unit of ["gram", "g", "ml"]) {
    assert.equal(formatKonversi(0.1, unit), "");
  }
  for (const unit of ["kilogram", "kg", "liter", "l"]) {
    assert.equal(formatKonversi(0.0000001, unit), "");
  }
  assert.equal(formatKonversi(0.5, "gram"), "= 0,001 kg");
  assert.equal(formatKonversi(1000, "gram"), "= 1 kg");
  assert.equal(formatKonversi(0.5, "kg"), "= 500 gram");
  assert.equal(formatKonversi(500, "ml"), "= 0,5 liter");
  assert.equal(formatKonversi(1, "liter"), "= 1.000 ml");
  assert.equal(formatKonversi(0.0000005, "kg"), "= 0,001 gram");
  for (const value of [0, -1, NaN, Infinity, "invalid"]) {
    assert.equal(formatKonversi(value, "gram"), "");
  }
  assert.equal(formatKonversi(1, "pcs"), "");
});
