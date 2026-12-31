// Full bottle-photo credits for the data notice, generated from the
// provenance manifest so the page can never drift from what ships.
//
// explorer/dist/photos.json is the record of truth. Each scent profile
// already credits its own photo, but attribution that only exists
// behind 134 separate profile views is easy to miss and impossible to
// audit in one place. This renders every photographed entry — credit,
// licence (linked where recorded) or an explicit "licence not
// recorded" for the legacy pool, and the source page — into
// data-notice.html between the markers below. Nothing is invented:
// a field the manifest does not carry is reported as not recorded.
//
//   node scripts/build-photo-credits.mjs   # rewrites the committed page
//
// The Pages build regenerates the same section into the deploy output,
// so a photo ingest that updates photos.json can never deploy a stale
// credits list.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const CREDITS_START = "<!-- photo-credits:start -->";
export const CREDITS_END = "<!-- photo-credits:end -->";

const esc = (value) =>
  String(value ?? "").replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
const https = (value) =>
  typeof value === "string" && /^https:\/\/\S+$/.test(value.trim())
    ? value.trim()
    : "";

export function renderPhotoCredits(photos, catalogue) {
  const byId = new Map((catalogue ?? []).map((entry) => [entry.id, entry]));
  const photographed = Object.entries(photos ?? {})
    .filter(([, photo]) => photo?.path)
    .map(([id, photo]) => ({ id, photo, entry: byId.get(id) }))
    .sort((a, b) =>
      `${a.entry?.brand ?? ""} ${a.entry?.name ?? a.id}`.localeCompare(
        `${b.entry?.brand ?? ""} ${b.entry?.name ?? b.id}`,
      ),
    );
  const licensed = photographed.filter(({ photo }) => photo.licence).length;
  const legacy = photographed.length - licensed;
  const rows = photographed.map(({ id, photo, entry }) => {
    const title = entry ? `${entry.brand} ${entry.name}` : id;
    const licence = photo.licence
      ? https(photo.licenceUrl)
        ? `<a href="${esc(https(photo.licenceUrl))}">${esc(photo.licence)}</a>`
        : esc(photo.licence)
      : "licence not recorded (legacy photo)";
    const source = https(photo.source)
      ? ` · <a href="${esc(https(photo.source))}">source</a>`
      : "";
    return `<li><b>${esc(title)}</b> — ${esc(photo.credit || "credit not recorded")} · ${licence}${source}</li>`;
  });
  return [
    CREDITS_START,
    `<section class="photo-credits"><h2>Bottle photo credits</h2>`,
    `<p>${photographed.length} catalogue entries carry a verified bottle photo: ` +
      `${licensed} with a recorded licence and ${legacy} legacy photos whose licence ` +
      `was not recorded. Every other entry shows a designed monogram tile, never a ` +
      `stand-in bottle. This list is generated from the photo manifest; each scent ` +
      `profile carries the same credit beside its photo.</p>`,
    `<ul>${rows.join("")}</ul></section>`,
    CREDITS_END,
  ].join("");
}

export function injectPhotoCredits(html, section) {
  const start = html.indexOf(CREDITS_START);
  const end = html.indexOf(CREDITS_END);
  if (start !== -1 && end > start) {
    return html.slice(0, start) + section + html.slice(end + CREDITS_END.length);
  }
  const anchor = '<a class="button outline" href="./#collection">';
  if (!html.includes(anchor)) {
    throw new Error("data-notice.html: credits anchor not found");
  }
  return html.replace(anchor, `${section}${anchor}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const photos = JSON.parse(
    readFileSync(resolve(root, "explorer/dist/photos.json"), "utf8"),
  );
  const catalogue = JSON.parse(
    readFileSync(resolve(root, "explorer/dist/catalogue-all.json"), "utf8"),
  ).fragrances;
  const page = resolve(root, "explorer/dist/data-notice.html");
  writeFileSync(
    page,
    injectPhotoCredits(
      readFileSync(page, "utf8"),
      renderPhotoCredits(photos, catalogue),
    ),
  );
  console.log("data-notice.html photo credits regenerated");
}
