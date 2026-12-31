import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { slimPhotos } from "./build-photos-index.mjs";
import { injectPhotoCredits, renderPhotoCredits } from "./build-photo-credits.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = resolve(root, "explorer/dist");
const output = resolve(root, "dist/client");
const collection = JSON.parse(readFileSync(resolve(source, "collection.json"), "utf8"));
if (!Array.isArray(collection.records) || collection.records.length !== 0) {
  throw new Error("Public Pages deployment requires an empty collection seed.");
}
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
cpSync(source, output, { recursive: true });
// Pipeline intermediates live in explorer/dist because the catalogue
// build reads and writes them there, but nothing shipped fetches them:
// the app loads the index/details pair and falls back to the all, extra,
// scento and core files. Do not deploy the rest.
for (const intermediate of ["catalogue-fragrance-hunter.json"]) {
  rmSync(resolve(output, intermediate), { force: true });
}
// The first-paint photo index is derived from the provenance manifest at
// deploy time, so an ingest that only updated photos.json still ships a
// matching index. photos.json itself stays deployed as the attribution
// and checksum record; the app just no longer downloads it up front.
const photos = JSON.parse(readFileSync(resolve(source, "photos.json"), "utf8"));
writeFileSync(
  resolve(output, "photos-index.json"),
  JSON.stringify(slimPhotos(photos)) + "\n",
);
// The data notice carries the full bottle-photo credits list, likewise
// regenerated from the manifest so it cannot deploy stale.
const catalogue = JSON.parse(
  readFileSync(resolve(source, "catalogue-all.json"), "utf8"),
).fragrances;
const noticePath = resolve(output, "data-notice.html");
writeFileSync(
  noticePath,
  injectPhotoCredits(
    readFileSync(noticePath, "utf8"),
    renderPhotoCredits(photos, catalogue),
  ),
);
writeFileSync(resolve(output, ".nojekyll"), "");
console.log("Sillage explorer prepared in dist/client");
