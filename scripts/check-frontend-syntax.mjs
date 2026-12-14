// Syntax-checks every JavaScript file served from public/ with node --check.
// Zero dependencies. Exit 1 if any file fails to parse.
import { execFileSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

async function listJsFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listJsFiles(path)));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(path);
    }
  }
  return files;
}

const publicDir = join(process.cwd(), 'public');
const files = (await listJsFiles(publicDir)).sort();
const failures = [];
for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch {
    failures.push(file);
  }
}

if (failures.length > 0) {
  console.error(`frontend syntax check failed for ${failures.length} file(s):`);
  for (const file of failures) {
    console.error(`  ${file}`);
  }
  process.exit(1);
}

console.log(`frontend syntax ok (${files.length} files)`);
