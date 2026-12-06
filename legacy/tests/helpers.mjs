// Shared helpers for the Node tests: load site/data as a bundle.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_FILES, indexBundle } from '../site/js/data.js';

export function loadBundleFromDisk(dir = 'site/data') {
  const bundle = {};
  for (const name of DATA_FILES) bundle[name] = JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8'));
  return bundle;
}
export const clone = o => JSON.parse(JSON.stringify(o));
export const loadData = () => indexBundle(loadBundleFromDisk());
