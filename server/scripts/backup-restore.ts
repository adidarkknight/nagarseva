import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { APP_CONFIG } from '../config';

function sha256File(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function createBackup(sourceDbPath = APP_CONFIG.dbPath, backupDir = './backups'): {
  backupPath: string;
  sha256: string;
  bytes: number;
} {
  const src = path.resolve(process.cwd(), sourceDbPath);
  if (!fs.existsSync(src)) {
    throw new Error(`Source database not found: ${src}`);
  }
  const dir = path.resolve(process.cwd(), backupDir);
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(dir, `nagarseva-${stamp}.db`);

  // Flush WAL into main DB before copying for consistent point-in-time backup
  const db = new DatabaseSync(src);
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } finally {
    db.close();
  }

  fs.copyFileSync(src, backupPath);
  const sha256 = sha256File(backupPath);
  fs.writeFileSync(`${backupPath}.sha256`, `${sha256}  ${path.basename(backupPath)}\n`, 'utf8');
  return { backupPath, sha256, bytes: fs.statSync(backupPath).size };
}

export function verifyAndRestoreBackup(backupPath: string, targetDbPath: string): {
  restored: boolean;
  integrityCheck: string;
  userCount: number;
  complaintCount: number;
} {
  const absBackup = path.resolve(process.cwd(), backupPath);
  const absTarget = path.resolve(process.cwd(), targetDbPath);
  const hashFile = `${absBackup}.sha256`;
  if (fs.existsSync(hashFile)) {
    const expected = fs.readFileSync(hashFile, 'utf8').trim().split(/\s+/)[0];
    const actual = sha256File(absBackup);
    if (expected !== actual) {
      throw new Error(`Backup checksum mismatch: expected ${expected}, got ${actual}`);
    }
  }

  fs.mkdirSync(path.dirname(absTarget), { recursive: true });
  for (const suffix of ['', '-wal', '-shm']) {
    if (fs.existsSync(`${absTarget}${suffix}`)) fs.unlinkSync(`${absTarget}${suffix}`);
  }
  fs.copyFileSync(absBackup, absTarget);

  const restoredDb = new DatabaseSync(absTarget);
  try {
    const integrity = (restoredDb.prepare('PRAGMA integrity_check;').get() as { integrity_check: string }).integrity_check;
    if (integrity !== 'ok') {
      throw new Error(`SQLite integrity check failed: ${integrity}`);
    }
    const userCount = (restoredDb.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
    const complaintCount = (restoredDb.prepare('SELECT COUNT(*) as c FROM complaints').get() as { c: number }).c;
    return { restored: true, integrityCheck: integrity, userCount, complaintCount };
  } finally {
    restoredDb.close();
  }
}

if (process.argv[1]?.endsWith('backup-restore.ts')) {
  const cmd = process.argv[2] || 'backup';
  if (cmd === 'backup') {
    const res = createBackup();
    console.log('Backup created:', res);
  } else if (cmd === 'restore') {
    const file = process.argv[3];
    const target = process.argv[4] || `${APP_CONFIG.dbPath}.restored`;
    if (!file) {
      console.error('Usage: tsx server/scripts/backup-restore.ts restore <backupFile> [targetDbPath]');
      process.exit(1);
    }
    const res = verifyAndRestoreBackup(file, target);
    console.log('Restore verified:', res);
  }
}
