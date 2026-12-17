import { spawnSync } from 'node:child_process';

const res = spawnSync('npx', ['tsx', 'server.ts'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, NODE_ENV: 'production', ENV: 'production' },
});
process.exit(res.status ?? 0);
