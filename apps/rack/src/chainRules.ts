// What can go where in the rack's chain. Each device says what kind it is, what signal it
// takes in, and what it gives out; a chain is valid when each device's input is what the
// devices before it give. Signals flow left to right:
//
//   settings ─▶ instrument ─▶ runs (or grades, or pipelines) ─▶ utilities that take runs ─▶ …
//   settings ─▶ parts (DATA, MODEL, COMPRESSOR, in any order) ─▶ CHAT ─▶ conversations
//
// Rules: one instrument per chain (instruments share data only through the traces, never
// through the chain); a device that takes runs comes after an instrument that gives runs;
// a one-per-chain device (AUTO GRADER, each part, CHAT) appears once. The parts and CHAT
// make a chain of their own, without an instrument; CHAT needs a DATA and a MODEL in front
// of it, and runs with context editing only when a COMPRESSOR is there too. The + slots
// offer only what fits, and a device that no longer fits (its instrument was deleted, a
// part it needs is missing) says why and stays off.

export type DeviceType = "dh1" | "eh1" | "es1" | "pb1" | "ch1" | "autograder" | "data" | "model" | "compressor" | "chat";
type Signal = "settings" | "runs" | "grades" | "pipelines" | "events" | "conversations" | "parts";

export interface DeviceInfo {
  name: string;
  tagline: string;
  kind: "instrument" | "utility";
  /** The signal it takes in; a list when it takes any of them. */
  takes: Signal | readonly Signal[];
  gives: Signal;
  onePerChain?: boolean;
  /** Devices that must be in front of it for it to work. */
  needs?: DeviceType[];
  /** In the rules, but not in the rack yet: the + menu and saved chains leave it out. */
  planned?: boolean;
  /** One line for the + menu. */
  about: string;
}

// The parts are general: "parts" isn't a chat signal, so a later device can take them too.
const PART = { kind: "utility", takes: ["settings", "parts"], gives: "parts", onePerChain: true, planned: true } as const;

export const DEVICES: Record<DeviceType, DeviceInfo> = {
  dh1: { name: "DH-1", tagline: "ANALYTICS AGENT", kind: "instrument", takes: "settings", gives: "runs",
    about: "The analytics agent: runs a prompt, an A/B, or a setlist" },
  eh1: { name: "EH-1", tagline: "EVALUATOR", kind: "instrument", takes: "settings", gives: "grades",
    about: "The evaluator: grade a setlist or a run you pick" },
  // Nothing takes pipelines yet: ES-1 stands alone until DH-1 can read what it writes.
  es1: { name: "ES-1", tagline: "PIPELINE METER", kind: "instrument", takes: "settings", gives: "pipelines",
    about: "Estuary pipelines: build them and watch what's live" },
  // Nothing takes events yet: PB-1 stands alone until DH-1 can query what it writes.
  pb1: { name: "PB-1", tagline: "INGEST BENCH", kind: "instrument", takes: "settings", gives: "events",
    about: "Parkbench: write test events into DuckLake and watch them land" },
  // Nothing takes conversations yet: AUTO GRADER after CH-1 is for later.
  ch1: { name: "CH-1", tagline: "CHAT", kind: "instrument", takes: "settings", gives: "conversations",
    about: "Ask your data, then follow up: plays a DH-1 preset" },
  autograder: { name: "AUTO GRADER", tagline: "EH-1 INSIDE", kind: "utility", takes: "runs", gives: "runs", onePerChain: true,
    about: "Grades each setlist run as it finishes, with its own EH-1" },
  // The system utilities (@dh/parts): DH-1's SOURCE, AGENT and CONTEXT COMPRESSOR panels.
  data: { ...PART, name: "DATA", tagline: "SOURCE", about: "What the agent queries: TPC-H, a database, or files" },
  model: { ...PART, name: "MODEL", tagline: "AGENT", about: "The model, effort, and how the agent runs" },
  compressor: { ...PART, name: "COMPRESSOR", tagline: "CONTEXT", about: "Turns context editing on, and sets it" },
  // CHAT can go in first, so the + before it can then offer the parts it needs.
  chat: { name: "CHAT", tagline: "ASK YOUR DATA", kind: "utility", takes: ["settings", "parts"], gives: "conversations",
    onePerChain: true, needs: ["data", "model"], planned: true,
    about: "Ask your data, then follow up: runs on the parts in front of it" },
};

/** Every device in the rules, built or not. */
const ALL_TYPES = Object.keys(DEVICES) as DeviceType[];

/** The devices the rack has: what the + menu offers and a saved chain may hold. */
export const DEVICE_TYPES = ALL_TYPES.filter((type) => !DEVICES[type].planned);

export interface Instance {
  id: string;
  type: DeviceType;
}

export function newInstance(type: DeviceType): Instance {
  return { id: `${type}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, type };
}

/** The signal arriving at position `index` (what the devices before it give out). */
function signalAt(chain: Instance[], index: number): Signal {
  let signal: Signal = "settings";
  for (const instance of chain.slice(0, index)) signal = DEVICES[instance.type].gives;
  return signal;
}

const takesSignal = (info: DeviceInfo, signal: Signal) => (typeof info.takes === "string" ? info.takes === signal : info.takes.includes(signal));
const describeTakes = (info: DeviceInfo) => (typeof info.takes === "string" ? info.takes : info.takes.join(" or "));
/** A part, or a device that runs on them: they make a chain of their own. */
const usesParts = (type: DeviceType) => DEVICES[type].gives === "parts" || takesSignal(DEVICES[type], "parts");
const isInstrument = (type: DeviceType) => DEVICES[type].kind === "instrument";
const aOrAn = (name: string) => (/^[AEIOU]/.test(name) ? "an" : "a");

/** Why a device doesn't fit where `arriving` reaches it. `before` says where its input
 *  has to come from: "put it after DH-1" when inserting, "put DH-1 before it" when it's there. */
function misfit(info: DeviceInfo, arriving: Signal, before: "after" | "before"): string {
  if (takesSignal(info, "runs")) {
    return before === "after" ? `${info.name} needs runs coming in: put it after DH-1.` : `${info.name} needs runs coming in: put DH-1 before it.`;
  }
  if (takesSignal(info, "parts")) {
    // After CHAT (a part placed past it), or after an instrument.
    return arriving === "conversations" && info.gives === "parts"
      ? `${info.name} goes in front of CHAT.`
      : `${info.name} goes in a chain of its own, without an instrument.`;
  }
  return `${info.name} goes first in the chain.`;
}

/** What's missing in front of the device at `index` (CHAT's DATA and MODEL), or null. */
function missingNeeds(chain: Instance[], index: number): string | null {
  const info = DEVICES[chain[index].type];
  const before = new Set(chain.slice(0, index).map((i) => i.type));
  const missing = (info.needs ?? []).filter((type) => !before.has(type)).map((type) => DEVICES[type].name);
  if (!missing.length) return null;
  return `${info.name} needs ${missing.map((n) => `${aOrAn(n)} ${n}`).join(" and ")} in front of it.`;
}

/** Why `type` can't go at `index` (inserted before what's there now), or null if it can. */
export function cannotInsert(chain: Instance[], index: number, type: DeviceType): string | null {
  const info = DEVICES[type];
  if (info.onePerChain && chain.some((i) => i.type === type)) return `There's already ${aOrAn(info.name)} ${info.name} in this chain.`;
  if (isInstrument(type) && chain.some((i) => isInstrument(i.type))) {
    return "One instrument per chain: delete the other first.";
  }
  if (isInstrument(type) && chain.some((i) => usesParts(i.type))) return "Instruments go first, in a chain of their own.";
  if (usesParts(type) && chain.some((i) => i.type === "ch1")) return "CH-1 plays a DH-1 preset. To build a chat from parts, use CHAT.";
  if (usesParts(type) && chain.some((i) => isInstrument(i.type))) return `${info.name} goes in a chain of its own, without an instrument.`;
  const arriving = signalAt(chain, index);
  if (!takesSignal(info, arriving)) return misfit(info, arriving, "after");
  // What comes after must still get what it takes.
  const after = chain.slice(index);
  if (after.length && !takesSignal(DEVICES[after[0].type], info.gives)) {
    const next = DEVICES[after[0].type];
    return `${next.name} after it needs ${describeTakes(next)}, and ${info.name} gives ${info.gives}.`;
  }
  return null;
}

/** Every device for the + slot at `index`: the ones that fit, and why the others don't. */
export function choicesAt(chain: Instance[], index: number): { type: DeviceType; problem: string | null }[] {
  return DEVICE_TYPES.map((type) => ({ type, problem: cannotInsert(chain, index, type) }));
}

/** The devices that don't fit where they are, and why (they stay off until they do). */
export function chainProblems(chain: Instance[]): Map<string, string> {
  const problems = new Map<string, string>();
  let instruments = 0;
  chain.forEach((instance, index) => {
    const info = DEVICES[instance.type];
    const arriving = signalAt(chain, index);
    if (info.kind === "instrument" && ++instruments > 1) problems.set(instance.id, "One instrument per chain.");
    else if (!takesSignal(info, arriving)) problems.set(instance.id, misfit(info, arriving, "before"));
    else {
      const missing = missingNeeds(chain, index);
      if (missing) problems.set(instance.id, missing);
    }
  });
  return problems;
}

/** Whether a chain with this device in it runs context editing: a COMPRESSOR in front of
 *  CHAT turns it on, and without one it's off. */
export function compressorBefore(chain: Instance[], id: string): boolean {
  const index = chain.findIndex((i) => i.id === id);
  return index > 0 && chain.slice(0, index).some((i) => i.type === "compressor");
}

export const DEFAULT_CHAIN: Instance[] = [{ id: "dh1-default", type: "dh1" }, { id: "autograder-default", type: "autograder" }];

/** A saved chain, cleaned: unknown devices are dropped; nothing usable gives the default. */
export function parseChain(saved: unknown): Instance[] {
  if (!Array.isArray(saved)) return DEFAULT_CHAIN;
  const chain = saved.filter(
    (i): i is Instance => !!i && typeof i === "object" && typeof (i as Instance).id === "string" && DEVICE_TYPES.includes((i as Instance).type),
  );
  return chain.length || saved.length === 0 ? chain : DEFAULT_CHAIN;
}
