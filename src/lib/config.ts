import { homedir } from "node:os";
import { join } from "node:path";
import { Schema } from "effect";
import { KenariConfig } from "../types/config.js";

const ENV_VAR = /\$\{env:([A-Za-z_][A-Za-z0-9_]*)\}/g;

function substituteEnv(raw: unknown): unknown {
  if (typeof raw === "string")
    return raw.replace(ENV_VAR, (_, name: string) => process.env[name] ?? "");
  if (Array.isArray(raw)) return raw.map(substituteEnv);
  if (raw !== null && typeof raw === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) out[k] = substituteEnv(v);
    return out;
  }
  return raw;
}

export function configPath(override?: string): string {
  return override ?? join(homedir(), ".config", "opencode", "oc-kenari-quota.json");
}

export async function loadConfig(path: string): Promise<KenariConfig> {
  const raw = await Bun.file(path).json();
  return Schema.decodeUnknownSync(KenariConfig)(substituteEnv(raw));
}
