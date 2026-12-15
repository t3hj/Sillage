// Atomic file writes for generated catalogue and photo files.
//
// The refresh pipeline runs unattended and rewrites multi-megabyte JSON
// in place. A plain writeFileSync truncates the target first, so a
// timeout, crash or full disk mid-write leaves a half-written catalogue
// or photo manifest behind for the next step (or the deploy) to read.
// Writing to a temporary file in the same directory and renaming over
// the target means readers only ever see the old file or the new one.
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

let counter = 0;

/** Write `content` to `path` atomically (same-directory temp + rename). */
export function writeFileAtomic(path, content) {
  const dir = dirname(path);
  mkdirSync(dir, { recursive: true });
  const temporary = join(
    dir,
    `.${basename(path)}.${process.pid}.${counter++}.tmp`,
  );
  try {
    writeFileSync(temporary, content);
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}
