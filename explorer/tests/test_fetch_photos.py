"""Tests for explorer/scripts/fetch-photos.py (stdlib unittest only).

Run directly with:
  python3 -m unittest discover -s explorer/tests -p test_fetch_photos.py
The node suite runs this file too (fetch-photos.test.mjs), so a broken
restore script fails the same gate as the rest of the pipeline.
"""
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from urllib.error import HTTPError

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "fetch-photos.py"
spec = importlib.util.spec_from_file_location("fetch_photos", SCRIPT)
fetch_photos = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fetch_photos)

IMAGE = b"\xff\xd8\xff" + b"bottle-bytes" * 100
DIGEST = hashlib.sha256(IMAGE).hexdigest()


class FakeResponse(io.BytesIO):
    def __init__(self, body, url="https://example.test/bottle.jpg"):
        super().__init__(body)
        self._url = url

    def geturl(self):
        return self._url

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()


def item(scent_id="dior-one", **overrides):
    info = {
        "path": f"assets/bottles/{scent_id}.jpg",
        "url": "https://example.test/bottle.jpg",
        "sha256": DIGEST,
    }
    info.update(overrides)
    return scent_id, info


class RestoreTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def restore(self, entry, opener, **kwargs):
        return fetch_photos.restore(
            entry, root=self.root, opener=opener, sleep=lambda _: None, **kwargs
        )

    def test_downloads_verifies_and_skips_on_rerun(self):
        calls = []

        def opener(request, timeout):
            calls.append(request.full_url)
            return FakeResponse(IMAGE)

        self.assertEqual(self.restore(item(), opener)[1], "downloaded")
        destination = self.root / "assets/bottles/dior-one.jpg"
        self.assertEqual(destination.read_bytes(), IMAGE)
        # Resumable: a verified file already on disk is not re-fetched.
        self.assertEqual(self.restore(item(), opener)[1], "verified")
        self.assertEqual(len(calls), 1)
        self.assertEqual(list(destination.parent.glob("*.tmp")), [])

    def test_checksum_mismatch_fails_without_retry_or_partial_file(self):
        calls = []

        def opener(request, timeout):
            calls.append(1)
            return FakeResponse(b"a different bottle")

        scent_id, status, error = self.restore(item(), opener)
        self.assertEqual(status, "failed")
        self.assertIn("Source image changed", error)
        self.assertEqual(len(calls), 1)
        self.assertFalse((self.root / "assets/bottles/dior-one.jpg").exists())
        self.assertEqual(list(self.root.rglob("*.tmp")), [])

    def test_rate_limit_retries_then_succeeds(self):
        calls = []

        def opener(request, timeout):
            calls.append(1)
            if len(calls) < 3:
                raise HTTPError(request.full_url, 429, "Too Many Requests", {}, None)
            return FakeResponse(IMAGE)

        self.assertEqual(self.restore(item(), opener)[1], "downloaded")
        self.assertEqual(len(calls), 3)

    def test_client_error_does_not_retry(self):
        calls = []

        def opener(request, timeout):
            calls.append(1)
            raise HTTPError(request.full_url, 400, "Bad Request", {}, None)

        self.assertEqual(self.restore(item(), opener)[1], "failed")
        self.assertEqual(len(calls), 1)

    def test_unsafe_path_and_non_https_are_refused(self):
        def opener(request, timeout):  # pragma: no cover - must not be called
            raise AssertionError("opener called")

        self.assertEqual(
            self.restore(item(path="../escape.jpg"), opener)[1], "failed"
        )
        self.assertEqual(
            self.restore(item(url="http://example.test/bottle.jpg"), opener)[1],
            "failed",
        )
        self.assertEqual(self.restore(item(sha256=""), opener)[1], "failed")

    def test_verify_only_never_downloads(self):
        def opener(request, timeout):  # pragma: no cover - must not be called
            raise AssertionError("opener called")

        self.assertEqual(
            self.restore(item(), opener, verify_only=True)[1], "failed"
        )

    def test_select_items_only_and_limit(self):
        manifest = {"b-two": {}, "a-one": {}, "c-three": {}}
        self.assertEqual(
            [entry[0] for entry in fetch_photos.select_items(manifest)],
            ["a-one", "b-two", "c-three"],
        )
        self.assertEqual(
            [entry[0] for entry in fetch_photos.select_items(manifest, only=["c-three", "a-one"])],
            ["a-one", "c-three"],
        )
        self.assertEqual(
            [entry[0] for entry in fetch_photos.select_items(manifest, limit=2)],
            ["a-one", "b-two"],
        )

    def test_main_restores_a_batch_and_reports_a_summary(self):
        manifest = {
            "a-one": item("a-one")[1],
            "b-two": item("b-two")[1],
            "c-note": {"note": "photo unavailable"},
        }
        (self.root / "photos.json").write_text(json.dumps(manifest))

        def opener(request, timeout):
            return FakeResponse(IMAGE)

        import contextlib

        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            failed = fetch_photos.main(
                ["--limit", "2", "--workers", "2"], root=self.root, opener=opener
            )
        self.assertFalse(failed)
        lines = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(lines[-1], {"summary": {"downloaded": 2}, "failed": []})
        self.assertTrue((self.root / "assets/bottles/a-one.jpg").exists())
        self.assertFalse((self.root / "assets/bottles/c-note.jpg").exists())


if __name__ == "__main__":
    unittest.main()
