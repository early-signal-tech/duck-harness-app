// The system utilities' settings in the rack: DATA, MODEL and COMPRESSOR, each the
// settings of its @dh/parts panel. The rack owns them (they're nobody else's), keeps them
// between launches, and a rack preset can store them. CHAT runs on the ones in front of it.

import type { Source } from "@dh/dh1";
import {
  DEFAULT_COMPRESSOR, DEFAULT_DATA, DEFAULT_MODEL, MODELS,
  type CompressorSettings, type DataSettings, type ModelSettings,
} from "@dh/parts";

export type PartType = "data" | "model" | "compressor";
export const PART_TYPES: PartType[] = ["data", "model", "compressor"];

export interface Parts {
  data: DataSettings;
  model: ModelSettings;
  compressor: CompressorSettings;
}

export const DEFAULT_PARTS: Parts = { data: DEFAULT_DATA, model: DEFAULT_MODEL, compressor: DEFAULT_COMPRESSOR };

export const isPart = (type: string): type is PartType => (PART_TYPES as string[]).includes(type);

const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
const SOURCE_KINDS = ["tpch", "db", "files"];

/** Whether `value` can stand for the setting whose default is `fallback`. */
function fits(key: string, fallback: unknown, value: unknown): boolean {
  if (Array.isArray(fallback)) return Array.isArray(value) && value.every((v) => typeof v === "string");
  if (typeof fallback === "number") return typeof value === "number" && Number.isFinite(value) && value >= 0;
  if (typeof value !== typeof fallback) return false;
  if (key === "effort") return EFFORTS.includes(value as string);
  if (key === "sourceKind") return SOURCE_KINDS.includes(value as string);
  return true;
}

/** `base` with whatever in `saved` fits it: unknown keys and wrong types are left out, so
 *  a preset or a save from another version can't break a part. */
export function mergePart<T extends object>(base: T, saved: unknown): T {
  if (!saved || typeof saved !== "object") return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, fallback] of Object.entries(base)) {
    const value = (saved as Record<string, unknown>)[key];
    if (value !== undefined && fits(key, fallback, value)) out[key] = Array.isArray(value) ? [...value] : value;
  }
  return out as T;
}

const STORAGE_KEY = "rack.parts";

export function loadParts(): Parts {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (saved && typeof saved === "object") {
      return { data: mergePart(DEFAULT_DATA, saved.data), model: mergePart(DEFAULT_MODEL, saved.model), compressor: mergePart(DEFAULT_COMPRESSOR, saved.compressor) };
    }
  } catch {
    // Unreadable or blocked storage: start from defaults.
  }
  return DEFAULT_PARTS;
}

export function saveParts(parts: Parts): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(parts));
  } catch {
    // Not worth interrupting anyone over.
  }
}

/** What CHAT runs with: MODEL's settings, and COMPRESSOR's when one is in front of it
 *  (without one, context editing is off). */
export function chatSettings(parts: Parts, compressor: boolean): ModelSettings & CompressorSettings {
  return { ...parts.model, ...(compressor ? parts.compressor : { ...parts.compressor, contextEditing: false }) };
}

/** CHAT's card: what it runs on, in a few characters. */
export function runsOn(parts: Parts, compressor: boolean): { model: string; compressor: string } {
  const label = MODELS.find((m) => m.id === parts.model.model)?.label ?? parts.model.model;
  const on = compressor && parts.compressor.contextEditing;
  return {
    model: `${label} · ${parts.model.effort.toUpperCase()}`,
    compressor: !compressor ? "off · none in chain" : on ? `on · ${Math.round(parts.compressor.contextTriggerTokens / 1000)}K` : "off",
  };
}

/** DATA's settings for a source picked in CHAT's data menu (or a conversation's own):
 *  a database or catalog is LINE IN, files are SAMPLER, TPC-H is TEST TONE. What DATA
 *  doesn't show (another kind's path, files) is left as it was. */
export function dataOf(source: Source): Partial<DataSettings> {
  if ("db" in source && typeof source.db === "string") return { sourceKind: "db", dbPath: source.db };
  if ("load" in source && source.load?.length) return { sourceKind: "files", files: [...source.load] };
  if ("tpch" in source && source.tpch) return { sourceKind: "tpch", tpchScale: source.tpch };
  return {};
}
