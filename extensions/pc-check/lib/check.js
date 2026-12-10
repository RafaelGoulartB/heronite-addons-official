// This computer against a game's requirements: each part (processor,
// graphics, memory) graded against the minimum and the recommended, a
// verdict for the whole, and a resolution to start from.

import { clip, rowOf, tidy } from "./requirements.js";
import { bestGpu, cpuNeed, cpuScore, gpuNeed, installedMemory, memoryNeed, vramNeed } from "./hardware.js";

/** Within this share of what is asked, a part meets it: the indexes are rough. */
const SLACK = 0.9;

/**
 * How `mine` meets a tier: `rec` (the recommended), `min` (the minimum,
 * not the recommended), `ok` (the only tier given), `under` (below the
 * recommended, the minimum not given), `below` (below the minimum) or
 * `unknown`.
 */
export function grade(mine, min, rec) {
  if (mine == null || (min == null && rec == null)) return "unknown";
  if (rec != null && mine >= rec * SLACK) return "rec";
  if (min != null && mine >= min * SLACK) return rec != null ? "min" : "ok";
  if (min != null) return "below";
  return "under";
}

/** How bad a grade is: of two, the worse one counts. */
const SEVERITY = { below: 0, under: 1, min: 1, ok: 2, rec: 2 };

function worse(a, b) {
  if (a === "unknown") return b;
  if (b === "unknown") return a;
  return SEVERITY[b] < SEVERITY[a] ? b : a;
}

/** A processor's name without its maker's padding ("CPU @ 3.70GHz", "8-Core Processor"). */
export function cpuLabel(name) {
  return clip(
    tidy(name)
      .replace(/^\d+(?:st|nd|rd|th) gen\s+/i, "")
      .replace(/\s+w\/.*$/i, "")
      .replace(/\s+(?:cpu\s+)?@\s*[\d.]+\s*ghz$/i, "")
      .replace(/\s+\d+-core processor$/i, "")
      .replace(/\s+(?:cpu|processor)$/i, ""),
    80,
  );
}

function gb(n) {
  return `${Number.isInteger(n) ? n : Math.round(n * 10) / 10} GB`;
}

/** What a tier asks of a part, as the game words it, or null. */
function asked(tier, key) {
  return rowOf(tier, key)?.value ?? null;
}

/** A resolution to start from, from how far the graphics card is past what is asked. */
function resolution(mine, min, rec) {
  if (mine == null) return null;
  if (rec != null && mine >= rec * SLACK) {
    const r = mine / rec;
    return r >= 2.6 ? "4K, high settings" : r >= 1.6 ? "1440p, high settings" : "1080p, high settings";
  }
  if (min == null || mine < min * SLACK) return null;
  const r = mine / min;
  // Only a minimum given: it names the least the game runs on.
  if (rec == null) return r >= 5 ? "4K" : r >= 3 ? "1440p" : r >= 1.5 ? "1080p" : "1080p, low settings";
  return r >= 1.3 ? "1080p, low to medium settings" : "720p to 1080p, low settings";
}

/**
 * This computer (`system.hardware`'s answer) against `pc`, the game's
 * `{ minimum, recommended }` rows:
 * `{ overall, resolution, parts: [{ key, label, mine, grade }] }`.
 */
export function compare(pc, hw) {
  const min = pc?.minimum ?? [];
  const rec = pc?.recommended ?? [];
  const parts = [];

  // The processor.
  {
    const mine = cpuScore(hw?.cpu);
    const [a, b] = [asked(min, "cpu"), asked(rec, "cpu")];
    const [need, want] = [a ? cpuNeed(a) : null, b ? cpuNeed(b) : null];
    parts.push({ key: "cpu", label: "Processor", mine: cpuLabel(hw?.cpu?.name ?? "") || "Unknown", grade: grade(mine, need, want) });
  }

  // The graphics card: its speed and its memory.
  {
    const best = bestGpu(hw?.gpus, hw?.cpu?.name ?? "");
    const [a, b] = [asked(min, "gpu"), asked(rec, "gpu")];
    const [na, nb] = [asked(min, "notes"), asked(rec, "notes")];
    const [need, want] = [a ? gpuNeed(a) : null, b ? gpuNeed(b) : null];
    // A name that lists several models (Linux's) is graded only where they all agree.
    const low = grade(best?.score ?? null, need, want);
    const speed = best && grade(best.top, need, want) !== low ? "unknown" : low;
    // Integrated graphics use the system's memory: their speed alone counts.
    const vram = best && !best.integrated && best.vramGB > 0 ? best.vramGB : null;
    const memory = grade(vram, vramNeed(a, na), vramNeed(b, nb));
    // A speed that cannot be told is no grade, whatever the memory says (unless it falls short).
    const g = speed === "unknown" && (need != null || want != null) && memory !== "below" ? "unknown" : worse(speed, memory);
    const first = Array.isArray(hw?.gpus) ? hw.gpus.find((x) => x?.name) : null;
    const name = tidy(best?.name ?? first?.name ?? "");
    const mine = clip(best && best.vramGB > 0 ? `${name} · ${gb(best.vramGB)}` : name || "Unknown", 100);
    parts.push({ key: "gpu", label: "Graphics", mine, grade: g, speed: { mine: best?.score ?? null, need, want } });
  }

  // The memory.
  {
    const mine = installedMemory(hw?.memoryBytes);
    const [a, b] = [asked(min, "memory"), asked(rec, "memory")];
    parts.push({ key: "memory", label: "Memory", mine: mine != null ? gb(mine) : "Unknown", grade: grade(mine, a ? memoryNeed(a) : null, b ? memoryNeed(b) : null) });
  }

  const grades = parts.map((p) => p.grade).filter((g) => g !== "unknown");
  let overall =
    grades.length === 0
      ? "unknown"
      : grades.includes("below")
        ? "below"
        : grades.includes("min") || grades.includes("under")
          ? "min"
          : grades.includes("rec")
            ? "rec"
            : "ok";
  const gpu = parts.find((p) => p.key === "gpu");
  // The game names a card this computer's cannot be compared with: no verdict but a failing one.
  if (gpu.grade === "unknown" && (gpu.speed.need != null || gpu.speed.want != null) && overall !== "below") overall = "unknown";
  return {
    overall,
    resolution: overall === "below" || overall === "unknown" ? null : resolution(gpu.speed.mine, gpu.speed.need, gpu.speed.want),
    parts: parts.map(({ speed, ...p }) => p),
  };
}
