import { describe, expect, it } from "vitest";
import { cannotInsert, chainProblems, choicesAt, compressorBefore, DEFAULT_CHAIN, DEVICE_TYPES, parseChain, type Instance } from "../chainRules";

const dh1: Instance = { id: "a", type: "dh1" };
const ag: Instance = { id: "b", type: "autograder" };
const eh1: Instance = { id: "c", type: "eh1" };
const es1: Instance = { id: "d", type: "es1" };
const pb1: Instance = { id: "e", type: "pb1" };
const ch1: Instance = { id: "f", type: "ch1" };
const data: Instance = { id: "g", type: "data" };
const model: Instance = { id: "h", type: "model" };
const comp: Instance = { id: "i", type: "compressor" };
const chat: Instance = { id: "j", type: "chat" };

describe("chain rules", () => {
  it("offers an instrument, a part, or CHAT first in an empty chain, and nothing that needs runs", () => {
    const fits = choicesAt([], 0).filter((c) => !c.problem).map((c) => c.type);
    expect(fits).toEqual(["dh1", "eh1", "es1", "pb1", "ch1", "data", "model", "compressor", "chat"]);
    expect(cannotInsert([], 0, "autograder")).toContain("needs runs coming in");
  });

  it("puts AUTO GRADER after DH-1, once", () => {
    expect(cannotInsert([dh1], 1, "autograder")).toBeNull();
    expect(cannotInsert([dh1], 0, "autograder")).toContain("needs runs");
    expect(cannotInsert([dh1, ag], 2, "autograder")).toContain("already");
  });

  it("keeps one instrument per chain", () => {
    expect(cannotInsert([dh1], 1, "eh1")).toContain("One instrument per chain");
    expect(cannotInsert([eh1], 0, "dh1")).toContain("One instrument per chain");
  });

  it("doesn't grade EH-1's output: AUTO GRADER needs runs, EH-1 gives grades", () => {
    expect(cannotInsert([eh1], 1, "autograder")).toContain("needs runs");
  });

  it("keeps ES-1 an instrument on its own: nothing takes pipelines yet", () => {
    expect(cannotInsert([], 0, "es1")).toBeNull();
    expect(cannotInsert([dh1], 1, "es1")).toContain("One instrument per chain");
    expect(cannotInsert([es1], 1, "dh1")).toContain("One instrument per chain");
    expect(cannotInsert([es1], 1, "autograder")).toContain("needs runs");
    expect(parseChain([{ id: "d", type: "es1" }])).toEqual([es1]);
  });

  it("keeps PB-1 an instrument on its own: nothing takes events yet", () => {
    expect(cannotInsert([], 0, "pb1")).toBeNull();
    expect(cannotInsert([dh1], 1, "pb1")).toContain("One instrument per chain");
    expect(cannotInsert([pb1], 1, "es1")).toContain("One instrument per chain");
    expect(cannotInsert([pb1], 1, "autograder")).toContain("needs runs");
    expect(parseChain([{ id: "e", type: "pb1" }])).toEqual([pb1]);
  });

  it("keeps CH-1 an instrument on its own: AUTO GRADER after it is for later", () => {
    expect(cannotInsert([], 0, "ch1")).toBeNull();
    expect(cannotInsert([dh1], 1, "ch1")).toContain("One instrument per chain");
    expect(cannotInsert([ch1], 1, "dh1")).toContain("One instrument per chain");
    expect(cannotInsert([ch1], 1, "autograder")).toContain("needs runs");
    expect(parseChain([{ id: "f", type: "ch1" }])).toEqual([ch1]);
  });

  it("finds devices that no longer fit after a delete", () => {
    expect(chainProblems([dh1, ag]).size).toBe(0);
    const problems = chainProblems([ag]); // DH-1 was deleted
    expect(problems.get("b")).toContain("put DH-1 before it");
    expect(chainProblems([dh1, eh1]).get("c")).toContain("One instrument");
  });

  it("cleans a saved chain", () => {
    expect(parseChain([{ id: "x", type: "dh1" }, { id: "y", type: "synth" }, 7])).toEqual([{ id: "x", type: "dh1" }]);
    expect(parseChain(null)).toEqual(DEFAULT_CHAIN);
    expect(parseChain([])).toEqual([]); // you emptied it: it stays empty
  });
});

describe("the system utilities and CHAT", () => {
  it("are in the rack: the + menu offers them and a saved chain keeps them", () => {
    expect(DEVICE_TYPES).toEqual(expect.arrayContaining(["data", "model", "compressor", "chat"]));
    expect(choicesAt([data, model], 2).filter((c) => !c.problem).map((c) => c.type)).toEqual(["compressor", "chat"]);
    expect(parseChain([{ id: "g", type: "data" }, { id: "j", type: "chat" }])).toEqual([data, chat]);
  });

  it("builds a chat chain: the parts in any order, then CHAT", () => {
    expect(cannotInsert([], 0, "data")).toBeNull();
    expect(cannotInsert([data], 1, "model")).toBeNull();
    expect(cannotInsert([model], 0, "data")).toBeNull(); // any order
    expect(cannotInsert([data, model], 2, "compressor")).toBeNull();
    expect(cannotInsert([data, model, comp], 3, "chat")).toBeNull();
    expect(chainProblems([data, model, comp, chat]).size).toBe(0);
    expect(chainProblems([comp, model, data, chat]).size).toBe(0);
  });

  it("takes each part once", () => {
    expect(cannotInsert([data, model, chat], 2, "data")).toBe("There's already a DATA in this chain.");
    expect(cannotInsert([data, model, chat], 3, "chat")).toBe("There's already a CHAT in this chain.");
  });

  it("needs a DATA and a MODEL in front of CHAT, and says which is missing", () => {
    expect(chainProblems([chat]).get("j")).toBe("CHAT needs a DATA and a MODEL in front of it.");
    expect(chainProblems([model, chat]).get("j")).toBe("CHAT needs a DATA in front of it.");
    expect(chainProblems([data, chat]).get("j")).toBe("CHAT needs a MODEL in front of it.");
    expect(chainProblems([chat, data, model]).get("j")).toBe("CHAT needs a DATA and a MODEL in front of it."); // behind it doesn't count
  });

  it("lets CHAT go in first, so the + before it can offer the parts", () => {
    expect(cannotInsert([], 0, "chat")).toBeNull();
    expect(cannotInsert([chat], 0, "data")).toBeNull();
    expect(cannotInsert([data, chat], 1, "model")).toBeNull();
  });

  it("runs context editing only with a COMPRESSOR in front of CHAT", () => {
    expect(compressorBefore([data, model, comp, chat], "j")).toBe(true);
    expect(compressorBefore([comp, data, model, chat], "j")).toBe(true);
    expect(compressorBefore([data, model, chat], "j")).toBe(false);
    expect(compressorBefore([data, model, chat], "nope")).toBe(false);
  });

  it("keeps parts in front of CHAT", () => {
    expect(cannotInsert([data, model, chat], 3, "compressor")).toBe("COMPRESSOR goes in front of CHAT.");
    expect(chainProblems([data, model, chat, comp]).get("i")).toBe("COMPRESSOR goes in front of CHAT.");
  });

  it("keeps instruments and parts in separate chains", () => {
    expect(cannotInsert([data, model, chat], 0, "dh1")).toBe("Instruments go first, in a chain of their own.");
    expect(cannotInsert([dh1, ag], 2, "data")).toBe("DATA goes in a chain of its own, without an instrument.");
    expect(cannotInsert([dh1], 0, "model")).toBe("MODEL goes in a chain of its own, without an instrument.");
    expect(cannotInsert([dh1], 1, "chat")).toBe("CHAT goes in a chain of its own, without an instrument.");
    expect(chainProblems([dh1, data]).get("g")).toBe("DATA goes in a chain of its own, without an instrument.");
    expect(chainProblems([data, dh1]).get("a")).toBe("DH-1 goes first in the chain.");
  });

  it("points CH-1 users to CHAT: CH-1 plays a DH-1 preset, not parts", () => {
    for (const type of ["data", "model", "compressor", "chat"] as const) {
      expect(cannotInsert([ch1], 0, type)).toBe("CH-1 plays a DH-1 preset. To build a chat from parts, use CHAT.");
    }
  });

  it("keeps CHAT's conversations to itself: AUTO GRADER needs runs", () => {
    expect(cannotInsert([data, model, chat], 3, "autograder")).toBe("AUTO GRADER needs runs coming in: put it after DH-1.");
  });
});
