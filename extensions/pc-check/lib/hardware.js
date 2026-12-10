// What a processor or a graphics card named in a line of text is, and how
// fast: a rough index of each, from the models' families and generations,
// to compare the computer with what a game asks for.
//
// The numbers are this extension's own estimates (relative to a GeForce GTX
// 1060 6 GB = 100 for graphics cards, and to a Core i5-10400's single
// thread = 100 for processors), not anyone's benchmark. They tell a card
// twice as fast from one half as fast, not 5% apart: the verdict says so.

// ------------------------------------------------------------ graphics

// key: [index, its memory in GB (0: shares the system's), integrated (1),
// made for laptops only (1: its index is already a laptop's)]
const GPUS = {
  // NVIDIA, by model number ("s": Super, "tis": Ti Super).
  "nv:8500": [4, 0.25], "nv:8600": [6, 0.25], "nv:8800": [13, 0.5], "nv:9400": [4, 0.25], "nv:9500": [6, 0.5],
  "nv:9600": [10, 0.5], "nv:9800": [14, 0.5], "nv:210": [3, 0.5], "nv:220": [4, 0.5], "nv:240": [6, 0.5],
  "nv:250": [14, 0.5], "nv:260": [18, 0.9], "nv:275": [21, 0.9], "nv:280": [22, 1], "nv:285": [23, 1], "nv:295": [30, 1.8],
  "nv:430": [6, 1], "nv:440": [8, 1], "nv:450": [14, 1], "nv:460": [24, 1], "nv:465": [26, 1], "nv:470": [31, 1.25],
  "nv:480": [36, 1.5], "nv:520": [4, 1], "nv:530": [5, 1], "nv:545": [10, 1], "nv:550ti": [19, 1], "nv:560": [27, 1],
  "nv:560ti": [31, 1], "nv:570": [37, 1.25], "nv:580": [42, 1.5], "nv:590": [55, 1.5], "nv:610": [4, 1], "nv:620": [5, 1],
  "nv:630": [7, 1], "nv:640": [11, 1], "nv:650": [19, 1], "nv:650ti": [26, 1], "nv:660": [39, 2], "nv:660ti": [46, 2],
  "nv:670": [54, 2], "nv:680": [59, 2], "nv:690": [72, 2], "nv:710": [4, 1], "nv:720": [5, 1], "nv:730": [8, 1],
  "nv:740": [12, 1], "nv:745": [13, 1], "nv:750": [32, 1], "nv:750ti": [36, 2], "nv:760": [49, 2], "nv:770": [61, 2],
  "nv:780": [69, 3], "nv:780ti": [79, 3], "nv:950": [49, 2], "nv:960": [58, 2], "nv:970": [88, 4], "nv:980": [104, 4],
  "nv:980ti": [128, 6], "nv:1030": [24, 2], "nv:1050": [48, 2], "nv:1050ti": [60, 4], "nv:1650ti": [72, 4, 0, 1], "nv:3050ti": [105, 4, 0, 1], "nv:4050": [150, 6, 0, 1], "nv:1060": [100, 6], "nv:1060 3g": [92, 3],
  "nv:1070": [133, 8], "nv:1070ti": [150, 8], "nv:1080": [163, 8], "nv:1080ti": [208, 11], "nv:1630": [44, 4],
  "nv:1650": [76, 4], "nv:1650s": [104, 4], "nv:1660": [118, 6], "nv:1660s": [134, 6], "nv:1660ti": [136, 6],
  "nv:2050": [72, 4, 0, 1], "nv:2060": [158, 6], "nv:2060s": [178, 8], "nv:2070": [188, 8], "nv:2070s": [213, 8],
  "nv:2080": [232, 8], "nv:2080s": [245, 8], "nv:2080ti": [288, 11], "nv:3050": [150, 8], "nv:3060": [200, 12],
  "nv:3060ti": [248, 8], "nv:3070": [278, 8], "nv:3070ti": [296, 8], "nv:3080": [338, 10], "nv:3080ti": [372, 12],
  "nv:3090": [388, 24], "nv:3090ti": [418, 24], "nv:4060": [228, 8], "nv:4060ti": [276, 8], "nv:4070": [346, 12],
  "nv:4070s": [398, 12], "nv:4070ti": [418, 12], "nv:4070tis": [448, 16], "nv:4080": [516, 16], "nv:4080s": [528, 16],
  "nv:4090": [648, 24], "nv:5050": [238, 8], "nv:5060": [278, 8], "nv:5060ti": [328, 8], "nv:5070": [418, 12],
  "nv:5070ti": [518, 16], "nv:5080": [578, 16], "nv:5090": [820, 32],
  "nv:mx110": [12, 2], "nv:mx130": [14, 2], "nv:mx150": [28, 2], "nv:mx230": [20, 2], "nv:mx250": [30, 2],
  "nv:mx330": [31, 2], "nv:mx350": [32, 2], "nv:mx450": [44, 2], "nv:mx550": [44, 2], "nv:mx570": [54, 2],
  "nv:titan black": [80, 6], "nv:titan x": [130, 12], "nv:titan xp": [215, 12], "nv:titan v": [280, 12], "nv:titan rtx": [300, 24],

  // AMD.
  "amd:hd2600": [4, 0.25], "amd:hd3650": [5, 0.5], "amd:hd3850": [8, 0.25], "amd:hd3870": [9, 0.5], "amd:hd4650": [6, 0.5],
  "amd:hd4670": [8, 0.5], "amd:hd4770": [12, 0.5], "amd:hd4850": [14, 0.5], "amd:hd4870": [17, 0.5], "amd:hd4890": [19, 1],
  "amd:hd5450": [3, 0.5], "amd:hd5550": [6, 0.5], "amd:hd5570": [8, 0.5], "amd:hd5670": [11, 0.5], "amd:hd5750": [17, 1],
  "amd:hd5770": [20, 1], "amd:hd5830": [24, 1], "amd:hd5850": [28, 1], "amd:hd5870": [33, 1], "amd:hd5970": [45, 1],
  "amd:hd6450": [4, 0.5], "amd:hd6570": [9, 0.5], "amd:hd6670": [12, 1], "amd:hd6750": [18, 1], "amd:hd6770": [20, 1],
  "amd:hd6790": [24, 1], "amd:hd6850": [27, 1], "amd:hd6870": [31, 1], "amd:hd6950": [38, 2], "amd:hd6970": [42, 2],
  "amd:hd6990": [55, 2], "amd:hd7570": [10, 1], "amd:hd7670": [13, 1], "amd:hd7750": [24, 1], "amd:hd7770": [30, 1],
  "amd:hd7790": [37, 1], "amd:hd7850": [46, 2], "amd:hd7870": [55, 2], "amd:hd7950": [64, 3], "amd:hd7970": [74, 3],
  "amd:hd7990": [95, 3], "amd:hd8570": [10, 1], "amd:hd8670": [13, 1], "amd:hd8760": [30, 1], "amd:hd8870": [55, 2],
  "amd:hd8950": [64, 3], "amd:hd8970": [74, 3],
  "amd:r5 230": [5, 1], "amd:r7 240": [9, 2], "amd:r7 250": [17, 1], "amd:r7 250x": [30, 1], "amd:r7 260": [32, 1],
  "amd:r7 260x": [35, 2], "amd:r7 265": [43, 2], "amd:r7 350": [23, 2], "amd:r7 360": [33, 2], "amd:r7 370": [46, 2],
  "amd:r9 270": [51, 2], "amd:r9 270x": [56, 2], "amd:r9 280": [65, 3], "amd:r9 280x": [74, 3], "amd:r9 285": [67, 2],
  "amd:r9 290": [87, 4], "amd:r9 290x": [94, 4], "amd:r9 295x": [150, 4], "amd:r9 380": [69, 2], "amd:r9 380x": [74, 4],
  "amd:r9 390": [99, 8], "amd:r9 390x": [104, 8], "amd:r9 fury": [118, 4], "amd:r9 fury x": [128, 4], "amd:r9 nano": [120, 4],
  "amd:rx460": [37, 2], "amd:rx470": [87, 4], "amd:rx480": [99, 4], "amd:rx550": [24, 2], "amd:rx560": [41, 4],
  "amd:rx570": [91, 4], "amd:rx580": [101, 4], "amd:rx590": [111, 8], "amd:vega56": [138, 8], "amd:vega64": [152, 8],
  "amd:radeon vii": [188, 16], "amd:rx5300": [68, 3], "amd:rx5500": [95, 4], "amd:rx5500xt": [104, 4],
  "amd:rx5600": [140, 6], "amd:rx5600xt": [158, 6], "amd:rx5700": [173, 8], "amd:rx5700xt": [193, 8],
  "amd:rx6400": [68, 4], "amd:rx6500": [78, 4], "amd:rx6500xt": [79, 4], "amd:rx6600": [183, 8], "amd:rx6600xt": [212, 8],
  "amd:rx6650xt": [222, 8], "amd:rx6700": [238, 10], "amd:rx6700xt": [263, 12], "amd:rx6750gre": [250, 10],
  "amd:rx6750xt": [278, 12], "amd:rx6800": [328, 16], "amd:rx6800xt": [378, 16], "amd:rx6900xt": [402, 16],
  "amd:rx6950xt": [428, 16], "amd:rx7600": [228, 8], "amd:rx7600xt": [238, 16], "amd:rx7650gre": [240, 8],
  "amd:rx7700xt": [328, 12], "amd:rx7800xt": [388, 16], "amd:rx7900gre": [418, 16], "amd:rx7900xt": [498, 20],
  "amd:rx7900xtx": [568, 24], "amd:rx9060": [260, 8], "amd:rx9060xt": [298, 8], "amd:rx9070gre": [400, 12],
  "amd:rx9070": [468, 16], "amd:rx9070xt": [518, 16],
  // AMD's integrated graphics, and the Steam Deck's.
  "amd:vega3": [11, 0, 1], "amd:vega6": [17, 0, 1], "amd:vega7": [21, 0, 1], "amd:vega8": [21, 0, 1], "amd:vega10": [24, 0, 1],
  "amd:vega11": [26, 0, 1], "amd:610m": [12, 0, 1], "amd:660m": [40, 0, 1], "amd:680m": [60, 0, 1], "amd:740m": [35, 0, 1],
  "amd:760m": [60, 0, 1], "amd:780m": [72, 0, 1], "amd:840m": [50, 0, 1], "amd:860m": [65, 0, 1], "amd:880m": [75, 0, 1], "amd:890m": [90, 0, 1], "amd:8060s": [260, 0, 1],
  "amd:deck": [45, 0, 1], "amd:2cu": [10, 0, 1],

  // Intel.
  "intel:hd": [6, 0, 1], "intel:hd2000": [3, 0, 1], "intel:hd2500": [5, 0, 1], "intel:hd3000": [5, 0, 1], "intel:hd4000": [8, 0, 1],
  "intel:hd4400": [10, 0, 1], "intel:hd4600": [11, 0, 1], "intel:hd5000": [11, 0, 1], "intel:hd5500": [12, 0, 1],
  "intel:hd6000": [13, 0, 1], "intel:hd510": [9, 0, 1], "intel:hd515": [10, 0, 1], "intel:hd520": [13, 0, 1],
  "intel:hd530": [14, 0, 1], "intel:hd610": [11, 0, 1], "intel:hd615": [12, 0, 1], "intel:hd620": [14, 0, 1],
  "intel:hd630": [15, 0, 1], "intel:uhd": [14, 0, 1], "intel:uhd600": [6, 0, 1], "intel:uhd605": [7, 0, 1],
  "intel:uhd610": [11, 0, 1], "intel:uhd620": [14, 0, 1], "intel:uhd630": [15, 0, 1], "intel:uhd710": [12, 0, 1],
  "intel:uhd730": [16, 0, 1], "intel:uhd750": [18, 0, 1], "intel:uhd770": [19, 0, 1], "intel:iris": [18, 0, 1],
  "intel:iris plus": [20, 0, 1], "intel:iris xe": [34, 0, 1], "intel:arc graphics": [60, 0, 1], "intel:arc130v": [65, 0, 1],
  "intel:arc140v": [75, 0, 1], "intel:arc140t": [70, 0, 1],
  "intel:a310": [44, 4], "intel:a380": [68, 6], "intel:a580": [163, 8], "intel:a750": [188, 8], "intel:a770": [203, 8],
  "intel:a370m": [55, 4], "intel:a730m": [140, 12], "intel:a770m": [165, 16], "intel:b570": [228, 10], "intel:b580": [258, 12],
};

/** What a card Linux names by its chip ("Phoenix1") is called. */
const CHIP_LABELS = {
  "amd:780m": "Radeon 780M",
  "amd:740m": "Radeon 740M",
  "amd:680m": "Radeon 680M",
  "amd:890m": "Radeon 890M",
  "amd:2cu": "Radeon Graphics",
  "amd:610m": "Radeon 610M",
  "amd:vega8": "Radeon Vega Graphics",
};

/** A laptop's card of a model gives about this much of the desktop one. */
const MOBILE = 0.75;

/** Lower case, marks gone, words apart ("RTX3060Ti" -> "rtx 3060 ti"). */
function gpuText(text) {
  const t = String(text ?? "")
    .toLowerCase()
    .replace(/[®™]|\((?:r|tm)\)/g, " ")
    .replace(/[^a-z0-9+.]+/g, " ")
    .replace(/\b(gtx|rtx|gts|gt|rx|hd|r[579]|mx|uhd|vega)(?=\d)/g, "$1 ")
    .replace(/(\d)(ti|xtx|xt|gre|super|s|m|gt|gts|gb|mb)\b/g, "$1 $2")
    .replace(/\s+/g, " ");
  return ` ${t} `;
}

/** The maker named last before `at` in `t` ("intel", "amd", "nvidia"), or "". */
function makerBefore(t, at) {
  const before = t.slice(Math.max(0, at - 48), at);
  let maker = "";
  let best = -1;
  for (const [re, name] of [
    [/\bintel\b/g, "intel"],
    [/\b(?:amd|ati|radeon)\b/g, "amd"],
    [/\b(?:nvidia|geforce)\b/g, "nvidia"],
  ]) {
    for (const m of before.matchAll(re)) {
      if (m.index > best) {
        best = m.index;
        maker = name;
      }
    }
  }
  return maker;
}

/** NVIDIA's suffix words as a key's ("ti super" -> "tis"). */
function nvSuffix(s) {
  if (!s) return "";
  if (/^ti\s?super$/.test(s)) return "tis";
  if (s === "super" || s === "s") return "s";
  if (s === "ti") return "ti";
  return "";
}

/**
 * The graphics cards named in `text`, in their order:
 * `[{ key, at, mobile }]` (a key that may not be in the table).
 */
export function gpusIn(text) {
  const t = gpuText(text);
  const out = [];
  const add = (key, m, mobile = false, label = null) => out.push({ key, at: m.index, mobile, label });
  const after = (m) => t.slice(m.index + m[0].length, m.index + m[0].length + 24);
  const laptop = (m) => /^\s?(?:laptop|mobile|max q|notebook)\b/.test(after(m));

  for (const m of t.matchAll(/\b(?:rtx|gtx|gts|gt) (\d{3,4})(?: (ti super|ti|super|s))?\b/g)) {
    // The GTX 1060 3 GB is a slower card than the 6 GB one.
    const small = m[1] === "1060" && /^ 3 gb\b/.test(after(m)) ? " 3g" : "";
    add(`nv:${m[1]}${nvSuffix(m[2])}${small}`, m, laptop(m));
  }
  for (const m of t.matchAll(/\b(?:geforce|nvidia)(?: geforce)? (\d{3,4})(?: (ti super|ti|super|s|gt|gts|gtx))?\b/g)) {
    add(`nv:${m[1]}${nvSuffix(m[2])}`, m, laptop(m));
  }
  for (const m of t.matchAll(/\bmx ?(\d{3})\b/g)) add(`nv:mx${m[1]}`, m);
  for (const m of t.matchAll(/\btitan (xp|x|v|rtx|black)\b/g)) add(`nv:titan ${m[1]}`, m);

  for (const m of t.matchAll(/\brx (\d{3,4})(?: (xtx|xt|gre|m|s))?\b/g)) {
    const suffix = m[2] === "xtx" || m[2] === "xt" || m[2] === "gre" ? m[2] : "";
    add(`amd:rx${m[1]}${suffix}`, m, m[2] === "m" || m[2] === "s" || laptop(m));
  }
  for (const m of t.matchAll(/\b(?:rx )?vega (56|64|3|6|7|8|10|11)\b/g)) add(`amd:vega${m[1]}`, m);
  for (const m of t.matchAll(/\bradeon (?:rx )?vii\b/g)) add("amd:radeon vii", m);
  for (const m of t.matchAll(/\br([579]) (\d{3})(x?)\b/g)) add(`amd:r${m[1]} ${m[2]}${m[3]}`, m);
  for (const m of t.matchAll(/\br9 (fury x|fury|nano)\b/g)) add(`amd:r9 ${m[1]}`, m);
  for (const m of t.matchAll(/\bradeon (\d{3,4}) (m|s)\b/g)) add(`amd:${m[1]}${m[2]}`, m);
  for (const m of t.matchAll(/\b(?:van ?gogh|sephiroth|aerith|custom gpu 0(?:405|932)|steam deck)\b/g)) add("amd:deck", m, false, "Steam Deck graphics");
  // AMD's integrated graphics as Linux's PCI names call them: by the chip.
  // Renoir, Cezanne, Lucienne, Barcelo, Picasso and Raven, as pci.ids names them.
  for (const m of t.matchAll(/\bradeon vega (?:mobile )?series\b/g)) add("amd:vega8", m, false, CHIP_LABELS["amd:vega8"]);
  for (const m of t.matchAll(/\b(phoenix[12]?|hawk ?point\d?|rembrandt|strix(?: point)?|raphael|granite ridge|dragon range|renoir|lucienne|cezanne|barcelo|picasso|raven ridge|raven2?|mendocino)\b/g)) {
    const chip = m[1];
    const key = /^(phoenix2|hawk ?point2)$/.test(chip)
      ? "amd:740m"
      : /^(phoenix|hawk)/.test(chip)
        ? "amd:780m"
        : chip === "rembrandt"
          ? "amd:680m"
          : chip.startsWith("strix")
            ? "amd:890m"
            : /^(raphael|granite|dragon)/.test(chip)
              ? "amd:2cu"
              : chip === "mendocino"
                ? "amd:610m"
                : "amd:vega8";
    add(key, m, false, CHIP_LABELS[key]);
  }

  // "HD 7870" is AMD's, "HD 4000" or "HD Graphics 4000" Intel's: the maker
  // named before it tells, else "graphics" after "HD" says Intel.
  for (const m of t.matchAll(/\bhd (graphics )?(\d{3,4})\b/g)) {
    const maker = makerBefore(t, m.index);
    const intel = maker === "intel" || (maker !== "amd" && (m[1] || m[2].length === 3));
    add(intel ? `intel:hd${m[2]}` : `amd:hd${m[2]}`, m);
  }
  for (const m of t.matchAll(/\bintel(?: hd)? graphics\b(?! \d)/g)) add("intel:hd", m);
  for (const m of t.matchAll(/\buhd(?: graphics)?(?: (\d{3}))?\b/g)) add(m[1] ? `intel:uhd${m[1]}` : "intel:uhd", m);
  for (const m of t.matchAll(/\biris (?:r )?xe\b/g)) add("intel:iris xe", m);
  for (const m of t.matchAll(/\biris plus\b/g)) add("intel:iris plus", m);
  for (const m of t.matchAll(/\barc ([ab]\d{3})( m)?\b/g)) add(m[2] ? `intel:${m[1]}m` : `intel:${m[1]}`, m);
  for (const m of t.matchAll(/\barc (1[34]0[vt])\b/g)) add(`intel:arc${m[1]}`, m);
  for (const m of t.matchAll(/\barc graphics\b/g)) add("intel:arc graphics", m);

  // One name matched twice ("iris xe" and "intel graphics"): the first is kept.
  out.sort((a, b) => a.at - b.at);
  return out.filter((g, i) => i === 0 || g.at !== out[i - 1].at);
}

/** A named card's `{ score, vramGB, integrated }`, or null when unknown. */
function gpuSpec(g) {
  let spec = GPUS[g.key];
  let mobile = g.mobile;
  // "RTX 3060 Laptop", "RX 6800M": the desktop model, a little slower.
  if (!spec && g.key.endsWith("m") && GPUS[g.key.slice(0, -1)]) {
    spec = GPUS[g.key.slice(0, -1)];
    mobile = true;
  }
  if (!spec) return null;
  return { score: spec[0] * (mobile && spec[3] !== 1 ? MOBILE : 1), vramGB: spec[1], integrated: spec[2] === 1 };
}

/** The weakest card `text` names (what the game asks for at least), or null. */
export function gpuNeed(text) {
  const scores = gpusIn(text)
    .map(gpuSpec)
    .filter(Boolean)
    .map((s) => s.score);
  return scores.length ? Math.min(...scores) : null;
}

/** Sentences that speak of more than the requirement itself (4K, ray tracing). */
const BEYOND = /\b(4k|2160p|1440p|ultra|ray[- ]?tracing|path[- ]?tracing)\b/i;
const VRAM_RES = [
  /(\d+(?:\.\d+)?)\s*(gb|mb)\s*\+?\s*(?:or more\s+)?(?:of\s+)?(?:dedicated\s+)?(?:vram|video\s*(?:memory|ram)|graphics\s*memory|gpu\s*memory)/gi,
  /(?:vram|video\s*memory|graphics\s*memory)\s*[:(]?\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*(gb|mb)/gi,
  /(?:video\s*card|graphics\s*card|gpu)\s+(?:must\s+(?:be|have)|with)\s+(?:at\s+least\s+)?(\d+(?:\.\d+)?)\s*(gb|mb)/gi,
];

/** The graphics memory `texts` ask for, in GB (the smallest named), or null. */
export function vramNeed(...texts) {
  const found = [];
  for (const text of texts) {
    for (const sentence of String(text ?? "").split(/[.;]\s/)) {
      if (BEYOND.test(sentence)) continue;
      for (const re of VRAM_RES) {
        for (const m of sentence.matchAll(re)) {
          const n = Number(m[1]);
          if (n > 0) found.push(m[2].toLowerCase() === "mb" ? n / 1024 : n);
        }
      }
    }
  }
  return found.length ? Math.min(...found) : null;
}

/**
 * The models a card's name lists: Linux names a chip by all the cards made
 * of it ("Radeon RX 470/480/570/570X/580/580X/590"), the words before the
 * first number carried over to the next ones.
 */
function modelsOf(name) {
  let lead = "";
  return String(name)
    .split("/")
    .map((part) => {
      if (/^\s*\d/.test(part)) return `${lead}${part.trim()}`;
      // The words before this model's number ("Radeon RX " of "Radeon RX 5600 OEM") go on to the next.
      lead = /^(.*\D)?\d+\D*$/.exec(part)?.[1] ?? lead;
      return part;
    });
}

/**
 * The fastest card of `gpus` (`system.hardware`'s) that this extension
 * knows: `{ name, score, top, vramGB, integrated }`, or null. `score` is the
 * weakest model its name may be and `top` the strongest (the same for a
 * name that says one model). A processor's name that says its graphics
 * ("Ryzen 7 7840U w/ Radeon 780M Graphics") stands for a card named only
 * "Radeon Graphics".
 */
export function bestGpu(gpus, cpuName = "") {
  let best = null;
  const consider = (name, specs, told) => {
    const weakest = specs.reduce((a, b) => (b.score < a.score ? b : a));
    const top = Math.max(...specs.map((s) => s.score));
    // An integrated card's own memory is what the firmware set aside: it uses the system's.
    const vramGB = weakest.integrated ? 0 : told >= 0.25 ? told : weakest.vramGB;
    if (!best || top > best.top) best = { name, score: weakest.score, top, vramGB, integrated: weakest.integrated };
  };
  for (const g of Array.isArray(gpus) ? gpus : []) {
    const name = String(g?.name ?? "");
    const found = modelsOf(name)
      .map((model) => gpusIn(`${g?.vendor ?? ""} ${model}`).find((c) => gpuSpec(c)))
      .filter(Boolean);
    if (found.length) consider(found[0].label ?? name, found.map(gpuSpec), Number(g?.vramBytes) > 0 ? Number(g.vramBytes) / 2 ** 30 : 0);
  }
  if (!best) {
    const inCpu = gpusIn(cpuName).find((c) => gpuSpec(c)?.integrated);
    const said = inCpu ? /\b(radeon[\w ]*?graphics|radeon \d{3}m|vega \d+)\b/i.exec(String(cpuName)) : null;
    if (inCpu) consider(said ? said[1] : "Integrated graphics", [gpuSpec(inCpu)], 0);
  }
  return best;
}

// ------------------------------------------------------------ processors

/** Single-thread speed of Intel's Core generations (1st: Nehalem ... 14th). */
const INTEL_ST = [52, 52, 62, 67, 73, 74, 82, 88, 92, 95, 100, 112, 128, 138, 142];

/** Threads of an Intel Core, by generation, tier and suffix. */
function intelThreads(gen, tier, model, suffix) {
  if (/^[uy]|^g\d/.test(suffix)) return gen <= 7 ? 4 : gen <= 11 ? 8 : tier === 3 ? 8 : 12;
  if (gen <= 7) return tier <= 5 ? 4 : 8;
  if (gen === 8) return { 3: 4, 5: 6, 7: 12, 9: 12 }[tier];
  if (gen === 9) return { 3: 4, 5: 6, 7: 8, 9: 16 }[tier];
  if (gen <= 11) return { 3: 8, 5: 12, 7: 16, 9: gen === 10 ? 20 : 16 }[tier];
  const upper = Number(model.slice(2, 3)) >= 5;
  if (gen === 12) return { 3: 8, 5: upper ? 16 : 12, 7: 20, 9: 24 }[tier];
  return { 3: 8, 5: upper ? 20 : 16, 7: model.startsWith("147") ? 28 : 24, 9: 32 }[tier];
}

/** Single-thread speed of AMD's Ryzen by the model's first digit. */
const ZEN_ST = { 1: 72, 2: 77, 3: 95, 4: 95, 5: 115, 6: 118, 7: 135, 8: 132, 9: 150 };

function ryzen(tier, model, suffix) {
  const series = Number(model[0]);
  const apu = /^(g|ge|u|h|hs|hx)$/.test(suffix);
  let st = ZEN_ST[series] ?? 72;
  // Laptops' and APUs' chips are a generation behind their number.
  if (apu && series === 2) st = 72;
  if (apu && series === 3) st = 77;
  if (suffix === "u" && (series === 5 || series === 7)) st = series === 5 ? 100 : 115;
  if (suffix === "u") st *= 0.88;
  if (suffix === "x3d") st *= 1.12;
  let threads;
  if (tier === 3) threads = series <= 2 || (series === 3 && apu) ? 4 : 8;
  else if (tier === 5) threads = /^(1400|1500|2400|3400)$/.test(model) ? 8 : 12;
  else if (tier === 7) threads = 16;
  else threads = /^(h|hs|hx)$/.test(suffix) ? 16 : model.slice(1, 3) === "95" ? 32 : 24;
  return { st, threads };
}

function cpuText(text) {
  const t = String(text ?? "")
    .toLowerCase()
    .replace(/[®™]|\((?:r|tm)\)/g, " ")
    .replace(/[^a-z0-9.+]+/g, " ")
    .replace(/\s+/g, " ");
  return ` ${t} `;
}

/**
 * The processors named in `text`: `[{ st, threads, at }]`, `st` the speed
 * of one thread and `threads` the ones it runs at once.
 */
export function cpusIn(text) {
  const t = cpuText(text);
  const out = [];
  const add = (m, st, threads) => out.push({ at: m.index, st, threads });

  for (const m of t.matchAll(/\bi([3579]) ?(\d{3,5})([a-z]{0,2}\d?)\b/g)) {
    const tier = Number(m[1]);
    const model = m[2];
    const suffix = m[3];
    const gen = model.length === 3 ? 1 : model.length === 5 || model[0] === "1" ? Number(model.slice(0, 2)) : Number(model[0]);
    if (!(gen >= 1 && gen <= 14)) continue;
    let st = INTEL_ST[gen];
    if (/^k/.test(suffix)) st *= 1.05;
    if (/^[uy]|^g\d/.test(suffix)) st *= 0.85;
    if (suffix === "t") st *= 0.9;
    add(m, st, intelThreads(gen, tier, model, suffix));
  }
  // "Core i5 @ 3.3 GHz": a Core i5 of the oldest kind still sold as one.
  for (const m of t.matchAll(/\b(?:core )?i([3579])\b(?! ?\d{3})/g)) {
    const tier = Number(m[1]);
    add(m, INTEL_ST[2], tier === 3 ? 4 : tier === 5 ? 4 : 8);
  }
  for (const m of t.matchAll(/\bultra ([579]) (\d{3})([a-z]{0,2})\b/g)) {
    const tier = Number(m[1]);
    const lunar = m[3] === "v";
    const st = m[2][0] === "1" ? 115 : lunar ? 120 : /^h/.test(m[3]) ? 130 : 145;
    add(m, st, lunar ? 8 : { 5: 14, 7: 16, 9: 22 }[tier]);
  }
  for (const m of t.matchAll(/\b(?:ryzen |r)([3579]) (?:pro )?(\d{4})(x3d|xt|x|ge|g|u|hs|hx|h|f|e)?\b/g)) {
    const { st, threads } = ryzen(Number(m[1]), m[2], m[3] ?? "");
    add(m, st, threads);
  }
  for (const m of t.matchAll(/\bryzen ai (?:max\+? |max )?(?:pro )?([3579]) (?:hx )?(\d{3})\b/g)) {
    add(m, 145, { 3: 8, 5: 12, 7: 16, 9: 24 }[Number(m[1])]);
  }
  for (const m of t.matchAll(/\bryzen ([3579])\b(?! (?:pro )?\d{4})/g)) {
    const tier = Number(m[1]);
    add(m, ZEN_ST[1], tier === 3 ? 4 : tier === 5 ? 8 : 16);
  }
  for (const m of t.matchAll(/\bfx ?(\d{4})\b/g)) {
    const [st, cores] = { 4: [48, 4], 6: [50, 6], 8: [53, 8], 9: [60, 8] }[m[1][0]] ?? [48, 4];
    // Two of its cores share one unit: worth less than two real ones.
    add(m, st, cores * 0.8);
  }
  for (const m of t.matchAll(/\bphenom(?: ii)?(?: x([2346]))?\b/g)) add(m, 40, Number(m[1] ?? 4));
  for (const m of t.matchAll(/\bathlon(?: ii)? x([234])\b/g)) add(m, 36, Number(m[1]));
  for (const m of t.matchAll(/\bathlon (?:silver |gold )?(\d{3,4})(ge|g|u)?\b/g)) add(m, 70, 4);
  for (const m of t.matchAll(/\b(?:athlon 64 x2|amd64 ?x2)\b/g)) add(m, 25, 2);
  for (const m of t.matchAll(/\bcore 2 (duo|quad|extreme)\b/g)) add(m, m[1] === "duo" ? 33 : 35, m[1] === "duo" ? 2 : 4);
  for (const m of t.matchAll(/\bpentium (?:gold |silver )?g?(\d)\d{3}\b/g)) {
    const [st, threads] = { 3: [66, 2], 4: [74, 4], 5: [83, 4], 6: [90, 4], 7: [115, 4] }[m[1]] ?? [60, 2];
    add(m, st, threads);
  }
  for (const m of t.matchAll(/\b(?:pentium 4|p4)\b/g)) add(m, 16, 2);
  for (const m of t.matchAll(/\bceleron\b/g)) add(m, 40, 2);
  for (const m of t.matchAll(/\bcustom apu 0(?:405|932)\b/g)) add(m, 85, 8);
  out.sort((a, b) => a.at - b.at);
  return out;
}

const CORE_WORDS = { single: 1, dual: 2, triple: 3, quad: 4, hexa: 6, six: 6, octa: 8, eight: 8 };

/** A processor asked for by its speed only ("Dual Core 2.4 GHz"): `{ st, threads }` or null. */
function genericCpu(text) {
  const t = cpuText(text);
  const word = /\b(single|dual|triple|quad|hexa|six|octa|eight) ?core/.exec(t);
  const count = /\b(\d{1,2}) (?:hardware )?(?:cpu )?(?:cores?|threads)\b/.exec(t);
  const ghz = /\b(\d(?:\.\d+)?) ?ghz\b/.exec(t);
  if (!word && !count && !ghz) return null;
  const threads = word ? CORE_WORDS[word[1]] : count ? Number(count[1]) : 1;
  // A core of the Core 2's time runs about 14 points a gigahertz.
  const st = ghz ? Math.min(60, Number(ghz[1]) * 14) : 40;
  return { st, threads };
}

/** How fast a processor is for games: one thread's speed, and up to 12 threads. */
export function cpuIndex(st, threads) {
  return st * Math.sqrt(Math.max(1, Math.min(threads, 12)));
}

/** The weakest processor `text` asks for, as an index, or null. */
export function cpuNeed(text) {
  const named = cpusIn(text);
  if (named.length) return Math.min(...named.map((c) => cpuIndex(c.st, c.threads)));
  const g = genericCpu(text);
  return g ? cpuIndex(g.st, g.threads) : null;
}

/** This computer's processor as an index (its real thread count), or null when unknown. */
export function cpuScore(cpu) {
  const first = cpusIn(cpu?.name ?? "")[0];
  if (!first) return null;
  const threads = Number(cpu?.threads) > 0 ? Number(cpu.threads) : first.threads;
  return cpuIndex(first.st, threads);
}

// ------------------------------------------------------------ memory

/** The memory `text` asks for, in GB ("8 GB RAM", "512 MB"), or null. */
export function memoryNeed(text) {
  const m = /(\d+(?:\.\d+)?)\s*(gb|mb|g)\b/i.exec(String(text ?? ""));
  if (!m) return null;
  const n = Number(m[1]);
  return m[2].toLowerCase() === "mb" ? n / 1024 : n;
}

const SIZES = [1, 2, 3, 4, 6, 8, 12, 16, 20, 24, 32, 48, 64, 96, 128, 192, 256, 512];

/**
 * The memory installed, in GB, from what the system can use (a little less:
 * the firmware and integrated graphics keep a part), or null.
 */
export function installedMemory(bytes) {
  const gb = Number(bytes) / 2 ** 30;
  if (!(gb > 0)) return null;
  return SIZES.find((s) => s >= gb * 0.97) ?? Math.round(gb);
}
