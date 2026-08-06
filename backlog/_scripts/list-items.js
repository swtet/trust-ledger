"use strict";

require("./apply-module-argv.js")();

const fs = require("fs");
const path = require("path");
const { success, failure, printJsonLine } = require("./contract.js");
const {
  BACKLOG_DIR,
  BACKLOG_MODULE,
  ITEM_FOLDERS,
  scanItems,
  parseFrontmatter,
  countOpenQuestions,
} = require("./lib.js");

const VALID_FORMATS = new Set(["tsv", "json"]);
const VALID_SORTS = new Set(["default", "refinement"]);
const PRIORITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 };
const DESIGN_STAGE_RANK = { elaborated: 0, "in-progress": 1, sketch: 2 };
const FOLDER_SET = new Set(ITEM_FOLDERS);

function usage() {
  return (
    "Usage: node backlog/lyo/_scripts/list-items.js " +
    "[--folder <name>|all] [--status <status>] [--sort refinement|default] " +
    "[--limit N] [--format tsv|json]"
  );
}

function parseArgs(argv) {
  const args = argv.slice(2).filter((a) => a !== "--");
  const opts = {
    folder: "all",
    status: "",
    sort: "default",
    limit: 20,
    format: "tsv",
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--folder" && args[i + 1]) {
      opts.folder = args[++i].trim();
      continue;
    }
    if (arg.startsWith("--folder=")) {
      opts.folder = arg.slice("--folder=".length).trim();
      continue;
    }
    if (arg === "--status" && args[i + 1]) {
      opts.status = args[++i].trim();
      continue;
    }
    if (arg.startsWith("--status=")) {
      opts.status = arg.slice("--status=".length).trim();
      continue;
    }
    if (arg === "--sort" && args[i + 1]) {
      opts.sort = args[++i].trim();
      continue;
    }
    if (arg.startsWith("--sort=")) {
      opts.sort = arg.slice("--sort=".length).trim();
      continue;
    }
    if (arg === "--limit" && args[i + 1]) {
      opts.limit = Number.parseInt(args[++i], 10);
      continue;
    }
    if (arg.startsWith("--limit=")) {
      opts.limit = Number.parseInt(arg.slice("--limit=".length), 10);
      continue;
    }
    if (arg === "--format" && args[i + 1]) {
      opts.format = args[++i].trim();
      continue;
    }
    if (arg.startsWith("--format=")) {
      opts.format = arg.slice("--format=".length).trim();
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  if (opts.folder !== "all" && !FOLDER_SET.has(opts.folder)) {
    throw new Error(`Invalid --folder "${opts.folder}". Use all or one of: ${ITEM_FOLDERS.join(", ")}`);
  }
  if (!VALID_SORTS.has(opts.sort)) {
    throw new Error(`Invalid --sort "${opts.sort}". Use one of: ${Array.from(VALID_SORTS).join(", ")}`);
  }
  if (!Number.isFinite(opts.limit) || opts.limit <= 0) {
    throw new Error(`Invalid --limit "${opts.limit}". Must be a positive integer.`);
  }
  if (!VALID_FORMATS.has(opts.format)) {
    throw new Error(`Invalid --format "${opts.format}". Use one of: ${Array.from(VALID_FORMATS).join(", ")}`);
  }
  return opts;
}

function readOrderMap(folder) {
  const orderPath = path.join(BACKLOG_DIR, folder, ".order");
  if (!fs.existsSync(orderPath)) return new Map();
  const lines = fs
    .readFileSync(orderPath, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const map = new Map();
  for (let i = 0; i < lines.length; i++) {
    if (!map.has(lines[i])) map.set(lines[i], i);
  }
  return map;
}

function folderRank(folder) {
  const idx = ITEM_FOLDERS.indexOf(folder);
  return idx === -1 ? 999 : idx;
}

function priRank(priority) {
  return PRIORITY_RANK[String(priority)] ?? 99;
}

function stageRank(stage) {
  return DESIGN_STAGE_RANK[String(stage)] ?? 99;
}

function listRecords() {
  const raw = scanItems();
  return raw.map(({ dir, relPath }) => {
    const fullPath = path.join(BACKLOG_DIR, relPath);
    const content = fs.readFileSync(fullPath, "utf8");
    const fm = parseFrontmatter(content);
    return {
      id: fm.id || path.basename(relPath, ".md"),
      title: fm.title || "",
      priority: fm.priority || "",
      status: fm.status || "",
      open_questions: countOpenQuestions(content),
      design_stage: fm.design_stage || "",
      path: `backlog/${BACKLOG_MODULE}/${relPath.replace(/\\/g, "/")}`,
      folder: dir,
      last_updated: fm.last_updated || "",
    };
  });
}

function compareDefault(a, b, orderByFolder) {
  const fd = folderRank(a.folder) - folderRank(b.folder);
  if (fd !== 0) return fd;
  const oa = orderByFolder.get(a.folder)?.get(a.id);
  const ob = orderByFolder.get(b.folder)?.get(b.id);
  if (typeof oa === "number" && typeof ob === "number" && oa !== ob) return oa - ob;
  if (typeof oa === "number" && typeof ob !== "number") return -1;
  if (typeof oa !== "number" && typeof ob === "number") return 1;
  return String(a.id).localeCompare(String(b.id));
}

function compareRefinement(a, b) {
  const pa = priRank(a.priority);
  const pb = priRank(b.priority);
  if (pa !== pb) return pa - pb;
  if (a.open_questions !== b.open_questions) return a.open_questions - b.open_questions;
  const sa = stageRank(a.design_stage);
  const sb = stageRank(b.design_stage);
  if (sa !== sb) return sa - sb;
  const da = new Date(a.last_updated).getTime();
  const db = new Date(b.last_updated).getTime();
  const ta = Number.isNaN(da) ? 0 : da;
  const tb = Number.isNaN(db) ? 0 : db;
  if (ta !== tb) return tb - ta;
  return String(a.id).localeCompare(String(b.id));
}

function toTsv(rows) {
  const header = ["id", "title", "priority", "status", "open_questions", "design_stage", "path"].join("\t");
  const lines = [header];
  for (const row of rows) {
    lines.push([
      row.id,
      String(row.title).replace(/\t/g, " ").replace(/\r?\n/g, " ").trim(),
      row.priority,
      row.status,
      String(row.open_questions),
      row.design_stage,
      row.path,
    ].join("\t"));
  }
  return lines.join("\n");
}

function main() {
  try {
    const opts = parseArgs(process.argv);
    const all = listRecords();
    const orderByFolder = new Map(ITEM_FOLDERS.map((folder) => [folder, readOrderMap(folder)]));

    let rows = all.filter((row) => {
      if (opts.folder !== "all" && row.folder !== opts.folder) return false;
      if (opts.status && row.status !== opts.status) return false;
      return true;
    });

    if (opts.sort === "refinement") {
      rows = rows.filter((row) => row.folder === "01-design-refinement");
      rows.sort(compareRefinement);
    } else {
      rows.sort((a, b) => compareDefault(a, b, orderByFolder));
    }

    const limited = rows.slice(0, opts.limit).map((row) => ({
      id: row.id,
      title: row.title,
      priority: row.priority,
      status: row.status,
      open_questions: row.open_questions,
      design_stage: row.design_stage,
      path: row.path,
    }));

    const payload = {
      format: opts.format,
      total: rows.length,
      returned: limited.length,
      rows: limited,
    };
    if (opts.format === "tsv") {
      payload.tsv = toTsv(limited);
    }
    printJsonLine(success("list-items", payload));
  } catch (err) {
    process.stderr.write(`${err.message}\n${usage()}\n`);
    printJsonLine(
      failure("list-items", "LIST_ITEMS_FAILED", err.message, { usage: usage() }),
    );
    process.exit(1);
  }
}

main();
