import { describe, expect, test } from "bun:test";
import { getPath, toNumber } from "../lib/path.js";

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

describe("toNumber", () => {
  test("numbers and numeric strings", () => {
    expect(toNumber(5)).toBe(5);
    expect(toNumber("12")).toBe(12);
    expect(toNumber("abc")).toBeUndefined();
  });
});
