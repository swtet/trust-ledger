"use strict";

/**
 * Add effort + pillar to item frontmatter when missing (heuristic bootstrap).
 * Run from repo root: node backlog/lyo/_scripts/backfill-effort-pillar.js
 * Dry-run: node backlog/lyo/_scripts/backfill-effort-pillar.js --dry-run
 */

require("./apply-module-argv.js")();

const fs = require("fs");
const path = require("path");
const { success, failure, printJsonLine } = require("./contract.js");
const { BACKLOG_DIR, scanItems, parseFrontmatter, isEpicType } = require("./lib.js");

function inferPillar(fm) {
  const labels = Array.isArray(fm.labels) ? fm.labels.map(String) : [];
  const L = new Set(labels.map((x) => x.toLowerCase()));
  const titleLower = String(fm.title || "").toLowerCase();
  if (
    titleLower.includes("http app") ||
    titleLower.includes("gateway") ||
    L.has("http-apps")
  ) {
    return "gateway";
  }
  if (
    L.has("workspace") ||
    L.has("plugins") ||
    (L.has("tenant-admin") && (L.has("ui") || titleLower.includes("workspace")))
  ) {
    return "workspace";
  }
  if (L.has("lyolink") || L.has("filesystem") || (L.has("mounts") && L.has("storage"))) {
    return "lyolink";
  }
  if (L.has("storage") || L.has("file-service") || L.has("webdav") || L.has("smb")) {
    return "storage";
  }
  if (
    L.has("auth") ||
    L.has("keycloak") ||
    L.has("rbac") ||
    L.has("oauth") ||
    L.has("jwt") ||
    L.has("idp")
  ) {
    return "auth";
  }
  if (L.has("broker") || L.has("routing")) return "platform";
  if (L.has("settings") || L.has("settings-service") || L.has("settings-store")) {
    return "platform";
  }
  if (L.has("pki") || L.has("tls") || L.has("cert")) return "platform";
  if (L.has("testing") || L.has("quality")) return "quality";
  if (L.has("sdk") || L.has("openapi") || L.has("architecture")) return "platform";
  if (L.has("security")) return "auth";
  if (L.has("web-ui") || L.has("ui")) return "workspace";
  return "platform";
}

function inferEffort(fm) {
  if (isEpicType(fm)) return "XL";
  const t = String(fm.type || "");
  if (t === "spike") return "M";
  if (t === "chore") {
    const title = String(fm.title || "").toLowerCase();
    if (title.includes("infrastructure") || title.includes("architecture doc")) return "L";
    if (title.includes("script") || title.includes("audit")) return "S";
    return "M";
  }
  const title = String(fm.title || "").toLowerCase();
  if (
    title.includes("integration") ||
    title.includes("gateway") ||
    title.includes("oauth") ||
    title.includes("exchange")
  ) {
    return "L";
  }
  if (title.includes("service") && !title.includes("script")) return "L";
  if (title.includes("ui") || title.includes("handler") || title.includes("sdk")) return "M";
  return "M";
}

function patchFrontmatter(content, fm) {
  const m = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  let inner = m[1];
  const hasEffort = /^effort:\s/m.test(inner);
  const hasPillar = /^pillar:\s/m.test(inner);
  if (hasEffort && hasPillar) return null;
  let add = "";
  if (!hasEffort) add += `\neffort: ${inferEffort(fm)}`;
  if (!hasPillar) add += `\npillar: ${inferPillar(fm)}`;
  inner = inner.trimEnd() + add;
  return (
    content.slice(0, m.index) + "---\n" + inner + "\n---" + content.slice(m.index + m[0].length)
  );
}

function main() {
  try {
    const dryRun = process.argv.includes("--dry-run");
    let updated = 0;
    const candidates = [];
    for (const { relPath } of scanItems()) {
      const fullPath = path.join(BACKLOG_DIR, relPath);
      const content = fs.readFileSync(fullPath, "utf8");
      const fm = parseFrontmatter(content);
      if (!fm.id) continue;
      const next = patchFrontmatter(content, fm);
      if (!next) continue;
      candidates.push(relPath);
      if (!dryRun) fs.writeFileSync(fullPath, next, "utf8");
      updated++;
    }
    printJsonLine(
      success("backfill-effort-pillar", { updated, dryRun, candidates }),
    );
  } catch (err) {
    const msg = `backfill-effort-pillar failed: ${err.message}`;
    process.stderr.write(msg + "\n");
    printJsonLine(failure("backfill-effort-pillar", "BACKFILL_FAILED", msg));
    process.exit(1);
  }
}

main();
