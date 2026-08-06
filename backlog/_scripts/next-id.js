"use strict";

require("./apply-module-argv.js")();

const fs = require("fs");
const path = require("path");
const { success, failure, printJsonLine } = require("./contract.js");
const {
  BACKLOG_DIR,
  getTypePrefix,
  scanItems,
  parseId,
} = require("./lib.js");

const REGISTRY_PATH = path.join(BACKLOG_DIR, "_scripts", "registry.json");

function readRegistry() {
  if (!fs.existsSync(REGISTRY_PATH)) return null;
  const raw = fs.readFileSync(REGISTRY_PATH, "utf8");
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeRegistry(obj) {
  const dir = path.dirname(REGISTRY_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(REGISTRY_PATH, JSON.stringify(obj, null, 2) + "\n", "utf8");
}

function bootstrapRegistry() {
  const items = scanItems();
  let maxNum = 0;
  for (const { base } of items) {
    const id = base.replace(/\.md$/, "");
    const num = parseId(id);
    if (!Number.isNaN(num) && num > maxNum) maxNum = num;
  }
  const next = maxNum + 1;
  const reg = { next };
  writeRegistry(reg);
  return reg;
}

function main() {
  const type = process.argv[2];
  const prefix = getTypePrefix(type);
  if (!prefix) {
    const msg = `Invalid type: ${type}. Use one of: feature, bug, chore, spike, epic.`;
    process.stderr.write(msg + "\n");
    printJsonLine(failure("next-id", "INVALID_TYPE", msg));
    process.exit(1);
  }

  let reg = readRegistry();
  if (!reg || typeof reg.next !== "number") {
    reg = bootstrapRegistry();
  }

  const next = reg.next;
  const id = `${prefix}-${String(next).padStart(3, "0")}`;
  reg.next = next + 1;
  writeRegistry(reg);

  printJsonLine(
    success("next-id", { id, type, prefix, registryPath: REGISTRY_PATH }),
  );
  process.exit(0);
}

main();
