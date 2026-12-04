#!/usr/bin/env node
/**
 * Prisma generates its client into src/generated/prisma (see schema.prisma
 * `output`). `tsc` only emits .js for files under src that it compiles, and the
 * generated client is gitignored/excluded, so a plain `tsc` build leaves
 * dist/generated/prisma missing or stale. PM2 runs `node dist/server.js`, which
 * then silently uses an outdated client (e.g. a missing `category` field).
 *
 * This script mirrors the generated client into dist after every build.
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'src', 'generated', 'prisma');
const target = path.join(root, 'dist', 'generated', 'prisma');

if (!fs.existsSync(source)) {
  console.warn(
    `[copy-generated-prisma] No generated client at ${source}. Run "prisma generate" first.`
  );
  process.exit(0);
}

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.cpSync(source, target, { recursive: true });
console.log(`[copy-generated-prisma] Copied generated Prisma client to ${target}`);
