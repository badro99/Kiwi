/* tools/sqlite-copy.mjs · the content of a test database as the bytes of its file.
 *
 * DatabaseSync.serialize is the direct way. A Node whose node:sqlite does not
 * have it (v24.15.0) goes through a temporary file (VACUUM INTO): same tables,
 * rows and indexes. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function imageOf(db) {
  if (typeof db.serialize === 'function') return db.serialize();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiwi-sqlite-copy-'));
  try {
    const file = path.join(dir, 'image.db');
    db.prepare('VACUUM INTO ?').run(file);
    return fs.readFileSync(file);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
