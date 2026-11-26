# Project Instructions & Agent Steering

ockq — Kenari quota tracker for OpenCode Desktop. Server part (`src/index.ts`) runs inside the OpenCode server (Bun runtime, so `Bun.*` APIs are safe there). GUI part (`src/ui/`, bundled by the `gui()` Vite preset) runs in the Electron window: it must never import `bun:*` or `node:*` modules. `src/lib/view.ts` is shared with the GUI and must stay dependency-free (no `Bun`, no `node:`, no `effect`).

## Agent Steering Directives

- **Strict adherence to the TypeScript ruleset below is mandatory.**
- Before finishing any TypeScript editing, inspect diffs against these rules.
- If any rule is violated (e.g., inline cast property access, unnecessary timer clear guard, tiny one-line function wrapper, missing `import type`), refactor immediately before responding.
- Verify types and linting using `bun run typecheck` and `bun run check`.

## Strict TypeScript Rules

- **No `any`:** Never use `: any` or `as any`. Use `unknown` + schema parse at system boundaries, generics `<T>` when caller dictates shape, or `satisfies` for contracts.
- **Top-level `import type`:** Always use `import type` for types. Never write inline `import("pkg").Type` in annotations or signatures. (Exception: ambient `.d.ts` without exports).
- **No inline cast property access:** Never write `(x as { y: T }).y` or `(opts as { enabled: boolean })["enabled"]`. Fabricates unchecked shapes. Parse schema at boundaries, use `"prop" in x` guards, or assert a known named type (`x as User`).
- **No local `isRecord` helpers:** Never write `isRecord` / predicate wrappers narrowing to `Record<string, unknown>`. Leaves properties `unknown` and duplicates checks. Parse with schema validator at boundaries or check used properties directly.
- **No 1–2 line wrapper functions:** Inline trivial single-use functions (`isEmpty(s)`, `double(n)`, `getDisplayName(u)`). Do not wrap native property reads or binary expressions. Allow only if 3+ call sites, exported contracts, non-trivial formulas, preserving complex type guards, or `useCallback` for referential stability on memoized child props.
- **No timer clear guards:** Never write `if (timer) clearTimeout(timer)` or `if (id !== null) clearInterval(id)`. Timers spec guarantees no-op on `null`/`undefined`. Call `clearTimeout(timer)` directly. (Exception: branch also resets variable like `clearTimeout(t); t = null;`, or when Node `Timeout | null` typing forces check).
- **Static tables `Record<K, V> as const`, dynamic `Set`/`Map`:** Small static string-keyed tables use object literal `const TABLE: Record<K, V> = { ... } as const` to preserve literal types and avoid runtime allocation. Reserve `Set`/`Map` for dynamic keys, mutations, `.size`, or iteration order.
- **No wall-clock timers in tests:** Ban `setTimeout`, `sleep()`, `delay()` in tests. Advance fake timers deterministically or await real signals (direct promise).
- **No `@deprecated` leftovers on owned code:** Never leave `@deprecated` shims during internal refactors. Update all call sites and delete the obsolete symbol in the same change. (Exception: published packages with documented deprecation windows).
- **No static `await import()`:** Never write `await import("./static-path")` for known modules. Use top-level static `import` for tree-shaking and build-time analysis. Dynamic `import()` is strictly for runtime-selected plugins, conditional platform modules, or route/component code-splitting.
- **Bare `catch {}` when error unused:** Write `catch {}` instead of `catch (_err)`. Name the caught error only when it is logged, inspected, or rethrown.
