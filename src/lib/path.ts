// ponytail: fixed dotted-path resolver. No JSONPath lib needed: one level of
// nesting covers all kenari response shapes. Add a real lib if that changes.
const SEGMENT = /([^.[\]]+)(?:\[(\d+)\])?/g;

export function getPath(root: unknown, path: string): unknown {
  let current: unknown = root;
  SEGMENT.lastIndex = 0;
  let match = SEGMENT.exec(path);
  while (match) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[match[1] ?? ""];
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

export function mapEntries(root: unknown, path: string | undefined): Array<[string, unknown]> {
  const target = path === undefined || path === "" ? root : getPath(root, path);
  if (target === null || typeof target !== "object" || Array.isArray(target)) return [];
  return Object.entries(target as Record<string, unknown>);
}

export function firstHit(
  body: unknown,
  paths: string | ReadonlyArray<string> | undefined,
): unknown {
  if (paths === undefined) return undefined;
  const list = Array.isArray(paths) ? paths : [paths];
  for (const p of list) {
    const v = getPath(body, p);
    if (v !== undefined && v !== null) return v;
  }
  return undefined;
}
