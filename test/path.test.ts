import { describe, expect, test } from "bun:test";
import { firstHit, getPath, mapEntries, toNumber } from "../lib/path.js";

describe("getPath", () => {
  test("dotted walk", () => {
    expect(getPath({ a: { b: 1 } }, "a.b")).toBe(1);
  });
  test("array index", () => {
    expect(getPath({ connections: [{ id: "x" }] }, "connections[0].id")).toBe("x");
  });
  test("missing returns undefined", () => {
    expect(getPath({ a: 1 }, "a.b.c")).toBeUndefined();
    expect(getPath(null, "a")).toBeUndefined();
  });
});

describe("mapEntries", () => {
  test("object map at path", () => {
    expect(mapEntries({ plan: { windows: { week: { used_rp: 1 } } } }, "plan.windows")).toEqual([
      ["week", { used_rp: 1 }],
    ]);
  });
  test("non-object returns empty", () => {
    expect(mapEntries({ a: 1 }, "a")).toEqual([]);
    expect(mapEntries({}, "missing")).toEqual([]);
  });
});

describe("toNumber", () => {
  test("numbers and numeric strings", () => {
    expect(toNumber(5)).toBe(5);
    expect(toNumber("12")).toBe(12);
    expect(toNumber("abc")).toBeUndefined();
  });
});

describe("firstHit", () => {
  test("first non-null wins", () => {
    expect(firstHit({ a: null, b: 2 }, ["a", "b"])).toBe(2);
    expect(firstHit({ a: 1 }, "a")).toBe(1);
    expect(firstHit({}, "missing")).toBeUndefined();
  });
});
