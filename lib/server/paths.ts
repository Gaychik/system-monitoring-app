import path from "node:path";
import { getDataDir } from "@/lib/server/env";

export function resolveDataDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), getDataDir());
}

export function resolveUploadsDir(): string {
  return path.join(resolveDataDir(), "uploads");
}
