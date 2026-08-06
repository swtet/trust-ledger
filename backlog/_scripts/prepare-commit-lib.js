"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { parseFrontmatter } = require("./lib.js");

const REPO_ROOT = process.cwd();

function getEnvBacklogModule() {
  const env = process.env.BACKLOG_MODULE;
  if (env && String(env).trim()) return String(env).trim();
  return null;
}

function inferBacklogModuleFromChangedFiles(changedFiles) {
  const mods = new Set();
  const re = /^backlog\/([^/]+)\//;
  for (const f of changedFiles) {
    const m = f.path.match(re);
    if (m) mods.add(m[1]);
  }
  if (mods.size === 1) return [...mods][0];
  return null;
}

/** Any backlog item path → story id */
function inferStoryIdFromFiles(changedFiles) {
  const re =
    /^backlog\/[^/]+\/(0[0-5]-[^/]+)\/([a-z]+-\d+)-[^/]+\.md$/;
  const ids = new Set();
  for (const f of changedFiles) {
    const m = f.path.match(re);
    if (m) ids.add(m[2]);
  }
  if (ids.size === 1) return [...ids][0];
  return null;
}

function findStoryPath(storyId, backlogModule) {
  if (!storyId || !backlogModule) return null;
  const BACKLOG_DIR = path.join(REPO_ROOT, "backlog", backlogModule);
  if (!fs.existsSync(BACKLOG_DIR)) return null;
  const dirs = fs.readdirSync(BACKLOG_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^0[0-5]-/.test(d.name))
    .map((d) => d.name);
  for (const dir of dirs) {
    const dirPath = path.join(BACKLOG_DIR, dir);
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const e of entries) {
      if (!e.isFile() || !e.name.endsWith(".md")) continue;
      if (e.name.startsWith(`${storyId}-`))
        return path.join("backlog", backlogModule, dir, e.name).replace(/\\/g, "/");
    }
  }
  return null;
}

/**
 * If the same story id exists in multiple module backlogs, returns the first match (rare).
 */
function findModuleContainingStory(storyId) {
  if (!storyId) return null;
  const backlogRoot = path.join(REPO_ROOT, "backlog");
  if (!fs.existsSync(backlogRoot)) return null;
  const mods = fs
    .readdirSync(backlogRoot, { withFileTypes: true })
    .filter(
      (d) =>
        d.isDirectory() &&
        !d.name.startsWith("_") &&
        d.name !== "README.md",
    )
    .map((d) => d.name);
  for (const mod of mods) {
    if (findStoryPath(storyId, mod)) return mod;
  }
  return null;
}

/**
 * Resolve backlog module: env (--module) → single module in changed paths →
 * directory containing the story id → default lyo.
 */
function resolveBacklogModule(changedFiles, storyId) {
  const env = getEnvBacklogModule();
  if (env) return env;
  const fromPaths = inferBacklogModuleFromChangedFiles(changedFiles);
  if (fromPaths) return fromPaths;
  if (storyId) {
    const mod = findModuleContainingStory(storyId);
    if (mod) return mod;
  }
  return "lyo";
}

function runGit(args) {
  const result = spawnSync("git", args, {
    cwd: REPO_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${(result.stderr || "").trim()}`);
  }
  return (result.stdout || "").trim();
}

function runGitSafe(args) {
  try {
    const result = spawnSync("git", args, {
      cwd: REPO_ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (result.status !== 0) return null;
    return (result.stdout || "").trim();
  } catch {
    return null;
  }
}

function getChangedFiles() {
  const raw = runGit(["status", "--porcelain"]);
  if (!raw) return [];
  const files = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = line.match(/^(.{2})\s+(.+)$/);
    if (!m) continue;
    const status = m[1];
    const rest = m[2].trim();
    const paths = rest.includes(" -> ") ? rest.split(" -> ") : [rest];
    for (const p of paths) {
      files.push({ status, path: p.trim() });
    }
  }
  return files;
}

function inferStoryIdFromBranch() {
  const branch = runGitSafe(["rev-parse", "--abbrev-ref", "HEAD"]);
  if (!branch || branch === "main" || branch === "master" || branch === "develop")
    return null;
  const m = branch.match(/(feat|chore|spike|epic|bug)-(\d+)/i);
  return m ? `${m[1].toLowerCase()}-${m[2]}` : null;
}

function readStoryFrontmatter(storyPath) {
  if (!storyPath) return null;
  const abs = path.join(REPO_ROOT, storyPath);
  if (!fs.existsSync(abs)) return null;
  return parseFrontmatter(fs.readFileSync(abs, "utf8"));
}

function extractGoalFirstSentence(storyPath) {
  if (!storyPath) return null;
  const abs = path.join(REPO_ROOT, storyPath);
  if (!fs.existsSync(abs)) return null;
  const content = fs.readFileSync(abs, "utf8");
  const m = content.match(/##\s+Goal\s*\/?\s*Outcome\s*\r?\n([\s\S]*?)(?=\r?\n##\s+|$)/i);
  if (!m) return null;
  const text = m[1].replace(/\r?\n/g, " ").trim();
  const sentence = text.match(/^(.+?[.!])\s/);
  return sentence ? sentence[1] : text.substring(0, 200);
}

function extractAcceptanceCriteria(content) {
  const m = content.match(/##\s+Acceptance Criteria\s*\r?\n([\s\S]*?)(?=\r?\n##\s+|$)/i);
  if (!m) return [];
  const lines = m[1].split(/\r?\n/);
  const out = [];
  for (const line of lines) {
    const mm = line.match(/^\s*-\s*\[( |x|X)\]\s*(.+)\s*$/);
    if (!mm) continue;
    out.push({ checked: mm[1].toLowerCase() === "x", text: mm[2] });
  }
  return out;
}

function readStory(storyPath) {
  if (!storyPath) return null;
  const abs = path.join(REPO_ROOT, storyPath);
  if (!fs.existsSync(abs)) return null;
  const content = fs.readFileSync(abs, "utf8");
  const ac = extractAcceptanceCriteria(content);
  return {
    path: storyPath,
    acceptanceCriteria: ac,
    incompleteCount: ac.filter((x) => !x.checked).length,
  };
}

// --- area grouping for commit messages ---

const AREA_PATTERNS = [
  { pattern: /^services\/([^/]+)\//, label: (m) => m[1] },
  { pattern: /^packages\/([^/]+)\//, label: (m) => m[1] },
  { pattern: /^apps\/([^/]+)\//, label: (m) => m[1] },
  { pattern: /^lyolink\/|^cmd\/|^internal\//, label: () => "lyolink" },
  { pattern: /^gen\//, label: () => "proto-gen" },
  { pattern: /^backlog\//, label: () => "backlog" },
  { pattern: /^docs\//, label: () => "docs" },
  { pattern: /^config\//, label: () => "config" },
  { pattern: /^shared\//, label: () => "shared" },
  { pattern: /^scripts\//, label: () => "scripts" },
];

function groupFilesByArea(changedFiles) {
  const areas = new Map();
  for (const f of changedFiles) {
    let area = "root";
    for (const { pattern, label } of AREA_PATTERNS) {
      const m = f.path.match(pattern);
      if (m) {
        area = label(m);
        break;
      }
    }
    if (!areas.has(area)) areas.set(area, []);
    areas.get(area).push(f.path);
  }
  return areas;
}

function inferTypeFromChanges(changedFiles) {
  const hasCode = changedFiles.some(
    (f) =>
      !f.path.startsWith("docs/") &&
      !f.path.startsWith("backlog/") &&
      !f.path.startsWith("scripts/"),
  );
  if (hasCode) return "feat";
  const hasDocs = changedFiles.some((f) => f.path.startsWith("docs/"));
  if (hasDocs) return "docs";
  return "chore";
}

function inferScope(changedFiles, storyFm) {
  if (storyFm && storyFm.pillar) {
    const pillarScopes = {
      auth: "auth",
      storage: "storage",
      lyolink: "lyolink",
      workspace: "workspace",
      gateway: "gateway",
      platform: "platform",
      quality: "quality",
    };
    if (pillarScopes[storyFm.pillar]) return pillarScopes[storyFm.pillar];
  }
  const areas = groupFilesByArea(changedFiles);
  const serviceAreas = [...areas.keys()].filter(
    (a) => !["backlog", "docs", "config", "root", "scripts"].includes(a),
  );
  if (serviceAreas.length === 1) return serviceAreas[0];
  if (serviceAreas.length > 1) return serviceAreas[0];
  if (areas.has("backlog")) return "backlog";
  if (areas.has("docs")) return "docs";
  return "repo";
}

function shortenTitle(title, maxLen = 72) {
  if (!title || title.length <= maxLen) return title || "";
  return title.substring(0, maxLen - 3) + "...";
}

function makeCommitMessage(storyId, changedFiles, story, storyFm) {
  const type = inferTypeFromChanges(changedFiles);
  const scope = inferScope(changedFiles, storyFm);
  const title = storyFm && storyFm.title ? shortenTitle(storyFm.title, 60) : null;

  const subject =
    storyId && title
      ? `${type}(${scope}): ${title} (${storyId})`
      : storyId
        ? `${type}(${scope}): ${storyId}`
        : `${type}(${scope}): prepare changes for commit`;

  const areas = groupFilesByArea(changedFiles);
  const bullets = [];
  for (const [area, files] of areas) {
    if (files.length <= 2) {
      for (const f of files) bullets.push(`- ${area}: ${path.basename(f)}`);
    } else {
      bullets.push(`- ${area}: ${files.length} files`);
    }
  }
  if (story && story.path) bullets.push(`- story: ${story.path}`);

  return `${subject}\n\n${bullets.join("\n")}`;
}

function makePrBody(storyId, changedFiles, storyFm, storyPath) {
  const goalSentence = extractGoalFirstSentence(storyPath);
  const areas = groupFilesByArea(changedFiles);
  const areaBullets = [...areas.entries()].map(
    ([area, files]) =>
      `- **${area}**: ${files.length} file${files.length > 1 ? "s" : ""}`,
  );

  const lines = [
    `## Summary`,
    goalSentence || `Changes for ${storyId || "non-story work"}.`,
    ``,
    `## Changes`,
    ...areaBullets,
    ``,
  ];

  if (storyId) {
    lines.push(`## Story`, `Story: ${storyId}`, ``);
    if (storyPath) lines.push(`Path: \`${storyPath}\``, ``);
  }

  return lines.join("\n");
}

function makeProjectHistoryEntry(storyId, changedFiles, storyFm, backlogModule) {
  const date = new Date().toISOString().slice(0, 10);
  const type = storyFm ? storyFm.type || "chore" : inferTypeFromChanges(changedFiles);
  const pillar = (storyFm && storyFm.pillar) || "";
  const title = (storyFm && storyFm.title) || storyId || "Untitled changes";

  const areas = groupFilesByArea(changedFiles);
  const services = [...areas.keys()].filter(
    (a) =>
      !["backlog", "docs", "config", "root", "scripts", "shared", "proto-gen"].includes(
        a,
      ),
  );

  const fm = [
    "---",
    `date: ${date}`,
    `story_id: ${storyId || "null"}`,
    `backlog_module: ${backlogModule}`,
    `title: "${title.replace(/"/g, '\\"')}"`,
    `type: ${type}`,
    pillar ? `pillar: ${pillar}` : null,
    services.length ? `services: [${services.join(", ")}]` : null,
    "---",
  ]
    .filter(Boolean)
    .join("\n");

  const bullets = [...areas.entries()].map(
    ([area, files]) =>
      `- **${area}:** ${files.length} file${files.length > 1 ? "s" : ""} changed`,
  );

  const body =
    bullets.join("\n") + "\n- **Status:** Draft — review and adjust before committing.\n";
  const slug = storyId || "changes";
  const filename = `${date}_${slug}.md`;
  const HISTORY_DIR = path.join(
    REPO_ROOT,
    "docs",
    "project-history",
    backlogModule,
  );
  const relPath = path
    .join("docs", "project-history", backlogModule, filename)
    .replace(/\\/g, "/");

  return {
    filename,
    content: `${fm}\n\n${body}\n`,
    dir: HISTORY_DIR,
    relativePath: relPath,
    backlogModule,
  };
}

function buildPrepareReport(explicitStoryId = "") {
  const changedFiles = getChangedFiles();
  const diffStat = runGit(["diff", "--stat"]);
  const inferredFromFiles = inferStoryIdFromFiles(changedFiles);
  const inferredFromBranch = inferStoryIdFromBranch();
  const inferredStoryId = inferredFromFiles || inferredFromBranch;
  const storyId = explicitStoryId || inferredStoryId;
  const backlogModule = resolveBacklogModule(changedFiles, storyId);
  const storyPath = findStoryPath(storyId, backlogModule);
  const story = readStory(storyPath);
  const storyFm = readStoryFrontmatter(storyPath);
  const commitMessage = makeCommitMessage(storyId, changedFiles, story, storyFm);
  const prBody = makePrBody(storyId, changedFiles, storyFm, storyPath);
  const historyEntry = storyId
    ? makeProjectHistoryEntry(storyId, changedFiles, storyFm, backlogModule)
    : null;

  return {
    inferredStoryId,
    inferenceSource: inferredFromFiles ? "files" : inferredFromBranch ? "branch" : null,
    storyId: storyId || null,
    backlogModule,
    story,
    storyFm: storyFm || null,
    changedFiles,
    diffStat,
    commitMessage,
    prBody,
    historyEntry,
    ready: story ? story.incompleteCount === 0 : true,
  };
}

module.exports = {
  buildPrepareReport,
};
