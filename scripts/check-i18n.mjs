#!/usr/bin/env node
/**
 * Checks that every translation key referenced by index.html exists in
 * src/i18n/es.json and is non-empty. Also reports stale non-meta keys.
 *
 * Usage: npm run check:i18n
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const es = JSON.parse(readFileSync(resolve(root, 'src/i18n/es.json'), 'utf8'));

const referenced = new Set();

for (const match of html.matchAll(/data-i18n(?:-html)?="([^"]+)"/g)) {
  referenced.add(match[1]);
}
for (const match of html.matchAll(/data-i18n-attr="([^"]+)"/g)) {
  for (const part of match[1].split(',')) {
    const separator = part.indexOf(':');
    const key = part.slice(separator + 1).trim();
    if (key) referenced.add(key);
  }
}

const flat = new Map();
function walk(value, prefix) {
  if (typeof value === 'string') {
    flat.set(prefix, value);
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      walk(child, prefix ? `${prefix}.${key}` : key);
    }
  }
}
walk(es, '');

const missing = [...referenced].filter((key) => !flat.has(key)).sort();
const empty = [...referenced].filter((key) => flat.has(key) && flat.get(key).trim() === '').sort();
const unused = [...flat.keys()].filter((key) => !referenced.has(key) && !key.startsWith('meta.')).sort();

const report = (label, values) => {
  if (values.length === 0) return;
  console.log(`${label} (${values.length}):`);
  for (const value of values) console.log(`  - ${value}`);
};

report('Missing from es.json', missing);
report('Empty in es.json', empty);
report('Not referenced by index.html (non-meta)', unused);

if (missing.length > 0 || empty.length > 0) {
  console.error('\ni18n check failed.');
  process.exit(1);
}

console.log(`i18n OK — ${referenced.size} keys referenced, ${flat.size} keys in es.json (meta included).`);
