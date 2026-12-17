import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const testFiles = [
  'server/core.test.ts',
  'server/adapters.test.ts',
  'server/authz.test.ts',
  'server/ws.test.ts',
  'server/f1.test.ts',
  'server/p0-webhooks-db.test.ts',
  'server/jobs-features.test.ts',
].filter((f) => fs.existsSync(f));

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nagarseva-tests-'));

try {
  for (const file of testFiles) {
    const dbPath = path.join(tmpDir, `${path.basename(file, '.ts')}.db`);
    for (const suffix of ['', '-wal', '-shm']) {
      fs.rmSync(`${dbPath}${suffix}`, { force: true });
    }
    console.log(`\n=== Running ${file} (DB: ${dbPath}) ===`);
    const res = spawnSync('npx', ['tsx', '--test', file], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: { ...process.env, DATABASE_PATH: dbPath, NODE_ENV: 'test', ENV: 'test' },
    });
    if (res.status !== 0) {
      process.exit(res.status || 1);
    }
  }
  console.log('\nAll backend test suites passed.');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
