const fs = require("fs");
const path = require("path");
const { PROJECTS, projectArchiveDir } = require("./paths");

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

/**
 * Copy current project files into archive/<yearMonth>/ before/after a monthly run.
 * Skips missing files. Does not overwrite an existing archive file unless force=true.
 */
function snapshotProject(projectKey, yearMonth, fileNames, { force = false } = {}) {
  const projectDir = PROJECTS[projectKey];
  if (!projectDir) throw new Error(`Unknown project: ${projectKey}`);
  if (!yearMonth || !/^\d{4}-\d{2}$/.test(yearMonth)) {
    throw new Error(`yearMonth must be YYYY-MM, got: ${yearMonth}`);
  }

  const archiveDir = projectArchiveDir(projectKey, yearMonth);
  ensureDir(archiveDir);

  let copied = 0;
  for (const name of fileNames) {
    const src = path.join(projectDir, name);
    if (!fs.existsSync(src)) continue;
    const dest = path.join(archiveDir, name);
    if (fs.existsSync(dest) && !force) continue;
    fs.copyFileSync(src, dest);
    copied++;
  }
  return { archiveDir, copied };
}

function writeTextAndSnapshot(projectKey, yearMonth, fileName, contents) {
  const projectDir = PROJECTS[projectKey];
  ensureDir(projectDir);
  const latestPath = path.join(projectDir, fileName);
  fs.writeFileSync(latestPath, contents);
  snapshotProject(projectKey, yearMonth, [fileName], { force: true });
  return latestPath;
}

module.exports = {
  ensureDir,
  snapshotProject,
  writeTextAndSnapshot,
};
