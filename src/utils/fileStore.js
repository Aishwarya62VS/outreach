import { promises as fs } from 'fs';
import path from 'path';
import { log } from './logger.js';

const DEFAULT_DATA_DIR = 'data';

/**
 * Ensure the target directory exists.
 * @param {string} [dir=DEFAULT_DATA_DIR]
 * @returns {Promise<string>}
 */
export async function ensureDirectoryExists(dir = DEFAULT_DATA_DIR) {
  const fullPath = path.resolve(process.cwd(), dir);
  await fs.mkdir(fullPath, { recursive: true });
  return fullPath;
}

/**
 * Save JSON data to a file under the data directory.
 * @param {string} filename
 * @param {*} data
 * @param {string} [dir=DEFAULT_DATA_DIR]
 * @returns {Promise<string>}
 */
export async function saveJson(filename, data, dir = DEFAULT_DATA_DIR) {
  const baseDir = await ensureDirectoryExists(dir);
  const filePath = path.isAbsolute(filename) ? filename : path.resolve(baseDir, filename);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
  log.info(`Saved JSON to ${filePath}`);
  return filePath;
}

