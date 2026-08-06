"use strict";

require("./apply-module-argv.js")();

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { success, failure, printJsonLine } = require("./contract.js");
const { BACKLOG_DIR, BACKLOG_MODULE, getTypePrefix } = require("./lib.js");

const TEMPLATE_PATH = path.join(BACKLOG_DIR, "_templates", "item.md");
const INBOX_DIR = path.join(BACKLOG_DIR, "00-inbox");
const ORDER_PATH = path.join(INBOX_DIR, ".order");
const NEXT_ID_SCRIPT_PATH = path.join(__dirname, "next-id.js");

function getTodayDate() {
  return new Date().toISOString().slice(0, 10);
}

function normalizeWords(input) {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/[-_]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function slugFromTitle(title) {
  const words = normalizeWords(title);
  const candidateWords = words.slice(0, 6);
  const minWords = 3;
  const selectedWords =
    candidateWords.length >= minWords ? candidateWords : words.slice(0, minWords);
  let slug = selectedWords.join("-").replace(/-+/g, "-");
  if (slug.length > 40) slug = slug.slice(0, 40).replace(/-+$/g, "");
  if (!slug) return "untitled-item";
  return slug;
}

function getNextId(type) {
  const result = spawnSync(process.execPath, [NEXT_ID_SCRIPT_PATH, type], {
    cwd: process.cwd(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, BACKLOG_MODULE },
  });
  if (result.status !== 0) {
    const errorMessage = result.stderr && result.stderr.trim()
      ? result.stderr.trim()
      : `next-id exited with status ${result.status}`;
    throw new Error(errorMessage);
  }

  const stdout = (result.stdout || "").trim();
  const lines = stdout.split(/\r?\n/);
  for (const line of lines) {
    try {
      const parsed = JSON.parse(line);
      if (parsed && parsed.ok === false) {
        throw new Error(parsed.error && parsed.error.message ? parsed.error.message : "next-id failed");
      }
      if (parsed && parsed.data && typeof parsed.data.id === "string") return parsed.data.id;
    } catch {
      // Ignore non-JSON lines and continue.
    }
  }
  throw new Error("next-id output did not contain a JSON line with id");
}

function fillTemplate(template, fields) {
  return template
    .replace(/^title:\s*".*"$/m, `title: "${fields.title.replace(/"/g, '\\"')}"`)
    .replace(/^type:\s*[^\n]*$/m, `type: ${fields.type}                    # feature | bug | chore | spike | epic`)
    .replace(/^id:\s*".*"$/m, `id: "${fields.id}"`)
    .replace(/^last_updated:\s*[^\n]*$/m, `last_updated: ${fields.lastUpdated}`)
    .replace(/^- \[ \]\s*$/m, "- [ ] None at this time.")
    .replace(/^- \s*$/m, `- ${fields.id} (created via backlog:create-item)`)
    .replace(/^- YYYY-MM-DD: Created$/m, `- ${fields.lastUpdated}: Created`);
}

function appendOrder(id) {
  if (!fs.existsSync(ORDER_PATH)) return;
  const raw = fs.readFileSync(ORDER_PATH, "utf8");
  const lines = raw.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.includes(id)) return;
  lines.push(id);
  fs.writeFileSync(ORDER_PATH, `${lines.join("\n")}\n`, "utf8");
}

function main() {
  const type = process.argv[2];
  const title = process.argv[3];

  if (!type || !title) {
    const msg =
      'Usage: node backlog/lyo/_scripts/create-item.js [--module <id>] <type> "<title>"';
    process.stderr.write(msg + "\n");
    printJsonLine(failure("create-item", "INVALID_ARGS", msg));
    process.exit(1);
  }

  if (!getTypePrefix(type)) {
    const msg = `Invalid type: ${type}. Use one of: feature, bug, chore, spike, epic.`;
    process.stderr.write(msg + "\n");
    printJsonLine(failure("create-item", "INVALID_TYPE", msg));
    process.exit(1);
  }

  try {
    if (!fs.existsSync(TEMPLATE_PATH)) {
      throw new Error(`Template not found: ${TEMPLATE_PATH}`);
    }
    if (!fs.existsSync(INBOX_DIR)) {
      throw new Error(`Inbox folder not found: ${INBOX_DIR}`);
    }

    const id = getNextId(type);
    const slug = slugFromTitle(title);
    const fileName = `${id}-${slug}.md`;
    const itemPath = path.join(INBOX_DIR, fileName);
    if (fs.existsSync(itemPath)) {
      throw new Error(`Target item already exists: ${itemPath}`);
    }

    const template = fs.readFileSync(TEMPLATE_PATH, "utf8");
    const lastUpdated = getTodayDate();
    const content = fillTemplate(template, { id, title, type, lastUpdated });
    fs.writeFileSync(itemPath, content, "utf8");
    appendOrder(id);

    const relPath = path.relative(process.cwd(), itemPath).replace(/\\/g, "/");
    printJsonLine(
      success("create-item", { path: relPath, id, type, title, slug }),
    );
    process.exit(0);
  } catch (err) {
    const msg = `Failed to create item: ${err.message}`;
    process.stderr.write(msg + "\n");
    printJsonLine(failure("create-item", "CREATE_ITEM_FAILED", msg));
    process.exit(1);
  }
}

main();
