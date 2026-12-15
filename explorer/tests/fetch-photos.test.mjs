import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

// The deploy restores bottle photos with a stdlib Python script; its
// unittest suite runs here so `npm test` covers it with everything else.
test("fetch-photos.py restore tests pass", (t) => {
  const result = spawnSync(
    "python3",
    ["-m", "unittest", "discover", "-s", "explorer/tests", "-p", "test_fetch_photos.py"],
    { cwd: new URL("../../", import.meta.url).pathname, encoding: "utf8" },
  );
  if (result.error?.code === "ENOENT") {
    t.skip("python3 is not available");
    return;
  }
  assert.equal(result.status, 0, result.stderr || result.stdout);
});
