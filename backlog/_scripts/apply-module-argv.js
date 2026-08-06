"use strict";

/**
 * Strip optional `--module <id>` from process.argv and set process.env.BACKLOG_MODULE.
 * Must run before `require("./lib.js")` so BACKLOG_DIR resolves to backlog/<module>/.
 *
 * Usage: node <script> --module accord <...rest>
 */
function applyModuleArgv() {
  const idx = process.argv.indexOf("--module");
  if (idx >= 0 && process.argv[idx + 1]) {
    process.env.BACKLOG_MODULE = String(process.argv[idx + 1]).trim();
    process.argv.splice(idx, 2);
  }
}

module.exports = applyModuleArgv;
