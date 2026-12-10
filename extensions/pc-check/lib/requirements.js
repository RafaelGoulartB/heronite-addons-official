// A game's system requirements as Steam's store gives them: blocks of HTML
// ("<strong>Processor:</strong> Intel Core i5-4590<br>...") turned into
// rows of a label and a value, for the page and for the comparison.

/** Of a block of HTML, what is read (a block is rarely over 3,000 characters). */
const RAW_CHARS = 8000;
/** The longest value shown (a long "Additional notes" is cut). */
const VALUE_CHARS = 600;

/**
 * What Heronite refuses in a frame: control and invisible characters, and
 * half an emoji (a lone surrogate).
 */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu;

/** The labels Steam's pages use, by what they are about. */
const LABELS = [
  [/^(os|operating system|system)$/i, "os", "OS"],
  [/^(processor|cpu)$/i, "cpu", "Processor"],
  [/^(memory|ram|system memory)$/i, "memory", "Memory"],
  [/^(graphics|video card|video|graphics card|gpu|video memory)$/i, "gpu", "Graphics"],
  [/^directx$/i, "directx", "DirectX"],
  [/^(storage|hard drive|hard disk|hard disk space|hard drive space|disk space|hdd space|free disk space)$/i, "storage", "Storage"],
  [/^network$/i, "network", "Network"],
  [/^(sound card|sound|audio)$/i, "sound", "Sound"],
  [/^vr support$/i, "vr", "VR"],
  [/^(additional notes|notes|other requirements|additional|note)$/i, "notes", "Notes"],
];

/** A block's own heading, or a platform's name, which say nothing by themselves. */
const HEADING = /^(minimum|recommended|required|minimum required|recommended requirements|minimum requirements|windows|linux|steamos \+ linux|macos|mac os x|mac)\s*:?$/i;

/** `text` with Steam's HTML entities read. */
function decode(text) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", reg: "®", trade: "™", copy: "©" };
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,6});/gi, (all, e) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      // A surrogate or a number past Unicode is no character.
      if (!(code > 0 && code <= 0x10ffff) || (code >= 0xd800 && code <= 0xdfff)) return " ";
      return String.fromCodePoint(code);
    }
    return named[e.toLowerCase()] ?? all;
  });
}

/** A line as shown: one line, no invisible characters, no trademark marks. */
export function tidy(text) {
  return String(text ?? "")
    .replace(INVISIBLE, " ")
    .replace(/[®™]|\((?:r|tm)\)/gi, "")
    .replace(/[  -   　]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,;:!?)])/g, "$1")
    .replace(/\( /g, "(")
    .trim();
}

/** `text` in at most `max` characters, cut between them (never in an emoji). */
export function clip(text, max) {
  const cs = Array.from(text);
  return cs.length > max ? `${cs.slice(0, max - 1).join("").trimEnd()}…` : text;
}

/**
 * The rows of one block: `{ key, label, value }`, `key` being what the row
 * is about (`cpu`, `gpu`, `memory`, ... or `other`), and the lines that
 * have no label ("Requires a 64-bit processor and operating system") as
 * `{ key: "line", label: "", value }`.
 */
export function parseBlock(html) {
  if (typeof html !== "string" || html.length === 0) return [];
  const text = decode(
    html
      .slice(0, RAW_CHARS)
      .replace(/<br\s*\/?>|<\/li>|<li[^>]*>|<\/?(?:ul|ol|p|div|h[1-6])[^>]*>/gi, "\n")
      .replace(/<[^>]*>/g, ""),
  );
  const rows = [];
  for (const raw of text.split("\n")) {
    const line = tidy(raw);
    if (!line || HEADING.test(line)) continue;
    const m = /^([^:]{1,32}?)\s*\*?\s*:\s*(.*)$/.exec(line);
    const label = m ? m[1].replace(/\*+$/, "").trim() : "";
    if (m && /^[\p{L}][\p{L} \-/&+.]*$/u.test(label) && label.split(" ").length <= 4) {
      const value = m[2].trim();
      // "Additional Notes:" with nothing after it.
      if (!value) continue;
      const known = LABELS.find(([re]) => re.test(label));
      rows.push({
        key: known ? known[1] : "other",
        label: known ? known[2] : clip(label, 40),
        value: clip(value, VALUE_CHARS),
      });
    } else {
      rows.push({ key: "line", label: "", value: clip(line, VALUE_CHARS) });
    }
  }
  return rows;
}

/** `{ minimum, recommended }` of one platform's requirements (each a list of rows). */
function platform(raw) {
  // Steam gives `[]` for a platform with no requirements.
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const minimum = parseBlock(raw.minimum);
  const recommended = parseBlock(raw.recommended);
  return minimum.length || recommended.length ? { minimum, recommended } : null;
}

/**
 * Steam's answer to `appdetails` as `{ name, pc, linux }` (each platform
 * `null` when it has no requirements), `{ none: true }` when Steam has no
 * page for the app, or `null` when it could not be read.
 */
export function fromSteam(appId, status, body) {
  if (status !== 200) return null;
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  const entry = data && typeof data === "object" ? data[String(appId)] : null;
  if (!entry || typeof entry !== "object") return null;
  if (entry.success !== true || !entry.data || typeof entry.data !== "object") return { none: true };
  const d = entry.data;
  return {
    name: clip(tidy(d.name ?? ""), 110),
    pc: platform(d.pc_requirements),
    linux: platform(d.linux_requirements),
  };
}

/** The first row of `rows` about `key`, or null. */
export function rowOf(rows, key) {
  return (rows ?? []).find((r) => r.key === key) ?? null;
}
