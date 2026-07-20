import { homedir } from "node:os";
import { join } from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const DIR = join(homedir(), ".chaya-kitchen-bridge");
const FILE = join(DIR, "config.json");

export async function loadConfig() {
  try {
    const raw = await readFile(FILE, "utf8");
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export async function saveConfig(patch) {
  await mkdir(DIR, { recursive: true });
  const prev = await loadConfig();
  const next = { ...prev, ...patch, updated_at: new Date().toISOString() };
  await writeFile(FILE, JSON.stringify(next, null, 2), "utf8");
  return next;
}

export function configPath() {
  return FILE;
}
