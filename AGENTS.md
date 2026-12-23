# Project Instructions & Agent Steering

ockq — Kenari quota tracker for OpenCode Desktop. Server part (`index.ts`, `lib/`, `types/`) runs inside the OpenCode server (Bun runtime, so `Bun.*` APIs are safe there). GUI part (`gui/`, loaded by OpenCode Desktop via `plugin.toml`) runs in the Psychoscript window: it must never import `bun:*` or `node:*` modules, and must avoid globals the host does not provide (e.g. `Intl`; use the `I18n` service instead). `lib/view.ts` is shared logic and must stay dependency-free (no `Bun`, no `node:`, no `effect`).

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

## Engineering Judgment & Placement Rules

- **Never overengineer:** solve the problem in front of you, not the imagined one. No speculative abstractions, shared modules, registries, or factories for a single use case. If a bigger design might be warranted, recommend it to the user first and only build it if they ask or accept.
- **Follow the codebase, then ask:** when unsure how to do something, check the docs first, then the codebase for an existing implementation or pattern. If still unsure, ask the user for confirmation instead of inventing a new convention.
- **Reuse existing implementations:** before writing anything new, search for and follow an existing pattern or helper. Reuse beats invention.
- **Duplication is acceptable when it aids clarity:** prefer small, repeated, locally-scoped code over indirection across module boundaries. Extract a shared module only when 3+ real call sites need it.
- **Place code where the next reader expects it:** feature code in its feature folder, repo/DAL plumbing in the server/data layer, UI in the view/component folder it belongs to. A new file or folder must earn its existence; default to colocating with its single consumer.
- **Keep docs in sync:** when implementing, updating, or fixing a feature, check the relevant docs for drift. Propose doc updates to the user and show what changed before writing them.
- **Correctness over convenience:** never ship dead exports, compile-breaking stubs, or placeholder types. WIP code must still compile; track it with an owner or issue reference.
- **Verify before declaring done:** `bun run typecheck` must pass, `bunx biome lint` must be clean on touched files, and no new or moved module may be left with zero consumers.
