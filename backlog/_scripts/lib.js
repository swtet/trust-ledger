"use strict";

const fs = require("fs");
const path = require("path");

/**
 * Backlog module id (e.g. lyo). Override with env BACKLOG_MODULE or --module <id>.
 * Layout: backlog/<module>/00-inbox …
 */
function getBacklogModule() {
  const env = process.env.BACKLOG_MODULE;
  if (env && String(env).trim()) return String(env).trim();
  const argv = process.argv;
  const idx = argv.indexOf("--module");
  if (idx >= 0 && argv[idx + 1]) return String(argv[idx + 1]).trim();
  return "trustledger";
}

const BACKLOG_MODULE = getBacklogModule();
const BACKLOG_DIR = path.join(process.cwd(), "backlog", BACKLOG_MODULE);
const META_DIR = path.join(BACKLOG_DIR, "_meta");
const PILLARS_PATH = path.join(META_DIR, "pillars.json");

/** T-shirt effort: S | M | L | XL (XL typical for epics) */
const VALID_EFFORTS = ["S", "M", "L", "XL"];

/**
 * Load canonical pillar ids from backlog/lyo/_meta/pillars.json (under BACKLOG_DIR).
 * @returns {{ ids: Set<string>, pillars: Array<{id: string, label: string}> }}
 */
function loadPillars() {
  if (!fs.existsSync(PILLARS_PATH)) {
    return { ids: new Set(), pillars: [] };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(PILLARS_PATH, "utf8"));
    const list = Array.isArray(raw.pillars) ? raw.pillars : [];
    const ids = new Set();
    for (const p of list) {
      if (p && typeof p.id === "string") ids.add(p.id);
    }
    return { ids, pillars: list };
  } catch {
    return { ids: new Set(), pillars: [] };
  }
}

function isEpicType(fm) {
  return fm && fm.type === "epic";
}
const ITEM_FOLDERS = [
  "00-inbox",
  "01-design-refinement",
  "02-plan-ready",
  "03-in-progress",
  "04-done",
  "05-icebox",
];

/** type (YAML) → prefix for id */
const TYPE_PREFIX = {
  feature: "feat",
  bug: "bug",
  chore: "chore",
  spike: "spike",
  epic: "epic",
};

function getTypePrefix(type) {
  return TYPE_PREFIX[type] ?? null;
}

function getTypes() {
  return Object.keys(TYPE_PREFIX);
}

/**
 * Find all backlog item .md files under BACKLOG_DIR (e.g. backlog/lyo/) 00–05. Excludes README.md, _templates, _scripts.
 * Returns array of { dir, base, relPath } where relPath is e.g. "02-plan-ready/feat-027-shared-config-loader.md".
 */
function scanItems() {
  const items = [];
  function pushItems(dirName, relPrefix) {
    const dir = path.join(BACKLOG_DIR, relPrefix, dirName);
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const logicalDir = relPrefix ? `${relPrefix}/${dirName}` : dirName;
    for (const e of entries) {
      if (!e.isFile() || !e.name.endsWith(".md") || e.name === "README.md")
        continue;
      const relPath = path.join(logicalDir, e.name).replace(/\\/g, "/");
      items.push({ dir: logicalDir.replace(/\\/g, "/"), base: e.name, relPath });
    }
  }
  for (const dirName of ITEM_FOLDERS) {
    pushItems(dirName, "");
  }
  return items;
}

/**
 * Extract numeric part from id string or filename (e.g. feat-027 → 27, chore-017 → 17,
 * feat-027-shared-config-loader → 27).
 * Returns NaN if not matching pattern prefix-number.
 */
function parseId(id) {
  if (!id || typeof id !== "string") return NaN;
  const m = id.match(/^[a-z]+-(\d+)/i);
  return m ? parseInt(m[1], 10) : NaN;
}

/**
 * Return true if ref is a placeholder for an item not yet created (e.g. TBD:file-service-sdk).
 * Placeholders are not required to have an item file; replace with real id when item is created.
 */
function isPlaceholder(ref) {
  return typeof ref === "string" && ref.startsWith("TBD:");
}

/**
 * Basic YAML frontmatter parse. Expects --- ... --- at start of content.
 * Returns object with top-level keys (values as string or number or boolean or array).
 * Does not handle nested objects or quoted strings in full generality.
 */
function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  const raw = match[1];
  const out = {};
  let listKey = null;
  let listAcc = [];
  const flushList = () => {
    if (listKey !== null) {
      out[listKey] = listAcc;
      listKey = null;
      listAcc = [];
    }
  };
  for (const line of raw.split(/\r?\n/)) {
    const listItem = line.match(/^\s*-\s*(.+)$/);
    if (listItem) {
      const v = listItem[1].trim().replace(/^["']|["']$/g, "").replace(/#.*$/, "").trim();
      if (listKey !== null) {
        listAcc.push(v);
        continue;
      }
      flushList();
      out[line.trim()] = true; // standalone list item as key, value true (unused)
      continue;
    }
    const kv = line.match(/^([a-z_]+):\s*(.*)$/i);
    if (kv) {
      flushList();
      const key = kv[1].trim();
      let v = kv[2].trim();
      if (v === "true") out[key] = true;
      else if (v === "false") out[key] = false;
      else if (v.startsWith("[")) {
        listKey = key;
        listAcc = [];
        const inner = v.replace(/^\[|\]$/g, "").split(",").map((s) => s.trim().replace(/^["']|["']$/g, ""));
        if (inner.length === 1 && inner[0] === "") listAcc = [];
        else listAcc = inner.filter(Boolean);
      } else if (v.startsWith("-")) {
        listKey = key;
        listAcc = [v.replace(/^-\s*/, "").trim().replace(/#.*$/, "").trim()];
      } else if (v === "" || v === "[]") {
        listKey = key;
        listAcc = [];
      } else {
        out[key] = v.replace(/^["']|["']$/g, "");
      }
      continue;
    }
    if (listKey !== null && /^\s+-\s+/.test(line)) {
      const v = line.replace(/^\s+-\s+/, "").trim().replace(/#.*$/, "").trim();
      listAcc.push(v);
    }
  }
  flushList();
  return out;
}

/**
 * Count unchecked Open Questions in body (lines matching "- [ ]" under ## Open Questions / Risks).
 */
function countOpenQuestions(content) {
  const match = content.match(/##\s+Open\s+Questions\s*\/\s*Risks\s*\r?\n([\s\S]*?)(?=\r?\n##\s+|$)/i);
  if (!match) return 0;
  const section = match[1];
  let count = 0;
  for (const line of section.split(/\r?\n/)) {
    if (/^\s*-\s*\[\s*\]\s/.test(line)) count++;
  }
  return count;
}

/**
 * Return true if body contains "## Agent Implementation Plan" section with content (beyond the header).
 */
function hasImplementationPlan(content) {
  const match = content.match(/##\s+Agent\s+Implementation\s+Plan\s*\r?\n([\s\S]*?)(?=\r?\n##\s+|$)/i);
  if (!match) return false;
  const body = match[1].trim();
  return body.length > 0 && !/^<!--\s*Populate only when/.test(body);
}

/** Folder name → expected status value in frontmatter */
const FOLDER_STATUS = {
  "00-inbox": "inbox",
  "01-design-refinement": "refinement-in-progress",
  "02-plan-ready": "plan-ready",
  "03-in-progress": "in-progress",
  "04-done": "done",
  "05-icebox": "icebox",
};

function getExpectedStatus(folderName) {
  const key = folderName.startsWith("lyo/") ? folderName.slice(4) : folderName;
  return FOLDER_STATUS[key];
}

module.exports = {
  BACKLOG_MODULE,
  getBacklogModule,
  BACKLOG_DIR,
  META_DIR,
  PILLARS_PATH,
  VALID_EFFORTS,
  loadPillars,
  isEpicType,
  ITEM_FOLDERS,
  TYPE_PREFIX,
  getTypePrefix,
  getTypes,
  scanItems,
  parseId,
  parseFrontmatter,
  isPlaceholder,
  countOpenQuestions,
  hasImplementationPlan,
  FOLDER_STATUS,
  getExpectedStatus,
};
