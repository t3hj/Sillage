// Slim first-paint photo index, derived from the provenance manifest.
//
// explorer/dist/photos.json is the record of truth: source URL, checksum,
// retrieval date, barcode and match confidence for every verified bottle
// photo. The app itself only renders the file path, its dimensions and
// the credit/licence line, so shipping the whole manifest at first paint
// cost ~11 KB gzipped of provenance nobody sees. This derives
// photos-index.json with just the rendered fields; photos.json still
// ships alongside it (attribution and checksum verification unchanged),
// it is simply no longer on the critical path or in the precache.
//
//   node scripts/build-photos-index.mjs   # rewrites the committed index
//
// The Pages build also regenerates it into the deploy output, so a photo
// ingest that updates photos.json can never deploy a stale index.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PHOTO_INDEX_FIELDS = [
  "path",
  "width",
  "height",
  "credit",
  "source",
  "licence",
  "licenceUrl",
  "note",
  "status",
];

export function slimPhotos(photos) {
  const slim = {};
  for (const [id, photo] of Object.entries(photos)) {
    slim[id] = {};
    for (const field of PHOTO_INDEX_FIELDS) {
      if (photo[field] !== undefined) slim[id][field] = photo[field];
    }
  }
  return slim;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const photos = JSON.parse(
    readFileSync(resolve(root, "explorer/dist/photos.json"), "utf8"),
  );
  writeFileSync(
    resolve(root, "explorer/dist/photos-index.json"),
    JSON.stringify(slimPhotos(photos)) + "\n",
  );
  console.log(
    `photos-index.json written for ${Object.keys(photos).length} entries`,
  );
}
