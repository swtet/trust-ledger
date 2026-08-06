"use strict";

require("./apply-module-argv.js")();

const { success, failure, printJsonLine } = require("./contract.js");
const { buildPrepareReport } = require("./prepare-commit-lib.js");

function parseArgs(argv) {
  const args = argv.slice(2).filter((a) => a !== "--");
  let storyId = "";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--story" && args[i + 1]) {
      storyId = args[i + 1].trim();
      i++;
      continue;
    }
    const m = args[i].match(/^--story=(.+)$/);
    if (m) {
      storyId = m[1].trim();
    }
  }
  return { storyId };
}

function main() {
  try {
    const { storyId } = parseArgs(process.argv);
    const report = buildPrepareReport(storyId);
    printJsonLine(
      success("prepare-to-commit", report),
    );
    process.exit(report.ready ? 0 : 1);
  } catch (err) {
    const msg = `prepare-to-commit failed: ${err.message}`;
    process.stderr.write(msg + "\n");
    printJsonLine(failure("prepare-to-commit", "PREPARE_COMMIT_FAILED", msg));
    process.exit(1);
  }
}

main();
