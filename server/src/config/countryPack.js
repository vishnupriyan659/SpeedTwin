import fs from 'fs';
import path from 'path';
import { env } from './env.js';

let cachedPacks = {};

export function loadCountryPack(countryCode = 'india') {
  const key = countryCode.toLowerCase();
  if (cachedPacks[key]) {
    return structuredClone(cachedPacks[key]);
  }
  const filePath = path.join(env.ROOT_DIR, 'country-packs', `${key}.json`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Country pack not found: ${key}`);
  }
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  cachedPacks[key] = parsed;
  return structuredClone(parsed);
}

export function clearCountryPackCache() {
  cachedPacks = {};
}
