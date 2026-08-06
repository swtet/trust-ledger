"use strict";

require("./apply-module-argv.js")();

const fs = require("fs");
const path = require("path");
const { success, failure, printJsonLine } = require("./contract.js");
const { BACKLOG_DIR, ITEM_FOLDERS, getExpectedStatus, scanItems } = require("./lib.js");

function getTodayDate() {
  return new Date().toISOString().slice(0, 10);
}

function wrapError(context, err) {
  return new Error(`${context}: ${err.message}`);
}

function parseArgs(argv) {
  const id = argv[2];
  const targetFolder = argv[3];
  if (!id || !targetFolder) {
    throw new Error("Usage: node backlog/lyo/_scripts/move-item.js <id> <target-folder>");
  }
  return { id, targetFolder };
}

function validateTargetFolder(targetFolder) {
  if (!ITEM_FOLDERS.includes(targetFolder)) {
    throw new Error(
      `Invalid target folder: ${targetFolder}. Use one of: ${ITEM_FOLDERS.join(", ")}`,
    );
  }
}

function findItemById(id) {
  const matches = scanItems().filter((item) =>
    item.base === `${id}.md` || item.base.startsWith(`${id}-`),
  );
  if (matches.length === 0) {
    throw new Error(`Item not found for id: ${id}`);
  }
  if (matches.length > 1) {
    throw new Error(`Multiple items found for id: ${id}`);
  }
  return matches[0];
}

function readOrder(folder) {
  const orderPath = path.join(BACKLOG_DIR, folder, ".order");
  if (!fs.existsSync(orderPath)) return { orderPath, ids: [] };
  const raw = fs.readFileSync(orderPath, "utf8");
  return {
    orderPath,
    ids: raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean),
  };
}

function writeOrder(orderPath, ids) {
  fs.writeFileSync(orderPath, ids.length > 0 ? `${ids.join("\n")}\n` : "", "utf8");
}

function updateOrderFiles(id, sourceFolder, targetFolder) {
  const source = readOrder(sourceFolder);
  const target = readOrder(targetFolder);

  const nextSourceIds = source.ids.filter((entry) => entry !== id);
  const nextTargetIds = target.ids.filter((entry) => entry !== id);
  nextTargetIds.push(id);

  writeOrder(source.orderPath, nextSourceIds);
  writeOrder(target.orderPath, nextTargetIds);
}

function updateFrontmatter(content, updates) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) throw new Error("Frontmatter block not found");

  let lines = match[1].split(/\r?\n/);
  if (updates.removeDesignStage) {
    lines = lines.filter((line) => !/^design_stage:\s*/.test(line));
  }

  let sawStatus = false;
  let sawLastUpdated = false;
  const nextLines = lines.map((line) => {
    if (/^status:\s*/.test(line)) {
      sawStatus = true;
      return `status: ${updates.status}`;
    }
    if (/^last_updated:\s*/.test(line)) {
      sawLastUpdated = true;
      return `last_updated: ${updates.lastUpdated}`;
    }
    return line;
  });

  if (!sawStatus) nextLines.push(`status: ${updates.status}`);
  if (!sawLastUpdated) nextLines.push(`last_updated: ${updates.lastUpdated}`);

  const updatedFrontmatter = `---\n${nextLines.join("\n")}\n---`;
  return content.replace(match[0], updatedFrontmatter);
}

function main() {
  try {
    const { id, targetFolder } = parseArgs(process.argv);
    validateTargetFolder(targetFolder);

    const item = findItemById(id);
    if (item.dir === targetFolder) {
      throw new Error(`Item ${id} is already in ${targetFolder}`);
    }

    const sourcePath = path.join(BACKLOG_DIR, item.relPath);
    const targetPath = path.join(BACKLOG_DIR, targetFolder, item.base);

    const targetStatus = getExpectedStatus(targetFolder);
    if (!targetStatus) {
      throw new Error(`No status mapping configured for folder: ${targetFolder}`);
    }

    const originalContent = fs.readFileSync(sourcePath, "utf8");
    const updatedContent = updateFrontmatter(originalContent, {
      status: targetStatus,
      lastUpdated: getTodayDate(),
      removeDesignStage: item.dir === "01-design-refinement" && targetFolder !== "01-design-refinement",
    });

    fs.renameSync(sourcePath, targetPath);
    fs.writeFileSync(targetPath, updatedContent, "utf8");
    updateOrderFiles(id, item.dir, targetFolder);

    const relPath = path.relative(process.cwd(), targetPath).replace(/\\/g, "/");
    printJsonLine(
      success("move-item", {
        path: relPath,
        id,
        sourceFolder: item.dir,
        targetFolder,
      }),
    );
    process.exit(0);
  } catch (err) {
    const wrapped = wrapError("Failed to move item", err);
    process.stderr.write(wrapped.message + "\n");
    printJsonLine(failure("move-item", "MOVE_ITEM_FAILED", wrapped.message));
    process.exit(1);
  }
}

main();
