import { describe, expect, it } from "vitest";
import { chatSettings, dataOf, DEFAULT_PARTS, isPart, mergePart, runsOn } from "../parts";

describe("the rack's parts", () => {
  it("takes what fits from saved settings and ignores the rest", () => {
    const merged = mergePart(DEFAULT_PARTS.model, { model: "claude-opus-5-5", effort: "loud", maxIterations: "9", junk: 1, maxTokens: 8000 });
    expect(merged).toEqual({ ...DEFAULT_PARTS.model, model: "claude-opus-5-5", maxTokens: 8000 });
    expect(mergePart(DEFAULT_PARTS.data, { sourceKind: "db", dbPath: "/x.duckdb", files: ["a.csv", 3] })).toEqual({ ...DEFAULT_PARTS.data, sourceKind: "db", dbPath: "/x.duckdb" });
    expect(mergePart(DEFAULT_PARTS.data, { sourceKind: "s3" }).sourceKind).toBe("tpch");
    expect(mergePart(DEFAULT_PARTS.compressor, null)).toBe(DEFAULT_PARTS.compressor);
  });

  it("runs CHAT with context editing only when a COMPRESSOR is in front of it", () => {
    expect(chatSettings(DEFAULT_PARTS, true).contextEditing).toBe(true);
    expect(chatSettings(DEFAULT_PARTS, false).contextEditing).toBe(false);
    const off = { ...DEFAULT_PARTS, compressor: { ...DEFAULT_PARTS.compressor, contextEditing: false } };
    expect(chatSettings(off, true).contextEditing).toBe(false); // its own ON button, as in DH-1
    expect(chatSettings(DEFAULT_PARTS, true)).toMatchObject({ model: "claude-haiku-5-5", contextTriggerTokens: 80_000 });
  });

  it("says what CHAT runs on", () => {
    expect(runsOn(DEFAULT_PARTS, true)).toEqual({ model: "HAIKU · MEDIUM", compressor: "on · 80K" });
    expect(runsOn(DEFAULT_PARTS, false).compressor).toBe("off · none in chain");
    expect(runsOn({ ...DEFAULT_PARTS, compressor: { ...DEFAULT_PARTS.compressor, contextEditing: false } }, true).compressor).toBe("off");
  });

  it("knows its parts", () => {
    expect(["data", "model", "compressor", "chat", "dh1"].filter(isPart)).toEqual(["data", "model", "compressor"]);
  });

  it("sets DATA from a source picked in CHAT's menu", () => {
    expect(dataOf({ tpch: 1 })).toEqual({ sourceKind: "tpch", tpchScale: 1 });
    expect(dataOf({ db: "ducklake:ducklake_prod" })).toEqual({ sourceKind: "db", dbPath: "ducklake:ducklake_prod" });
    expect(dataOf({ db: "agent:traces", schema: null })).toEqual({ sourceKind: "db", dbPath: "agent:traces" });
    expect(dataOf({ load: ["/d/a.csv"] })).toEqual({ sourceKind: "files", files: ["/d/a.csv"] });
    expect(dataOf({})).toEqual({});
  });
});
