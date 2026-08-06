"use strict";

require("./apply-module-argv.js")();

/**
 * Deterministic PM views from backlog frontmatter (effort, pillar, priority, status).
 * Run from repo root: node backlog/lyo/_scripts/pm-report.js <subcommand> [--format md] [--stale-days N]
 *
 * Subcommands: quick-wins | roadmap | epic-progress | blockers | stale | distribution | weekly | threads | dependencies | summary
 * --format md writes markdown under backlog/lyo/_reports/<subcommand>.md and prints JSON with path.
 * --recent-commits N (default 20) controls how far back in git log to scan for story IDs.
 */

const fs = require("fs");
const { spawnSync } = require("child_process");
const path = require("path");
const { success, failure, printJsonLine } = require("./contract.js");
const {
  BACKLOG_DIR,
  scanItems,
  parseFrontmatter,
  countOpenQuestions,
  isPlaceholder,
  loadPillars,
  VALID_EFFORTS,
} = require("./lib.js");

const REPORTS_DIR = path.join(BACKLOG_DIR, "_reports");
const PRI_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };

const ACTIVE_FOR_ROADMAP = new Set([
  "00-inbox",
  "01-design-refinement",
  "02-plan-ready",
  "03-in-progress",
  "05-icebox",
]);

function readOrderLines(dirName) {
  const orderPath = path.join(BACKLOG_DIR, dirName, ".order");
  if (!fs.existsSync(orderPath)) return [];
  return fs
    .readFileSync(orderPath, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function loadAllRecords() {
  const items = scanItems();
  const byId = new Map();
  const list = [];
  for (const { dir, relPath } of items) {
    const fullPath = path.join(BACKLOG_DIR, relPath);
    const content = fs.readFileSync(fullPath, "utf8");
    const fm = parseFrontmatter(content);
    const id = fm.id || path.basename(relPath, ".md");
    const rec = { dir, relPath, content, fm, id };
    byId.set(id, rec);
    list.push(rec);
  }
  return { byId, list };
}

function priRank(p) {
  return PRI_ORDER[String(p)] ?? 9;
}

function sortByPriorityThenId(a, b) {
  const d = priRank(a.fm.priority) - priRank(b.fm.priority);
  if (d !== 0) return d;
  return String(a.id).localeCompare(String(b.id));
}

function orderIndexInFolder(dir, id) {
  const lines = readOrderLines(dir);
  const i = lines.indexOf(id);
  return i === -1 ? 9999 : i;
}

function sortByFolderOrderThenPriority(a, b) {
  if (a.dir !== b.dir) return a.dir.localeCompare(b.dir);
  const oa = orderIndexInFolder(a.dir, a.id);
  const ob = orderIndexInFolder(b.dir, b.id);
  if (oa !== ob) return oa - ob;
  return sortByPriorityThenId(a, b);
}

function isBlockedRec(rec) {
  const b = rec.fm.blocked;
  if (b === true || b === "true") return true;
  if (typeof b === "string" && b.length > 0 && b !== "false") return true;
  const bb = rec.fm.blocked_by;
  return Array.isArray(bb) && bb.length > 0;
}

/** Done items live in `04-done` or any folder with `status: done` (e.g. closed epics before move). */
function isBacklogItemDone(rec) {
  if (!rec) return false;
  if (rec.dir === "04-done") return true;
  const s = String(rec.fm.status || "").trim().toLowerCase();
  return s === "done" || s === "complete" || s === "completed";
}

// Like isBlockedRec but resolves blocked_by refs against the backlog: if every
// blocker is in 04-done the item is effectively unblocked (stale ref only).
function isEffectivelyBlocked(rec, byId) {
  const b = rec.fm.blocked;
  if (b === true || b === "true") return true;
  if (typeof b === "string" && b.length > 0 && b !== "false") return true;
  const bb = rec.fm.blocked_by;
  if (!Array.isArray(bb) || bb.length === 0) return false;
  return bb.some((ref) => {
    const key = String(ref).trim();
    if (!key || isPlaceholder(key)) return false;
    const target = byId.get(key);
    return !target || !isBacklogItemDone(target);
  });
}

function effortValue(fm) {
  if (fm.type === "epic") {
    const e = fm.effort;
    if (e && VALID_EFFORTS.includes(String(e))) return String(e);
    return "XL";
  }
  return fm.effort ? String(fm.effort) : "";
}

function daysSinceUpdated(dateStr) {
  if (!dateStr) return Infinity;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return Infinity;
  return Math.floor((Date.now() - d) / (24 * 60 * 60 * 1000));
}

function phaseDone(phaseRef, byId) {
  const s = String(phaseRef).trim();
  if (isPlaceholder(s)) return { done: false, kind: "placeholder" };
  if (s.startsWith("implemented:")) return { done: true, kind: "implemented" };
  if (s.startsWith("pending:")) return { done: false, kind: "pending" };
  const rec = byId.get(s);
  if (!rec) return { done: false, kind: "missing" };
  if (rec.dir === "04-done") return { done: true, kind: "item" };
  return { done: false, kind: "item", folder: rec.dir };
}

// --- report builders ---

function reportQuickWins({ list }) {
  const rows = list.filter((rec) => {
    if (rec.dir !== "00-inbox" && rec.dir !== "02-plan-ready") return false;
    const e = effortValue(rec.fm);
    if (e !== "S" && e !== "M") return false;
    const p = String(rec.fm.priority);
    if (p !== "critical" && p !== "high" && p !== "medium") return false;
    if (countOpenQuestions(rec.content) > 0) return false;
    if (isBlockedRec(rec)) return false;
    return true;
  });
  rows.sort(sortByPriorityThenId);
  return { title: "Quick wins", rows };
}

function reportRoadmap({ list }) {
  const { pillars } = loadPillars();
  const labelById = new Map(pillars.map((p) => [p.id, p.label || p.id]));
  const active = list.filter((r) => ACTIVE_FOR_ROADMAP.has(r.dir) && !isBacklogItemDone(r));
  const byPillar = new Map();
  for (const p of pillars) byPillar.set(p.id, []);
  const misc = [];
  for (const rec of active) {
    const pid = rec.fm.pillar ? String(rec.fm.pillar) : "";
    if (pid && byPillar.has(pid)) byPillar.get(pid).push(rec);
    else misc.push(rec);
  }
  for (const arr of byPillar.values()) arr.sort(sortByFolderOrderThenPriority);
  misc.sort(sortByFolderOrderThenPriority);
  return { title: "Roadmap by pillar", byPillar, misc, labelById };
}

function reportEpicProgress({ list, byId }) {
  const epics = list.filter((r) => r.fm.type === "epic" && !isBacklogItemDone(r));
  const out = [];
  for (const epic of epics) {
    const phases = Array.isArray(epic.fm.phases) ? epic.fm.phases : [];
    let done = 0;
    let total = 0;
    const detail = [];
    for (const ph of phases) {
      total += 1;
      const r = phaseDone(ph, byId);
      if (r.done) done += 1;
      detail.push({ ref: ph, ...r });
    }
    const pct = total === 0 ? 0 : Math.round((100 * done) / total);
    out.push({
      id: epic.id,
      title: epic.fm.title || epic.id,
      dir: epic.dir,
      done,
      total,
      pct,
      detail,
    });
  }
  out.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return { title: "Epic progress", epics: out };
}

function reportBlockers({ list }) {
  const rows = list.filter((r) => isBlockedRec(r) && !isBacklogItemDone(r));
  rows.sort(sortByPriorityThenId);
  return { title: "Blockers", rows };
}

function reportStale({ list }, staleDays) {
  const rows = list.filter((r) => {
    if (isBacklogItemDone(r)) return false;
    if (r.dir !== "01-design-refinement" && r.dir !== "03-in-progress") return false;
    return daysSinceUpdated(r.fm.last_updated) > staleDays;
  });
  rows.sort((a, b) => daysSinceUpdated(b.fm.last_updated) - daysSinceUpdated(a.fm.last_updated));
  return { title: "Stale items", rows, staleDays };
}

function reportDistribution({ list }) {
  const active = list.filter((r) => ACTIVE_FOR_ROADMAP.has(r.dir) && !isBacklogItemDone(r));
  const matrix = new Map();
  for (const e of VALID_EFFORTS) matrix.set(e, new Map());
  for (const rec of active) {
    const e = effortValue(rec.fm) || "?";
    const p = rec.fm.pillar ? String(rec.fm.pillar) : "?";
    if (!matrix.has(e)) matrix.set(e, new Map());
    const row = matrix.get(e);
    if (!row.has(p)) row.set(p, []);
    row.get(p).push(rec);
  }
  return { title: "Effort × pillar", matrix };
}

function reportWeekly(ctx) {
  const { list } = ctx;
  const { pillars } = loadPillars();
  const pillarIds = pillars.map((p) => p.id);
  const labelById = new Map(pillars.map((p) => [p.id, p.label || p.id]));
  const active = list.filter((r) => ACTIVE_FOR_ROADMAP.has(r.dir) && !isBacklogItemDone(r));
  const priorities = ["critical", "high", "medium", "low"];

  // Portfolio mix by pillar split by priority.
  const byPillarPriority = new Map();
  for (const pid of pillarIds) {
    const row = {};
    for (const pri of priorities) row[pri] = 0;
    row.total = 0;
    byPillarPriority.set(pid, row);
  }
  for (const rec of active) {
    const pid = rec.fm.pillar ? String(rec.fm.pillar) : "";
    if (!byPillarPriority.has(pid)) continue;
    const pri = String(rec.fm.priority);
    const row = byPillarPriority.get(pid);
    if (Object.prototype.hasOwnProperty.call(row, pri)) row[pri] += 1;
    row.total += 1;
  }

  // Stale breakdown by pillar + age buckets + blocked/unblocked split.
  const staleDays = ctx.staleDays;
  const staleRows = reportStale(ctx, staleDays).rows;
  const staleByPillar = new Map();
  for (const pid of pillarIds) {
    staleByPillar.set(pid, {
      total: 0,
      blocked: 0,
      unblocked: 0,
      age_15_30: 0,
      age_31_60: 0,
      age_60_plus: 0,
    });
  }
  for (const rec of staleRows) {
    const pid = rec.fm.pillar ? String(rec.fm.pillar) : "";
    if (!staleByPillar.has(pid)) continue;
    const row = staleByPillar.get(pid);
    const days = daysSinceUpdated(rec.fm.last_updated);
    row.total += 1;
    if (isBlockedRec(rec)) row.blocked += 1;
    else row.unblocked += 1;
    if (days >= 15 && days <= 30) row.age_15_30 += 1;
    else if (days >= 31 && days <= 60) row.age_31_60 += 1;
    else if (days >= 61) row.age_60_plus += 1;
  }

  // Epic risk rollup.
  const epicData = reportEpicProgress(ctx).epics;
  const epicRisk = {
    pct0: epicData.filter((e) => e.pct === 0).map((e) => e.id),
    lt25: epicData.filter((e) => e.pct > 0 && e.pct < 25).map((e) => e.id),
    stale: epicData
      .filter((e) => {
        const rec = ctx.byId.get(e.id);
        return rec && daysSinceUpdated(rec.fm.last_updated) > staleDays;
      })
      .map((e) => e.id),
  };

  // Blockers sorted by simple dependency centrality.
  const dependencyCount = new Map();
  for (const rec of active) {
    const bb = Array.isArray(rec.fm.blocked_by) ? rec.fm.blocked_by : [];
    for (const ref of bb) {
      const key = String(ref).trim();
      if (!key || isPlaceholder(key)) continue;
      dependencyCount.set(key, (dependencyCount.get(key) || 0) + 1);
    }
  }
  const blockedRows = reportBlockers(ctx).rows
    .filter((r) => ACTIVE_FOR_ROADMAP.has(r.dir))
    .map((r) => ({
    id: r.id,
    priority: String(r.fm.priority || ""),
    dir: r.dir,
    title: r.fm.title || "",
    blockedBy: Array.isArray(r.fm.blocked_by) ? r.fm.blocked_by : [],
    dependentCount: dependencyCount.get(r.id) || 0,
  }));
  blockedRows.sort((a, b) => {
    const d = b.dependentCount - a.dependentCount;
    if (d !== 0) return d;
    const p = priRank(a.priority) - priRank(b.priority);
    if (p !== 0) return p;
    return a.id.localeCompare(b.id);
  });

  // Promotion candidates and top actions.
  const quickRows = reportQuickWins(ctx).rows;
  const readySoon = active.filter((rec) => {
    if (rec.dir !== "01-design-refinement" && rec.dir !== "02-plan-ready") return false;
    if (countOpenQuestions(rec.content) > 0) return false;
    if (isBlockedRec(rec)) return false;
    return true;
  });
  readySoon.sort(sortByPriorityThenId);
  const quickHigh = quickRows
    .filter((r) => String(r.fm.priority) === "critical" || String(r.fm.priority) === "high")
    .slice(0, 2)
    .map((r) => ({ id: r.id, reason: "High-priority quick win (unblocked)." }));
  const unblockers = blockedRows
    .filter((r) => r.dependentCount > 0)
    .slice(0, 2)
    .map((r) => ({ id: r.id, reason: `Unblocks ${r.dependentCount} downstream item(s).` }));
  const staleHigh = staleRows
    .filter((r) => {
      const pri = String(r.fm.priority);
      const days = daysSinceUpdated(r.fm.last_updated);
      return (pri === "critical" || pri === "high") && days > 30;
    })
    .slice(0, 1)
    .map((r) => ({ id: r.id, reason: "High-priority stale item older than 30 days." }));
  const epicZero = epicData
    .filter((e) => e.pct === 0)
    .slice(0, 1)
    .map((e) => ({ id: e.id, reason: "Epic at 0% progress; needs owner/date refresh." }));
  const staleUnblockedOldest = staleRows
    .filter((r) => !isBlockedRec(r))
    .sort((a, b) => daysSinceUpdated(b.fm.last_updated) - daysSinceUpdated(a.fm.last_updated))
    .slice(0, 1)
    .map((r) => ({ id: r.id, reason: "Oldest unblocked stale item for hygiene." }));

  const topActions = [...quickHigh, ...unblockers, ...staleHigh, ...epicZero, ...staleUnblockedOldest]
    .filter((v, idx, arr) => arr.findIndex((x) => x.id === v.id) === idx)
    .slice(0, 5);

  const pillarPriorityRows = pillarIds.map((pid) => {
    const row = byPillarPriority.get(pid);
    return {
      pillar: pid,
      label: labelById.get(pid) || pid,
      critical: row.critical,
      high: row.high,
      medium: row.medium,
      low: row.low,
      total: row.total,
    };
  });
  const stalePillarRows = pillarIds.map((pid) => {
    const row = staleByPillar.get(pid);
    return {
      pillar: pid,
      label: labelById.get(pid) || pid,
      total: row.total,
      blocked: row.blocked,
      unblocked: row.unblocked,
      age_15_30: row.age_15_30,
      age_31_60: row.age_31_60,
      age_60_plus: row.age_60_plus,
    };
  });

  return {
    title: "Weekly PM digest",
    staleDays,
    pillarPriorityRows,
    stalePillarRows,
    epicRisk,
    blockedRows,
    promotionCandidates: {
      quickWinIds: quickRows.map((r) => r.id),
      readySoonIds: readySoon.map((r) => r.id),
    },
    topActions,
    priorities,
  };
}

// --- git helpers (graceful no-op when git unavailable) ---

const STORY_ID_RE = /(feat|chore|spike|epic|bug)-(\d+)/gi;

function runGitSafe(args) {
  try {
    const result = spawnSync("git", args, {
      cwd: process.cwd(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (result.status !== 0) return null;
    return (result.stdout || "").trim();
  } catch {
    return null;
  }
}

function getCurrentBranch() {
  return runGitSafe(["rev-parse", "--abbrev-ref", "HEAD"]);
}

function parseStoryIdFromRef(ref) {
  const m = String(ref).match(/(feat|chore|spike|epic|bug)-(\d+)/i);
  return m ? `${m[1].toLowerCase()}-${m[2]}` : null;
}

function getRecentStoryIdsFromGit(maxCommits) {
  const log = runGitSafe(["log", "--oneline", `-${maxCommits}`]);
  if (!log) return [];
  const ids = new Set();
  for (const line of log.split(/\r?\n/)) {
    for (const m of line.matchAll(STORY_ID_RE)) {
      ids.add(`${m[1].toLowerCase()}-${m[2]}`);
    }
  }
  return [...ids];
}

// --- development threads ---

function reportThreads(ctx) {
  const maxCommits = ctx.recentCommits || 20;
  const recentStoryIds = getRecentStoryIdsFromGit(maxCommits);
  const doneOrder = readOrderLines("04-done");
  const recentDoneIds = doneOrder.slice(-5).reverse();
  const allRecentIds = [...new Set([...recentStoryIds, ...recentDoneIds])];

  const { pillars } = loadPillars();
  const labelById = new Map(pillars.map((p) => [p.id, p.label || p.id]));

  const threadMap = new Map();
  for (const id of allRecentIds) {
    const rec = ctx.byId.get(id);
    if (!rec) continue;
    const parent = rec.fm.parent || null;
    const pillar = rec.fm.pillar ? String(rec.fm.pillar) : "uncategorized";
    const threadKey = parent || `pillar:${pillar}`;
    if (!threadMap.has(threadKey)) {
      threadMap.set(threadKey, {
        key: threadKey,
        epicId: parent || null,
        pillar,
        label: "",
        recentDone: [],
        nextUp: [],
        blocked: [],
        epicPct: null,
        unlocks: [],
      });
    }
    const thread = threadMap.get(threadKey);
    if (rec.dir === "04-done") {
      thread.recentDone.push(rec);
    }
  }

  for (const thread of threadMap.values()) {
    if (thread.epicId) {
      const epicRec = ctx.byId.get(thread.epicId);
      const epicTitle = epicRec ? (epicRec.fm.title || thread.epicId) : thread.epicId;
      const pillarLabel = labelById.get(thread.pillar) || thread.pillar;
      thread.label = `${pillarLabel} — ${epicTitle}`;
      if (epicRec && Array.isArray(epicRec.fm.phases)) {
        let done = 0;
        let total = 0;
        for (const ph of epicRec.fm.phases) {
          total++;
          if (phaseDone(ph, ctx.byId).done) done++;
        }
        thread.epicPct = total > 0 ? Math.round((100 * done) / total) : 0;
      }
      if (epicRec) {
        const pf = Array.isArray(epicRec.fm.prerequisite_for) ? epicRec.fm.prerequisite_for : [];
        thread.unlocks = pf
          .map((id) => String(id).trim())
          .filter((id) => {
            const target = ctx.byId.get(id);
            return target && !isBacklogItemDone(target);
          });
      }
    } else {
      thread.label = labelById.get(thread.pillar) || thread.pillar;
    }

    if (thread.unlocks.length === 0) {
      const seen = new Set();
      const doneIds = new Set(thread.recentDone.map((r) => r.id));
      // Forward: done items declaring prerequisite_for
      for (const rec of thread.recentDone) {
        const pf = Array.isArray(rec.fm.prerequisite_for) ? rec.fm.prerequisite_for : [];
        for (const raw of pf) {
          const id = String(raw).trim();
          if (!id || seen.has(id)) continue;
          seen.add(id);
          const target = ctx.byId.get(id);
          if (target && !isBacklogItemDone(target)) thread.unlocks.push(id);
        }
      }
      // Reverse: active items whose blocked_by or depends_on reference a done item
      for (const rec of ctx.list) {
        if (!ACTIVE_FOR_ROADMAP.has(rec.dir)) continue;
        if (seen.has(rec.id)) continue;
        const refs = [
          ...(Array.isArray(rec.fm.blocked_by) ? rec.fm.blocked_by : []),
          ...(Array.isArray(rec.fm.depends_on) ? rec.fm.depends_on : []),
        ];
        if (refs.some((ref) => doneIds.has(String(ref).trim()))) {
          seen.add(rec.id);
          thread.unlocks.push(rec.id);
        }
      }
    }

    const candidates = ctx.list.filter((rec) => {
      if (!ACTIVE_FOR_ROADMAP.has(rec.dir)) return false;
      if (isBacklogItemDone(rec)) return false;
      if (thread.recentDone.some((d) => d.id === rec.id)) return false;
      if (thread.epicId) {
        if (rec.fm.parent === thread.epicId) return true;
        const epicRec = ctx.byId.get(thread.epicId);
        if (epicRec && Array.isArray(epicRec.fm.phases) && epicRec.fm.phases.includes(rec.id)) return true;
        return false;
      }
      return String(rec.fm.pillar) === thread.pillar;
    });

    for (const rec of candidates) {
      if (isEffectivelyBlocked(rec, ctx.byId)) thread.blocked.push(rec);
      else thread.nextUp.push(rec);
    }
    thread.nextUp.sort(sortByPriorityThenId);
    thread.nextUp = thread.nextUp.slice(0, 3);
    thread.blocked.sort(sortByPriorityThenId);
    thread.blocked = thread.blocked.slice(0, 3);
  }

  const threads = [...threadMap.values()]
    .filter((t) => t.recentDone.length > 0)
    .sort((a, b) => b.recentDone.length - a.recentDone.length);

  const branch = getCurrentBranch();
  const branchStoryId =
    branch && branch !== "main" && branch !== "master" && branch !== "develop"
      ? parseStoryIdFromRef(branch)
      : null;
  const branchRec = branchStoryId ? ctx.byId.get(branchStoryId) : null;

  return {
    title: "Development threads",
    threads,
    branch: branch || null,
    branchStoryId,
    branchRec,
  };
}

// --- dependency map ---

function buildEnablesGraph(ctx) {
  const { list, byId } = ctx;
  const enables = new Map();
  function addEdge(from, to) {
    if (!enables.has(from)) enables.set(from, new Set());
    enables.get(from).add(to);
  }

  for (const rec of list) {
    if (!ACTIVE_FOR_ROADMAP.has(rec.dir)) continue;
    if (isBacklogItemDone(rec)) continue;
    const bb = Array.isArray(rec.fm.blocked_by) ? rec.fm.blocked_by : [];
    for (const ref of bb) {
      const key = String(ref).trim();
      if (!key || isPlaceholder(key)) continue;
      addEdge(key, rec.id);
    }
    const dep = Array.isArray(rec.fm.depends_on) ? rec.fm.depends_on : [];
    for (const ref of dep) {
      const key = String(ref).trim();
      if (!key || isPlaceholder(key)) continue;
      addEdge(key, rec.id);
    }
  }

  for (const rec of list) {
    const pf = Array.isArray(rec.fm.prerequisite_for) ? rec.fm.prerequisite_for : [];
    for (const ref of pf) {
      const key = String(ref).trim();
      if (!key || isPlaceholder(key)) continue;
      const target = byId.get(key);
      if (!target || !ACTIVE_FOR_ROADMAP.has(target.dir) || isBacklogItemDone(target)) continue;
      addEdge(rec.id, key);
    }
  }
  return enables;
}

function transitiveReachable(startId, enables) {
  const visited = new Set();
  const queue = [...(enables.get(startId) || [])];
  while (queue.length > 0) {
    const id = queue.shift();
    if (visited.has(id)) continue;
    visited.add(id);
    const next = enables.get(id);
    if (next) for (const n of next) if (!visited.has(n)) queue.push(n);
  }
  return visited;
}

function buildChainTree(id, enables, byId, depth, maxDepth, visited) {
  const rec = byId.get(id);
  const node = {
    id,
    title: rec ? (rec.fm.title || "") : "",
    done: rec ? isBacklogItemDone(rec) : false,
    children: [],
  };
  if (depth >= maxDepth || visited.has(id)) return node;
  visited.add(id);
  const targets = enables.get(id);
  if (targets) {
    for (const tgtId of targets) {
      const tgtRec = byId.get(tgtId);
      if (!tgtRec || isBacklogItemDone(tgtRec)) continue;
      node.children.push(buildChainTree(tgtId, enables, byId, depth + 1, maxDepth, new Set(visited)));
    }
  }
  return node;
}

function reportDependencies(ctx) {
  const { byId } = ctx;
  const enables = buildEnablesGraph(ctx);

  const criticalPath = [];
  for (const [id] of enables) {
    const rec = byId.get(id);
    if (!rec || !ACTIVE_FOR_ROADMAP.has(rec.dir) || isBacklogItemDone(rec)) continue;
    const direct = enables.get(id) || new Set();
    const transitive = transitiveReachable(id, enables);
    if (transitive.size === 0) continue;
    criticalPath.push({
      id,
      priority: String(rec.fm.priority || ""),
      pillar: String(rec.fm.pillar || ""),
      title: rec.fm.title || "",
      directCount: direct.size,
      transitiveCount: transitive.size,
    });
  }
  criticalPath.sort((a, b) =>
    b.transitiveCount - a.transitiveCount || priRank(a.priority) - priRank(b.priority),
  );

  const shownRoots = new Set();
  const chains = [];
  for (const item of criticalPath.slice(0, 10)) {
    let isChild = false;
    for (const rootId of shownRoots) {
      if (transitiveReachable(rootId, enables).has(item.id)) { isChild = true; break; }
    }
    if (isChild) continue;
    shownRoots.add(item.id);
    chains.push(buildChainTree(item.id, enables, byId, 0, 3, new Set()));
    if (chains.length >= 5) break;
  }

  const crossPillar = [];
  for (const [srcId, targets] of enables) {
    const srcRec = byId.get(srcId);
    if (!srcRec || !ACTIVE_FOR_ROADMAP.has(srcRec.dir) || isBacklogItemDone(srcRec)) continue;
    const srcPillar = String(srcRec.fm.pillar || "");
    for (const tgtId of targets) {
      const tgtRec = byId.get(tgtId);
      if (!tgtRec || !ACTIVE_FOR_ROADMAP.has(tgtRec.dir) || isBacklogItemDone(tgtRec)) continue;
      const tgtPillar = String(tgtRec.fm.pillar || "");
      if (srcPillar && tgtPillar && srcPillar !== tgtPillar) {
        crossPillar.push({ srcId, srcPillar, tgtId, tgtPillar });
      }
    }
  }

  const active = ctx.list.filter((r) => ACTIVE_FOR_ROADMAP.has(r.dir) && !isBacklogItemDone(r));
  const staleRefs = active.filter((rec) => {
    if (!isBlockedRec(rec)) return false;
    const bb = Array.isArray(rec.fm.blocked_by) ? rec.fm.blocked_by : [];
    if (bb.length === 0) return false;
    return bb.every((ref) => {
      const key = String(ref).trim();
      if (isPlaceholder(key)) return false;
      const target = byId.get(key);
      return target && isBacklogItemDone(target);
    });
  });

  return {
    title: "Dependency map",
    criticalPath: criticalPath.slice(0, 10),
    chains,
    crossPillar,
    staleRefs,
  };
}

function storyLink(id, ctx) {
  const key = String(id || "").trim();
  if (!key) return "—";
  const rec = ctx.byId.get(key);
  if (!rec) return `\`${key}\``;
  return `[\`${key}\`](../${rec.relPath})`;
}

function phaseRefLink(ref, ctx) {
  const value = String(ref || "").trim();
  if (!value) return "` `";
  if (value.startsWith("implemented:")) return `\`${value}\``;
  if (value.startsWith("pending:")) return `\`${value}\``;
  if (isPlaceholder(value)) return `\`${value}\``;
  return storyLink(value, ctx);
}

function recLine(rec, ctx) {
  const e = effortValue(rec.fm) || "—";
  const pill = rec.fm.pillar || "—";
  return `| ${storyLink(rec.id, ctx)} | ${rec.fm.priority} | ${e} | ${pill} | ${rec.dir} | ${rec.fm.title || ""} |`;
}

function toMarkdownQuickWins(data, ctx) {
  let md = `## ${data.title}\n\n`;
  md += "Criteria: effort S or M, priority critical/high/medium, folder inbox or plan-ready, 0 open questions, not blocked.\n\n";
  if (!data.rows.length) {
    md += "*No matching items.*\n";
    return md;
  }
  md += "| id | priority | effort | pillar | folder | title |\n|----|----------|--------|--------|--------|-------|\n";
  for (const r of data.rows) md += recLine(r, ctx) + "\n";
  return md;
}

function toMarkdownRoadmap(data, ctx) {
  let md = `## ${data.title}\n\n`;
  const { pillars } = loadPillars();
  for (const p of pillars) {
    const label = data.labelById.get(p.id) || p.id;
    const rows = data.byPillar.get(p.id) || [];
    md += `### ${label} (\`${p.id}\`)\n\n`;
    if (!rows.length) md += "*No items.*\n\n";
    else {
      md += "| id | priority | effort | folder | title |\n|----|----------|--------|--------|-------|\n";
      for (const r of rows) {
        const e = effortValue(r.fm) || "—";
        md += `| ${storyLink(r.id, ctx)} | ${r.fm.priority} | ${e} | ${r.dir} | ${r.fm.title || ""} |\n`;
      }
      md += "\n";
    }
  }
  if (data.misc.length) {
    md += "### Uncategorized (missing or unknown pillar)\n\n";
    md += "| id | priority | effort | pillar | folder | title |\n|----|----------|--------|--------|--------|-------|\n";
    for (const r of data.misc) md += recLine(r, ctx) + "\n";
    md += "\n";
  }
  return md;
}

function toMarkdownEpicProgress(data, ctx) {
  let md = `## ${data.title}\n\n`;
  for (const ep of data.epics) {
    md += `### ${storyLink(ep.id, ctx)} — ${ep.title}\n\n`;
    md += `**Progress:** ${ep.done}/${ep.total} phases (${ep.pct}%) · folder: \`${ep.dir}\`\n\n`;
    if (!ep.detail.length) md += "*No phases in frontmatter.*\n\n";
    else {
      md += "| Phase | Status |\n|-------|--------|\n";
      for (const d of ep.detail) {
        const st = d.done
          ? "done"
          : d.kind === "placeholder"
            ? "placeholder"
            : d.kind === "pending"
              ? "pending"
              : "active";
        md += `| ${phaseRefLink(d.ref, ctx)} | ${st} |\n`;
      }
      md += "\n";
    }
  }
  return md;
}

function toMarkdownBlockers(data, ctx) {
  let md = `## ${data.title}\n\n`;
  if (!data.rows.length) {
    md += "*No blocked items.*\n";
    return md;
  }
  md += "| id | priority | folder | blocked | blocked_by | title |\n|----|----------|--------|---------|------------|-------|\n";
  for (const r of data.rows) {
    const bb = Array.isArray(r.fm.blocked_by)
      ? r.fm.blocked_by.map((ref) => phaseRefLink(ref, ctx)).join(", ")
      : "";
    md += `| ${storyLink(r.id, ctx)} | ${r.fm.priority} | ${r.dir} | ${r.fm.blocked} | ${bb} | ${r.fm.title || ""} |\n`;
  }
  return md;
}

function toMarkdownStale(data, ctx) {
  let md = `## ${data.title}\n\n`;
  md += `Threshold: **last_updated** older than **${data.staleDays}** days (folders: design-refinement, in-progress only).\n\n`;
  if (!data.rows.length) {
    md += "*No stale items.*\n";
    return md;
  }
  md += "| id | days | last_updated | folder | title |\n|----|------|--------------|--------|-------|\n";
  for (const r of data.rows) {
    const days = daysSinceUpdated(r.fm.last_updated);
    md += `| ${storyLink(r.id, ctx)} | ${days} | ${r.fm.last_updated} | ${r.dir} | ${r.fm.title || ""} |\n`;
  }
  return md;
}

function toMarkdownDistribution(data, ctx) {
  let md = `## ${data.title}\n\n`;
  const { pillars } = loadPillars();
  const pillarIds = pillars.map((p) => p.id);
  md += "| effort | " + pillarIds.map((p) => `\`${p}\``).join(" | ") + " |\n";
  md += "|--------|" + pillarIds.map(() => "---").join("|") + "|\n";
  for (const e of VALID_EFFORTS) {
    const row = data.matrix.get(e) || new Map();
    const cells = pillarIds.map((pid) => {
      const arr = row.get(pid) || [];
      return arr.length ? arr.map((r) => storyLink(r.id, ctx)).join(", ") : "—";
    });
    md += `| **${e}** | ${cells.join(" | ")} |\n`;
  }
  const unkRow = data.matrix.get("?") || new Map();
  if (unkRow.size) {
    md += "\n*Items with unknown effort/pillar appear in matrix under `?` row/column where applicable.*\n";
  }
  return md;
}

function toMarkdownWeekly(data, ctx) {
  let md = `## ${data.title}\n\n`;
  md += `Threshold: stale older than **${data.staleDays}** days.\n\n`;

  md += "### Portfolio mix by pillar\n\n";
  md += "| pillar | critical | high | medium | low | total |\n|--------|----------|------|--------|-----|-------|\n";
  for (const row of data.pillarPriorityRows) {
    md += `| ${row.label} (\`${row.pillar}\`) | ${row.critical} | ${row.high} | ${row.medium} | ${row.low} | ${row.total} |\n`;
  }
  md += "\n";

  md += "### Stale breakdown by pillar\n\n";
  md += "| pillar | total | blocked | unblocked | 15-30d | 31-60d | 60+d |\n|--------|-------|---------|-----------|--------|--------|------|\n";
  for (const row of data.stalePillarRows) {
    md += `| ${row.label} (\`${row.pillar}\`) | ${row.total} | ${row.blocked} | ${row.unblocked} | ${row.age_15_30} | ${row.age_31_60} | ${row.age_60_plus} |\n`;
  }
  md += "\n";

  md += "### Epic risk rollup\n\n";
  md += `- 0% epics: ${data.epicRisk.pct0.length ? data.epicRisk.pct0.map((id) => storyLink(id, ctx)).join(", ") : "none"}\n`;
  md += `- <25% epics: ${data.epicRisk.lt25.length ? data.epicRisk.lt25.map((id) => storyLink(id, ctx)).join(", ") : "none"}\n`;
  md += `- stale epics: ${data.epicRisk.stale.length ? data.epicRisk.stale.map((id) => storyLink(id, ctx)).join(", ") : "none"}\n\n`;

  md += "### Unblocker queue\n\n";
  if (!data.blockedRows.length) md += "*No blocked items.*\n\n";
  else {
    md += "| id | dependents | priority | folder | title |\n|----|------------|----------|--------|-------|\n";
    for (const r of data.blockedRows.slice(0, 10)) {
      md += `| ${storyLink(r.id, ctx)} | ${r.dependentCount} | ${r.priority} | ${r.dir} | ${r.title} |\n`;
    }
    md += "\n";
  }

  md += "### Promotion candidates\n\n";
  md += `- Quick wins: ${data.promotionCandidates.quickWinIds.length ? data.promotionCandidates.quickWinIds.map((id) => storyLink(id, ctx)).join(", ") : "none"}\n`;
  md += `- Ready soon: ${data.promotionCandidates.readySoonIds.length ? data.promotionCandidates.readySoonIds.map((id) => storyLink(id, ctx)).join(", ") : "none"}\n\n`;

  md += "### Top actions this week\n\n";
  if (!data.topActions.length) md += "*No actions generated.*\n";
  else {
    for (const a of data.topActions) md += `- ${storyLink(a.id, ctx)}: ${a.reason}\n`;
  }
  return md;
}

function toMarkdownThreads(data, ctx) {
  let md = `## ${data.title}\n\n`;
  if (data.branch && data.branchStoryId && data.branchRec) {
    md += `**In flight** (branch: \`${data.branch}\`): `;
    md += `${storyLink(data.branchStoryId, ctx)} — ${data.branchRec.fm.title || ""}\n\n`;
  } else if (data.branch && data.branch !== "main" && data.branch !== "master") {
    md += `**Branch:** \`${data.branch}\`\n\n`;
  }
  if (!data.threads.length) {
    md += "*No recent development activity detected from git history.*\n";
    return md;
  }
  for (const thread of data.threads) {
    const epicTag = thread.epicId
      ? `Epic: ${storyLink(thread.epicId, ctx)} (${thread.epicPct != null ? thread.epicPct + "%" : "?"})`
      : "No parent epic";
    md += `### ${thread.label}\n\n${epicTag} · Pillar: \`${thread.pillar}\`\n`;
    if (thread.unlocks.length > 0) {
      const targets = thread.unlocks.map((id) => {
        const rec = ctx.byId.get(id);
        return rec ? `${storyLink(id, ctx)} — ${rec.fm.title || id}` : storyLink(id, ctx);
      });
      md += `\n**Unlocks →** ${targets.join("; ")}\n`;
    }
    md += "\n";
    md += "| status | id | effort | title |\n|--------|----|--------|-------|\n";
    for (const rec of thread.recentDone) {
      const e = effortValue(rec.fm) || "—";
      md += `| done (${rec.fm.last_updated || ""}) | ${storyLink(rec.id, ctx)} | ${e} | ${rec.fm.title || ""} |\n`;
    }
    for (const rec of thread.nextUp) {
      const e = effortValue(rec.fm) || "—";
      md += `| **next** | ${storyLink(rec.id, ctx)} | ${e} | ${rec.fm.title || ""} |\n`;
    }
    for (const rec of thread.blocked) {
      const e = effortValue(rec.fm) || "—";
      md += `| blocked | ${storyLink(rec.id, ctx)} | ${e} | ${rec.fm.title || ""} |\n`;
    }
    md += "\n";
  }
  return md;
}

function renderChainNode(node, ctx, depth) {
  const indent = "  ".repeat(depth);
  let md = `${indent}- ${storyLink(node.id, ctx)}`;
  if (node.title) md += ` — ${node.title}`;
  md += "\n";
  for (const child of node.children) {
    md += renderChainNode(child, ctx, depth + 1);
  }
  return md;
}

function toMarkdownDependencies(data, ctx) {
  let md = `## ${data.title}\n\n`;

  md += "### Unlock chains\n\n";
  md += "Complete the root item to unblock downstream work.\n\n";
  if (!data.chains.length) md += "*No active unlock chains.*\n\n";
  else {
    for (const chain of data.chains) md += renderChainNode(chain, ctx, 0);
    md += "\n";
  }

  md += "### Critical path items\n\n";
  if (!data.criticalPath.length) md += "*No items with downstream dependents.*\n\n";
  else {
    md += "| id | direct | transitive | priority | pillar | title |\n|----|--------|------------|----------|--------|-------|\n";
    for (const r of data.criticalPath) {
      md += `| ${storyLink(r.id, ctx)} | ${r.directCount} | ${r.transitiveCount} | ${r.priority} | ${r.pillar} | ${r.title} |\n`;
    }
    md += "\n";
  }

  md += "### Cross-pillar dependencies\n\n";
  if (!data.crossPillar.length) md += "*No cross-pillar blocking relationships.*\n\n";
  else {
    md += "| blocker | pillar | blocked item | pillar |\n|---------|--------|-------------|--------|\n";
    for (const r of data.crossPillar) {
      md += `| ${storyLink(r.srcId, ctx)} | ${r.srcPillar} | ${storyLink(r.tgtId, ctx)} | ${r.tgtPillar} |\n`;
    }
    md += "\n";
  }

  md += "### Stale blocker refs\n\n";
  md += "Items still marked blocked whose `blocked_by` entries are all in `04-done`.\n\n";
  if (!data.staleRefs.length) md += "*No stale blocker references.*\n";
  else {
    md += "| id | blocked_by (all done) | title |\n|----|----------------------|-------|\n";
    for (const rec of data.staleRefs) {
      const bb = Array.isArray(rec.fm.blocked_by) ? rec.fm.blocked_by.map((r) => storyLink(r, ctx)).join(", ") : "";
      md += `| ${storyLink(rec.id, ctx)} | ${bb} | ${rec.fm.title || ""} |\n`;
    }
  }
  return md;
}

function buildSummary(ctx) {
  const parts = [
    toMarkdownThreads(reportThreads(ctx), ctx),
    toMarkdownQuickWins(reportQuickWins(ctx), ctx),
    toMarkdownRoadmap(reportRoadmap(ctx), ctx),
    toMarkdownEpicProgress(reportEpicProgress(ctx), ctx),
    toMarkdownBlockers(reportBlockers(ctx), ctx),
    toMarkdownDependencies(reportDependencies(ctx), ctx),
    toMarkdownStale(reportStale(ctx, ctx.staleDays), ctx),
    toMarkdownWeekly(reportWeekly(ctx), ctx),
    toMarkdownDistribution(reportDistribution(ctx), ctx),
  ];
  const header =
    "# PM backlog summary\n\n" +
    `Generated: ${new Date().toISOString().slice(0, 10)} (local machine time). ` +
    "Data source: backlog item YAML frontmatter (`effort`, `pillar`, `priority`, `status`). " +
    "Items with `status: done` (any folder) or in `04-done` are excluded from roadmap/distribution/epic-progress and from thread “next” rows.\n\n";
  return header + parts.join("\n---\n\n");
}

function runSubcommand(name, ctx) {
  switch (name) {
    case "quick-wins":
      return reportQuickWins(ctx);
    case "roadmap":
      return reportRoadmap(ctx);
    case "epic-progress":
      return reportEpicProgress(ctx);
    case "blockers":
      return reportBlockers(ctx);
    case "stale":
      return reportStale(ctx, ctx.staleDays);
    case "distribution":
      return reportDistribution(ctx);
    case "weekly":
      return reportWeekly(ctx);
    case "threads":
      return reportThreads(ctx);
    case "dependencies":
      return reportDependencies(ctx);
    default:
      return null;
  }
}

function toMarkdown(name, data, ctx) {
  switch (name) {
    case "quick-wins":
      return toMarkdownQuickWins(data, ctx);
    case "roadmap":
      return toMarkdownRoadmap(data, ctx);
    case "epic-progress":
      return toMarkdownEpicProgress(data, ctx);
    case "blockers":
      return toMarkdownBlockers(data, ctx);
    case "stale":
      return toMarkdownStale(data, ctx);
    case "distribution":
      return toMarkdownDistribution(data, ctx);
    case "weekly":
      return toMarkdownWeekly(data, ctx);
    case "threads":
      return toMarkdownThreads(data, ctx);
    case "dependencies":
      return toMarkdownDependencies(data, ctx);
    default:
      return "";
  }
}

function parseArgs(argv) {
  const args = argv.slice(2).filter((a) => a !== "--");
  let formatMd = false;
  let staleDays = 14;
  let recentCommits = 20;
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--format" && args[i + 1] === "md") {
      formatMd = true;
      i++;
      continue;
    }
    if (args[i] === "--format=md") {
      formatMd = true;
      continue;
    }
    const m = args[i].match(/^--stale-days=(\d+)$/);
    if (m) {
      staleDays = parseInt(m[1], 10);
      continue;
    }
    if (args[i] === "--stale-days" && args[i + 1]) {
      staleDays = parseInt(args[i + 1], 10);
      i++;
      continue;
    }
    const rc = args[i].match(/^--recent-commits=(\d+)$/);
    if (rc) {
      recentCommits = parseInt(rc[1], 10);
      continue;
    }
    if (args[i] === "--recent-commits" && args[i + 1]) {
      recentCommits = parseInt(args[i + 1], 10);
      i++;
      continue;
    }
    rest.push(args[i]);
  }
  return { subcommand: rest[0] || "summary", formatMd, staleDays, recentCommits, rest };
}

function ensureReportsDir() {
  if (!fs.existsSync(REPORTS_DIR)) {
    fs.mkdirSync(REPORTS_DIR, { recursive: true });
  }
}

function main() {
  try {
    const { subcommand, formatMd, staleDays, recentCommits } = parseArgs(process.argv);
    const ctx = { ...loadAllRecords(), staleDays, recentCommits };

    if (subcommand === "summary") {
      const md = buildSummary(ctx);
      if (formatMd) {
        ensureReportsDir();
        const outPath = path.join(REPORTS_DIR, "summary.md");
        fs.writeFileSync(outPath, md, "utf8");
        printJsonLine(
          success("pm-report", { subcommand, format: "markdown", written: outPath, staleDays }),
        );
      } else {
        const qw = reportQuickWins(ctx);
        const bl = reportBlockers(ctx);
        const ep = reportEpicProgress(ctx);
        const st = reportStale(ctx, ctx.staleDays);
        const wk = reportWeekly(ctx);
        const data = {
          subcommand: "summary",
          quickWinIds: qw.rows.map((r) => r.id),
          blockerIds: bl.rows.map((r) => r.id),
          staleIds: st.rows.map((r) => r.id),
          topActionIds: wk.topActions.map((a) => a.id),
          epicRisk: wk.epicRisk,
          epicProgress: ep.epics.map((e) => ({
            id: e.id,
            pct: e.pct,
            done: e.done,
            total: e.total,
          })),
          hint: "Add --format md to write backlog/lyo/_reports/summary.md",
        };
        printJsonLine(success("pm-report", data));
      }
      return;
    }

    const data = runSubcommand(subcommand, ctx);
    if (!data) {
      const msg = `Unknown subcommand "${subcommand}". Use: quick-wins | roadmap | epic-progress | blockers | stale | distribution | weekly | summary`;
      process.stderr.write(msg + "\n");
      printJsonLine(failure("pm-report", "UNKNOWN_SUBCOMMAND", msg));
      process.exit(1);
    }

    if (formatMd) {
      ensureReportsDir();
      const outPath = path.join(REPORTS_DIR, `${subcommand}.md`);
      const md = toMarkdown(subcommand, data, ctx);
      fs.writeFileSync(outPath, `# PM report: ${subcommand}\n\n${md}`, "utf8");
      printJsonLine(
        success("pm-report", { subcommand, format: "markdown", written: outPath, staleDays }),
      );
    } else {
      printJsonLine(success("pm-report", { subcommand, data, staleDays }));
    }
  } catch (err) {
    const msg = `pm-report failed: ${err.message}`;
    process.stderr.write(msg + "\n");
    printJsonLine(failure("pm-report", "PM_REPORT_FAILED", msg));
    process.exit(1);
  }
}

main();
