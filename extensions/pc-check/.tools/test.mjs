// The parser and the comparison on samples worded as Steam's pages word
// them. Run from the extension's folder: `node .tools/test.mjs`.
import assert from "node:assert/strict";
import test from "node:test";

import { compare, cpuLabel, grade } from "../lib/check.js";
import { bestGpu, cpuNeed, cpuScore, gpuNeed, gpusIn, installedMemory, memoryNeed, vramNeed } from "../lib/hardware.js";
import { fromSteam, parseBlock } from "../lib/requirements.js";

const block = (title, rows) =>
  `<strong>${title}:</strong><br><ul class="bb_ul">${rows.map(([k, v]) => (k ? `<li><strong>${k}:</strong> ${v}<br></li>` : `<li>${v}<br></li>`)).join("")}</ul>`;

const MIN = block("Minimum", [
  [null, "Requires a 64-bit processor and operating system"],
  ["OS *", "64-bit Windows 10"],
  ["Processor", "Core i7-6700 or Ryzen 5 1600"],
  ["Memory", "12 GB RAM"],
  ["Graphics", "GeForce GTX 1060 6GB or Radeon RX 580 8GB or Arc A380"],
  ["DirectX", "Version 12"],
  ["Storage", "70 GB available space"],
  ["Additional Notes", ""],
]);
const REC = block("Recommended", [
  ["OS", "64-bit Windows 10"],
  ["Processor", "Core i7-12700 or Ryzen 7 7800X3D"],
  ["Memory", "16 GB RAM"],
  ["Graphics", "GeForce RTX 2060 SUPER or Radeon RX 5700 XT or Arc A770"],
  ["Storage", "70 GB available space"],
  ["Additional Notes", "SSD required. 12GB VRAM recommended to play at 4K."],
]);
const answer = (data) => JSON.stringify({ 42: { success: true, data } });

const RTX_4070 = {
  os: { family: "linux", name: "Arch Linux", version: "6.17" },
  cpu: { name: "AMD Ryzen 7 5800X 8-Core Processor", threads: 16 },
  memoryBytes: 31.3 * 2 ** 30,
  gpus: [{ vendor: "NVIDIA", name: "GeForce RTX 4070", vramBytes: null }],
};
const OLD = {
  os: { family: "windows", name: "Windows 10 Pro", version: "build 19045" },
  cpu: { name: "Intel(R) Core(TM) i5-4590 CPU @ 3.30GHz", threads: 4 },
  memoryBytes: 7.9 * 2 ** 30,
  gpus: [{ vendor: "NVIDIA", name: "GeForce GTX 970" }],
};

test("a block becomes labelled rows", () => {
  const rows = parseBlock(MIN);
  assert.deepEqual(
    rows.map((r) => [r.key, r.label]),
    [
      ["line", ""],
      ["os", "OS"],
      ["cpu", "Processor"],
      ["memory", "Memory"],
      ["gpu", "Graphics"],
      ["directx", "DirectX"],
      ["storage", "Storage"],
    ],
  );
  assert.equal(rows[0].value, "Requires a 64-bit processor and operating system");
  // Older pages: the label inside the bold, a heading of their own, entities.
  const old = parseBlock(
    '<h2 class="bb_tag"><strong>REQUIRED</strong></h2><ul><li><strong>Hard Disk Space: 200MB </strong>\t<br>\t</li><li><strong>Video Card: 128mb Video Memory &amp; Shader Model 2.0+</strong></li><li>DirectX&reg;: 9.0c or Greater</li></ul>',
  );
  assert.deepEqual(old, [
    { key: "storage", label: "Storage", value: "200MB" },
    { key: "gpu", label: "Graphics", value: "128mb Video Memory & Shader Model 2.0+" },
    { key: "directx", label: "DirectX", value: "9.0c or Greater" },
  ]);
  // No invisible characters reach a frame.
  assert.equal(parseBlock("<li>Processor: Core​ i5‮-750</li>")[0].value, "Core i5 -750");
});

test("Steam's answer", () => {
  const req = fromSteam(42, 200, answer({ name: "A Game", pc_requirements: { minimum: MIN, recommended: REC }, linux_requirements: [] }));
  assert.equal(req.name, "A Game");
  assert.equal(req.pc.minimum.length, 7);
  assert.equal(req.linux, null);
  assert.deepEqual(fromSteam(42, 200, JSON.stringify({ 42: { success: false } })), { none: true });
  assert.equal(fromSteam(42, 200, "<html>"), null);
  assert.equal(fromSteam(42, 429, ""), null);
  assert.equal(fromSteam(42, 200, answer({ name: "No reqs", pc_requirements: [] })).pc, null);
});

test("graphics cards by name", () => {
  const keys = (t) => gpusIn(t).map((g) => g.key + (g.mobile ? " (laptop)" : ""));
  assert.deepEqual(keys("NVIDIA GeForce GTX 1060 3 GB or AMD Radeon RX 580 4 GB"), ["nv:1060 3g", "amd:rx580"]);
  assert.deepEqual(keys("Nvidia 2060 Super / RX 5700 XT / Intel Arc A580 (8GB+ of VRAM)"), ["nv:2060s", "amd:rx5700xt", "intel:a580"]);
  assert.deepEqual(keys("NVIDIA GeForce RTX 3080Ti 12 GB or AMD Radeon RX 7700XT 12 GB"), ["nv:3080ti", "amd:rx7700xt"]);
  // A card too old for the table is named, then left out of the comparison.
  assert.deepEqual(keys("ATI Radeon X800 / NVIDIA GeForce 7600 / Intel HD Graphics 2000 or higher"), ["nv:7600", "intel:hd2000"]);
  assert.equal(gpuNeed("ATI Radeon X800 / NVIDIA GeForce 7600 / Intel HD Graphics 2000 or higher"), 3);
  assert.deepEqual(keys("NVIDIA GTX 470 1GB /AMD HD 7870 2GB"), ["nv:470", "amd:hd7870"]);
  assert.deepEqual(keys("GeForce RTX 4060 Laptop GPU"), ["nv:4060 (laptop)"]);
  assert.deepEqual(keys("GeForce RTX 3060 Mobile / Max-Q"), ["nv:3060 (laptop)"]);
  assert.deepEqual(keys("Alder Lake-P GT2 Iris Xe Graphics"), ["intel:iris xe"]);
  assert.deepEqual(keys("AMD Phoenix1"), ["amd:780m"]);
  assert.deepEqual(keys("Radeon(TM) Graphics"), []);
  // The weakest card named is what the game asks for at least.
  assert.equal(gpuNeed("GeForce GTX 1060 6GB or Radeon RX 580 8GB or Arc A380"), 68);
  assert.equal(gpuNeed("DirectX 8.1 level Graphics Card"), null);
});

test("graphics memory asked for", () => {
  assert.equal(vramNeed("1GB VRAM / DirectX 10+ support"), 1);
  assert.equal(vramNeed("256 mb video memory, shader model 3.0+"), 0.25);
  assert.equal(vramNeed("Video card must be 1 GB or more"), 1);
  assert.equal(vramNeed("GeForce GTX 1660(VRAM 6GB) or Radeon RX 5500 XT(VRAM 8GB)"), 6);
  assert.equal(vramNeed("GeForce GTX 1060 6GB or Radeon RX 580 8GB"), null, "a model's size is no requirement");
  assert.equal(vramNeed("RX 6600", "SSD required. 12GB VRAM or above recommended to play on 4k resolution."), null);
});

test("processors by name", () => {
  // A Core i5-4590 and an FX-8350 are about the same for games; a Ryzen 7 5800X far above both.
  const i5 = cpuNeed("Intel Core i5-4590");
  const fx = cpuNeed("AMD FX-8350");
  assert.ok(Math.abs(i5 - fx) / i5 < 0.15, `${i5} vs ${fx}`);
  assert.ok(cpuScore({ name: "AMD Ryzen 7 5800X 8-Core Processor", threads: 16 }) > 2 * i5);
  assert.ok(cpuNeed("Core i7-12700 or Ryzen 7 7800X3D") > cpuNeed("Core i7-6700 or Ryzen 5 1600"));
  assert.ok(cpuNeed("Intel® Core™ i5-10400 or Intel® Core™ i3-12100 or AMD Ryzen™ 5 3600") > 0);
  assert.ok(cpuNeed("Intel Core i5 @ 3.3 GHz or better, or AMD Ryzen 3 @ 3.1 GHz or better") > 0);
  assert.ok(cpuNeed("Dual Core 2.4 GHz") < cpuNeed("Intel Core i3-2100"));
  assert.equal(cpuNeed("Snapdragon X Elite"), null);
  assert.equal(cpuScore({ name: "Some Future CPU", threads: 64 }), null);
  assert.equal(cpuLabel("13th Gen Intel(R) Core(TM) i7-13700H"), "Intel Core i7-13700H");
  assert.equal(cpuLabel("Intel(R) Core(TM) i7-8700K CPU @ 3.70GHz"), "Intel Core i7-8700K");
  assert.equal(cpuLabel("AMD Ryzen 7 7840U w/ Radeon 780M Graphics"), "AMD Ryzen 7 7840U");
});

test("memory", () => {
  assert.equal(memoryNeed("8 GB RAM"), 8);
  assert.equal(memoryNeed("512 MB RAM"), 0.5);
  assert.equal(memoryNeed("2.5GB"), 2.5);
  assert.equal(installedMemory(31.3 * 2 ** 30), 32);
  assert.equal(installedMemory(15.4 * 2 ** 30), 16);
  assert.equal(installedMemory(0), null);
});

test("the best card of a computer", () => {
  const laptop = bestGpu([{ vendor: "Intel", name: "Iris Xe Graphics" }, { vendor: "NVIDIA", name: "GeForce RTX 4060 Laptop GPU" }]);
  assert.equal(laptop.name, "GeForce RTX 4060 Laptop GPU");
  assert.equal(laptop.integrated, false);
  // A card named only "Radeon Graphics" is the one the processor's name says.
  const apu = bestGpu([{ vendor: "AMD", name: "Radeon(TM) Graphics" }], "AMD Ryzen 7 7840U w/ Radeon 780M Graphics");
  assert.equal(apu.name, "Radeon 780M Graphics");
  assert.equal(apu.integrated, true);
  // The memory a driver tells wins over the model's usual.
  assert.equal(bestGpu([{ vendor: "AMD", name: "Radeon RX 6800", vramBytes: 16 * 2 ** 30 }]).vramGB, 16);
  assert.equal(bestGpu([{ vendor: "X", name: "Unknown" }]), null);
});

test("grades", () => {
  assert.equal(grade(100, 50, 90), "rec");
  assert.equal(grade(92, 50, 100), "rec", "within 10% is close enough");
  assert.equal(grade(60, 50, 100), "min");
  assert.equal(grade(60, 50, null), "ok");
  assert.equal(grade(40, 50, 100), "below");
  assert.equal(grade(40, null, 100), "under");
  assert.equal(grade(null, 50, 100), "unknown");
  assert.equal(grade(40, null, null), "unknown");
});

test("a computer against a game", () => {
  const pc = { minimum: parseBlock(MIN), recommended: parseBlock(REC) };
  const fast = compare(pc, RTX_4070);
  assert.deepEqual(
    fast.parts.map((p) => [p.key, p.grade]),
    [
      ["cpu", "min"],
      ["gpu", "rec"],
      ["memory", "rec"],
    ],
  );
  assert.equal(fast.overall, "min");
  assert.equal(fast.resolution, "1440p, high settings");
  assert.equal(fast.parts[1].mine, "GeForce RTX 4070 · 12 GB");
  assert.equal(fast.parts[2].mine, "32 GB");

  const slow = compare(pc, OLD);
  assert.equal(slow.overall, "below");
  assert.equal(slow.resolution, null);
  assert.deepEqual(
    slow.parts.filter((p) => p.grade === "below").map((p) => p.key),
    ["cpu", "memory"],
  );

  // Nothing known about the computer: nothing is guessed.
  const none = compare(pc, { cpu: { name: "Mystery" }, gpus: [{ name: "Mystery" }] });
  assert.equal(none.overall, "unknown");
  assert.ok(none.parts.every((p) => p.grade === "unknown"));

  // A game that only says how much graphics memory.
  const small = { minimum: parseBlock(block("Minimum", [["Graphics", "1GB VRAM / DirectX 10+ support"], ["Memory", "4 GB RAM"]])), recommended: [] };
  assert.equal(compare(small, OLD).overall, "ok");
});

test("the widget, with and without the computer", async () => {
  const steam = answer({ name: "A Game", pc_requirements: { minimum: MIN, recommended: REC }, linux_requirements: [] });
  const run = async (instance, hardware) => {
    // A module of its own each time: it asks for the computer once a run.
    const { onSurface } = await import(`../main.js?${instance}`);
    const ctx = {
      call: async (op) => {
        if (op === "games.get") return { key: "g", steamAppId: "42", installed: false };
        if (op === "system.hardware") {
          if (hardware) return hardware;
          throw new Error('unknown host operation "system.hardware"');
        }
        return null;
      },
    };
    const opened = await onSurface({ surface: "requirements", phase: "open", props: { target: "focus", gameKey: "g" } }, ctx);
    assert.equal(opened.effects[0].effect, "http");
    assert.ok(opened.effects[0].url.startsWith("https://store.steampowered.com/api/appdetails?appids=42&"));
    const msg = { action: `http:${opened.effects[0].request_id}`, status: 200, body: steam };
    return (await onSurface({ surface: "requirements", phase: "message", state: opened.state, msg }, ctx)).surface.body;
  };

  // Today's Heronite: the requirements alone.
  const plain = await run("plain", null);
  assert.deepEqual(
    plain.map((n) => n.type),
    ["tabs", "link"],
  );
  assert.deepEqual(
    plain[0].tabs.map((t) => t.id),
    ["minimum", "recommended"],
  );
  assert.ok(plain[0].tabs[0].body[0].items.every((i) => !i.tone));

  // With the computer: one line of verdict, what falls short marked, and the computer's parts.
  const weak = await run("weak", OLD);
  assert.deepEqual(
    weak.map((n) => n.type),
    ["row", "tabs", "link"],
  );
  assert.equal(weak[0].children[0].text, "Below the minimum");
  assert.equal(weak[0].children[1].text, "Processor and memory below the minimum");
  const [minimum, , pc] = weak[1].tabs;
  const tone = Object.fromEntries(minimum.body[0].items.map((i) => [i.label, i.tone ?? null]));
  assert.deepEqual([tone.Processor, tone.Graphics, tone.Memory, tone.OS], ["danger", null, "danger", null]);
  assert.equal(pc.id, "this-pc");
  assert.deepEqual(
    pc.body[0].items.map((i) => [i.label, i.value]),
    [
      ["Processor", "Intel Core i5-4590"],
      ["Graphics", "GeForce GTX 970 · 4 GB"],
      ["Memory", "8 GB"],
      ["System", "Windows 10 Pro"],
    ],
  );
  const fast = await run("fast", RTX_4070);
  assert.equal(fast[0].children[0].text, "Minimum only");
  assert.equal(fast[0].children[1].text, "Processor below the recommended · try 1440p, high settings");
});

test("what the review found", () => {
  const rows = (gpu, extra = []) => parseBlock(block("Minimum", [["Graphics", gpu], ...extra]));
  const pc = (gpus) => ({ cpu: { name: "Mystery" }, memoryBytes: 0, gpus });
  const gpuGrade = (min, rec, gpus) => compare({ minimum: rows(min), recommended: rec ? parseBlock(block("Recommended", [["Graphics", rec]])) : [] }, pc(gpus)).parts[1].grade;

  // Linux names a chip by every card made of it: an RX 580 is not told it is
  // below a game that names the RX 580; where the models disagree, no grade.
  const ellesmere = [{ vendor: "AMD", name: "Radeon RX 470/480/570/570X/580/580X/590" }];
  assert.deepEqual(
    [bestGpu(ellesmere).score, bestGpu(ellesmere).top],
    [87, 111],
  );
  assert.equal(gpuGrade("GeForce GTX 1060 6GB or Radeon RX 580 8GB", null, ellesmere), "unknown");
  assert.equal(gpuGrade("GeForce GTX 960", null, ellesmere), "ok");
  assert.equal(bestGpu([{ vendor: "AMD", name: "Navi 21 [Radeon RX 6800/6800 XT / 6900 XT]" }]).top, 402);
  const navi10 = [{ vendor: "AMD", name: "Radeon RX 5600 OEM/5600 XT / 5700/5700 XT" }];
  assert.equal(gpuGrade("GeForce RTX 2060 or Radeon RX 5700", null, navi10), "unknown");
  assert.equal(gpuGrade("GeForce GTX 1060", "GeForce RTX 2060 or Radeon RX 5700", navi10), "unknown");
  assert.equal(gpuGrade("GeForce GTX 970", null, navi10), "ok");

  // Integrated graphics are graded by their speed, not by video memory they share.
  const deck = [{ vendor: "AMD", name: "AMD Custom GPU 0405", vramBytes: 1024 ** 3 }];
  assert.equal(gpuGrade("GeForce GTX 750 Ti, 2 GB VRAM", null, deck), "ok");

  // The chips pci.ids names without a model.
  assert.equal(bestGpu([{ vendor: "AMD", name: "Radeon Vega Series / Radeon Vega Mobile Series" }]).name, "Radeon Vega Graphics");
  assert.equal(bestGpu([{ vendor: "AMD", name: "HawkPoint1" }]).name, "Radeon 780M");
  assert.deepEqual(
    ["GeForce RTX 4050 Laptop GPU", "GeForce RTX 3050 Ti Laptop GPU", "GeForce GTX 1650 Ti", "Radeon 860M Graphics"].map((name) => Boolean(bestGpu([{ vendor: "", name }]))),
    [true, true, true, true],
  );

  // A card the game names, and one this computer has that cannot be compared: no verdict.
  const unknownCard = compare(
    { minimum: rows("GeForce RTX 2060", [["Memory", "8 GB RAM"]]), recommended: [] },
    { cpu: { name: "Mystery" }, memoryBytes: 32 * 2 ** 30, gpus: [{ vendor: "X", name: "Mystery card" }] },
  );
  assert.equal(unknownCard.overall, "unknown");
  // Still told when something is known to fall short.
  const short = compare(
    { minimum: rows("GeForce RTX 2060", [["Memory", "64 GB RAM"]]), recommended: [] },
    { cpu: { name: "Mystery" }, memoryBytes: 8 * 2 ** 30, gpus: [{ vendor: "X", name: "Mystery card" }] },
  );
  assert.equal(short.overall, "below");
});

test("what the second review found", () => {
  const ellesmere = [{ vendor: "AMD", name: "Radeon RX 470/480/570/570X/580/580X/590", vramBytes: 8 * 1024 ** 3 }];
  // Models that disagree on the speed: no grade, even where the memory is enough.
  const pc = { minimum: parseBlock(block("Minimum", [["Graphics", "GeForce GTX 1060 (6 GB VRAM) or Radeon RX 580 (8 GB VRAM)"]])), recommended: [] };
  const r = compare(pc, { cpu: { name: "Mystery" }, memoryBytes: 0, gpus: ellesmere });
  assert.equal(r.parts[1].grade, "unknown");
  assert.equal(r.overall, "unknown");
  // Too little memory is still told.
  const big = { minimum: parseBlock(block("Minimum", [["Graphics", "GeForce GTX 1060, 12 GB VRAM"]])), recommended: [] };
  assert.equal(compare(big, { cpu: { name: "Mystery" }, memoryBytes: 0, gpus: ellesmere }).overall, "below");
  // HawkPoint2 is a Radeon 740M.
  assert.equal(bestGpu([{ vendor: "AMD", name: "HawkPoint2" }]).name, "Radeon 740M");
  // A name whose later models carry words of their own.
  assert.equal(bestGpu([{ vendor: "AMD", name: "Radeon 540/540X/550/550X / RX 540X/550/550X" }]).top, 24);
  // A card made for laptops only is not scaled down again when its name says so.
  assert.equal(bestGpu([{ vendor: "NVIDIA", name: "GeForce GTX 1650 Ti Mobile" }]).score, bestGpu([{ vendor: "NVIDIA", name: "GeForce GTX 1650 Ti" }]).score);
});
