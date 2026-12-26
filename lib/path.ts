// ponytail: fixed dotted-path resolver. No JSONPath lib needed: one level of
// nesting covers all kenari response shapes. Add a real lib if that changes.
const SEGMENT = /([^.[\]]+)(?:\[(\d+)\])?/g;

export function getPath(root: unknown, path: string): unknown {
  let current: unknown = root;
  SEGMENT.lastIndex = 0;
  let match = SEGMENT.exec(path);
  while (match) {
    if (current === null || typeof current !== "object") return undefined;
    const key = match[1] ?? "";
    let found = false;
    let next: unknown;
    for (const [entryKey, entryValue] of Object.entries(current)) {
      if (entryKey === key) {
        next = entryValue;
        found = true;
        break;
      }
    }
    if (!found) return undefined;
    current = next;
    if (match[2] !== undefined) {
      if (!Array.isArray(current)) return undefined;
      current = current[Number(match[2])];
    }
    match = SEGMENT.exec(path);
  }
  return current;
}

export function toNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

export function toStringValue(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
