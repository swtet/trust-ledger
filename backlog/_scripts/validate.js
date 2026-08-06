"use strict";

require("./apply-module-argv.js")();

const fs = require("fs");
const path = require("path");
const { success, failure, printJsonLine } = require("./contract.js");
const {
  BACKLOG_DIR,
  ITEM_FOLDERS,
  scanItems,
  parseId,
  parseFrontmatter,
  isPlaceholder,
  countOpenQuestions,
  hasImplementationPlan,
  getExpectedStatus,
  FOLDER_STATUS,
  VALID_EFFORTS,
  loadPillars,
  isEpicType,
} = require("./lib.js");

const REGISTRY_PATH = path.join(BACKLOG_DIR, "_scripts", "registry.json");
const STALE_DAYS = 30;

function pushFinding(findings, check, severity, pathVal, message) {
  findings.push({ check, severity, path: pathVal, message });
}

function readRegistry() {
  if (!fs.existsSync(REGISTRY_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8"));
  } catch {
    return null;
  }
}

function writeRegistry(obj) {
  fs.writeFileSync(REGISTRY_PATH, JSON.stringify(obj, null, 2) + "\n", "utf8");
}

function computeMaxIdFromScan() {
  const items = scanItems();
  let maxNum = 0;
  for (const { base } of items) {
    const num = parseId(base.replace(/\.md$/, ""));
    if (!Number.isNaN(num) && num > maxNum) maxNum = num;
  }
  return maxNum;
}

function parseOrderFile(relDir) {
  const orderPath = path.join(BACKLOG_DIR, relDir, ".order");
  if (!fs.existsSync(orderPath)) return { path: orderPath, lines: [], exists: false };
  const content = fs.readFileSync(orderPath, "utf8");
  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return { path: orderPath, lines, exists: true };
}

function daysAgo(dateStr) {
  if (!dateStr) return Infinity;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return Infinity;
  const now = new Date();
  return Math.floor((now - d) / (24 * 60 * 60 * 1000));
}

function runValidate(fix) {
  const findings = [];
  const emit = (check, severity, pathVal, message) => pushFinding(findings, check, severity, pathVal, message);

  const { ids: pillarIds } = loadPillars();
  if (pillarIds.size === 0) {
    emit("pm-fields", "warning", "_meta/pillars.json", "Missing or empty pillars.json — effort/pillar checks skipped");
  }

  const items = scanItems();
  const byId = new Map(); // id -> { dir, relPath, content, fm }
  const byDir = new Map(); // dir -> [ { id, relPath, content, fm } ]

  for (const { dir, relPath } of items) {
    const fullPath = path.join(BACKLOG_DIR, relPath);
    const content = fs.readFileSync(fullPath, "utf8");
    const fm = parseFrontmatter(content);
    const id = fm.id || path.basename(relPath, ".md");
    const rec = { dir, relPath, content, fm, id };
    byId.set(id, rec);
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir).push(rec);
  }

  let hasError = false;

  // --- Registry consistency ---
  const maxFromScan = computeMaxIdFromScan();
  const expectedNext = maxFromScan + 1;
  const reg = readRegistry();
  if (reg && typeof reg.next === "number" && reg.next < expectedNext) {
    emit("registry", "error", REGISTRY_PATH, `Registry next=${reg.next} but max(id)+1=${expectedNext}`);
    hasError = true;
    if (fix) {
      reg.next = expectedNext;
      writeRegistry(reg);
      emit("registry", "fixed", REGISTRY_PATH, `Set next=${expectedNext}`);
    }
  }

  // --- effort + pillar (PM reports) — warning until backfill complete ---
  if (pillarIds.size > 0) {
    for (const rec of byId.values()) {
      const effort = rec.fm.effort;
      if (isEpicType(rec.fm)) {
        if (effort !== undefined && effort !== "" && !VALID_EFFORTS.includes(String(effort))) {
          emit("pm-fields", "warning", rec.relPath, `Invalid effort "${effort}" for epic (use S|M|L|XL or omit)`);
        }
      } else {
        if (effort === undefined || effort === "") {
          emit("pm-fields", "warning", rec.relPath, "Missing effort (S|M|L|XL) — set during grooming");
        } else if (!VALID_EFFORTS.includes(String(effort))) {
          emit("pm-fields", "warning", rec.relPath, `Invalid effort "${effort}" (expected S|M|L|XL)`);
        }
      }
      const pillar = rec.fm.pillar;
      if (pillar === undefined || pillar === "") {
        emit("pm-fields", "warning", rec.relPath, "Missing pillar — set id from backlog/lyo/_meta/pillars.json");
      } else if (!pillarIds.has(String(pillar))) {
        emit("pm-fields", "warning", rec.relPath, `Unknown pillar "${pillar}" — not in _meta/pillars.json`);
      }
    }
  }

  // --- Folder vs status ---
  for (const rec of byId.values()) {
    const expected = getExpectedStatus(rec.dir);
    const status = rec.fm.status;
    if (expected && status !== expected) {
      emit("folder-status", "error", rec.relPath, `Folder ${rec.dir} expects status "${expected}" but got "${status}"`);
      hasError = true;
    }
  }

  // --- Promotion candidates (01 with 0 open questions or ready-for-plan) ---
  const in01 = byDir.get("01-design-refinement") || [];
  for (const rec of in01) {
    const open = countOpenQuestions(rec.content);
    const stage = rec.fm.design_stage;
    if (open === 0 || stage === "ready-for-plan") {
      emit("promotion-candidate", "warning", rec.relPath, `0 open questions or design_stage=ready-for-plan`);
    }
  }

  // --- Missing plans in 02-plan-ready ---
  const in02 = byDir.get("02-plan-ready") || [];
  for (const rec of in02) {
    if (!hasImplementationPlan(rec.content)) {
      emit("missing-plan", "error", rec.relPath, "Item in 02-plan-ready has no Agent Implementation Plan");
      hasError = true;
    }
  }

  // --- Blocked items ---
  for (const rec of byId.values()) {
    const b = rec.fm.blocked;
    if (b && b !== false && b !== "false") {
      emit("blocked", "warning", rec.relPath, String(b));
    }
  }

  // --- Stale (01 or 03, last_updated > 30d) ---
  for (const rec of byId.values()) {
    const dirKey = rec.dir.startsWith("lyo/") ? rec.dir.slice(4) : rec.dir;
    if (dirKey !== "01-design-refinement" && dirKey !== "03-in-progress") continue;
    const days = daysAgo(rec.fm.last_updated);
    if (days > STALE_DAYS) {
      emit("stale", "warning", rec.relPath, `last_updated ${rec.fm.last_updated} (${days} days ago)`);
    }
  }

  // --- Duplicate IDs ---
  const idToPaths = new Map();
  for (const rec of byId.values()) {
    const id = rec.id;
    if (!idToPaths.has(id)) idToPaths.set(id, []);
    idToPaths.get(id).push(rec.relPath);
  }
  for (const [id, paths] of idToPaths) {
    if (paths.length > 1) {
      emit("duplicate-id", "error", paths.join("; "), `Duplicate id ${id}`);
      hasError = true;
    }
  }

  // --- Epic integrity: phases exist (or are placeholders); parent exists ---
  for (const rec of byId.values()) {
    const phases = rec.fm.phases;
    if (Array.isArray(phases)) {
      for (const phaseId of phases) {
        if (isPlaceholder(phaseId)) {
          emit("placeholder", "info", rec.relPath, `Placeholder ${phaseId} — replace with id when item is created`);
          continue;
        }
        if (
          typeof phaseId === "string" &&
          (phaseId.startsWith("implemented:") || phaseId.startsWith("pending:"))
        ) {
          emit(
            "epic-phase-marker",
            "info",
            rec.relPath,
            `Phase marker ${phaseId} — not a backlog id; tracked in epic only`,
          );
          continue;
        }
        if (!byId.has(phaseId)) {
          emit("epic-integrity", "error", rec.relPath, `Phase ${phaseId} listed but no item file found`);
          hasError = true;
        }
      }
    }
    const parent = rec.fm.parent;
    if (parent && !isPlaceholder(parent)) {
      const parentRec = byId.get(parent);
      if (!parentRec) {
        emit("epic-integrity", "error", rec.relPath, `Parent ${parent} not found`);
        hasError = true;
      } else if (Array.isArray(parentRec.fm.phases) && !parentRec.fm.phases.includes(rec.id)) {
        emit("epic-integrity", "error", rec.relPath, `Parent ${parent} does not list phase ${rec.id}`);
        hasError = true;
      }
    }
  }

  // --- Structured refs: blocked_by, depends_on, prerequisite_for — ids must exist or be placeholders ---
  const REF_KEYS = ["blocked_by", "depends_on", "prerequisite_for"];
  for (const rec of byId.values()) {
    for (const key of REF_KEYS) {
      const refs = rec.fm[key];
      if (!Array.isArray(refs)) continue;
      for (const ref of refs) {
        const id = typeof ref === "string" ? ref.trim() : String(ref);
        if (!id) continue;
        if (isPlaceholder(id)) {
          emit("placeholder", "info", rec.relPath, `Placeholder ${id} in ${key} — replace with id when item is created`);
          continue;
        }
        if (!byId.has(id)) {
          emit("ref-integrity", "error", rec.relPath, `${key} references ${id} but no item file found`);
          hasError = true;
        }
      }
    }
  }

  // --- .order integrity (top-level backlog + module e.g. backlog/lyo/) ---
  const orderRelDirs = [];
  for (const dirName of ITEM_FOLDERS) {
    orderRelDirs.push(dirName);
  }
  for (const dirName of ITEM_FOLDERS) {
    orderRelDirs.push(path.join("lyo", dirName));
  }
  for (const relDir of orderRelDirs) {
    const { path: orderPath, lines, exists } = parseOrderFile(relDir);
    if (!exists || lines.length === 0) continue;

    const validLines = [];
    let invalid = false;
    for (const line of lines) {
      const id = line.trim();
      if (!id) continue;
      const rec = byId.get(id);
      if (!rec) {
        emit("order-integrity", "error", `${relDir}/.order`, `ID ${id} in .order but no item file`);
        hasError = true;
        invalid = true;
      } else if (rec.dir !== relDir.replace(/\\/g, "/")) {
        emit("order-integrity", "error", `${relDir}/.order`, `ID ${id} in .order but item is in ${rec.dir}`);
        hasError = true;
        invalid = true;
      } else {
        validLines.push(id);
      }
    }

    if (fix && invalid) {
      const newContent = validLines.length ? validLines.join("\n") + "\n" : "\n";
      fs.writeFileSync(orderPath, newContent, "utf8");
      emit("order-integrity", "fixed", orderPath, `Removed invalid entries, ${validLines.length} remaining`);
    }
  }

  return { hasError, findings };
}

function main() {
  try {
    const fix = process.argv.includes("--fix");
    const { hasError, findings } = runValidate(fix);
    printJsonLine(
      success("validate", { findings, hasError, fix }),
    );
    process.exit(hasError ? 1 : 0);
  } catch (err) {
    const msg = `validate failed: ${err.message}`;
    process.stderr.write(msg + "\n");
    printJsonLine(failure("validate", "VALIDATE_FAILED", msg));
    process.exit(1);
  }
}

main();
