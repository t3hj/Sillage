"""Restore credited bottle images with pinned SHA-256 verification; stdlib only.

Already-restored images whose bytes still match the pinned hash are
skipped, so re-running after a partial restore only fetches what is
missing. Downloads stream to a temporary file (hashing as they go, with
the 15 MB cap enforced while reading rather than after), verify against
the pinned SHA-256, and only then replace the destination, so an
interrupted run never leaves a truncated bottle image in place.
Transient failures (HTTP 429/5xx, network errors, truncated bodies)
retry with backoff; a checksum mismatch or a non-HTTPS source does not,
because retrying cannot fix either.

  python3 explorer/scripts/fetch-photos.py [--verify-only]
      [--only <id,id,...>] [--limit <n>] [--workers <n>] [--retries <n>]
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import http.client
import json
from pathlib import Path
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1] / 'dist'
MAX_BYTES = 15_000_000
CHUNK_BYTES = 256_000


def _retry_after(error):
    headers = getattr(error, 'headers', None)
    value = headers.get('Retry-After') if headers else None
    try:
        return min(max(float(value), 0), 30)
    except (TypeError, ValueError):
        return None


def _is_transient(error):
    if isinstance(error, HTTPError):
        return error.code in {403, 404, 408, 425, 429} or error.code >= 500
    if isinstance(error, ValueError) and "source changed" in str(error):
        return True
    return isinstance(error, (URLError, http.client.HTTPException, OSError))


def _download(url, destination, expected, opener):
    request = Request(url, headers={'User-Agent': 'Sillage-photo-restore/1.0', 'Accept': 'image/*'})
    temporary = destination.with_suffix(destination.suffix + '.tmp')
    try:
        with opener(request, timeout=30) as response:
            if urlparse(response.geturl()).scheme != 'https':
                raise ValueError('Image source redirected away from HTTPS')
            digest = hashlib.sha256()
            total = 0
            destination.parent.mkdir(parents=True, exist_ok=True)
            with temporary.open('wb') as handle:
                while True:
                    chunk = response.read(CHUNK_BYTES)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > MAX_BYTES:
                        raise ValueError('Image exceeds 15 MB')
                    digest.update(chunk)
                    handle.write(chunk)
        if digest.hexdigest() != expected:
            raise ValueError('Source image changed; reverify the bottle before updating its manifest')
        temporary.replace(destination)
    except BaseException:
        temporary.unlink(missing_ok=True)
        raise


def restore(item, verify_only=False, root=ROOT, opener=urlopen, retries=4, sleep=time.sleep):
    scent_id, info = item
    if not info.get('path'):
        return scent_id, 'unavailable', None
    relative = Path(info['path'])
    if relative.is_absolute() or '..' in relative.parts or relative.parts[:2] != ('assets', 'bottles'):
        return scent_id, 'failed', 'Unsafe image path'
    expected = info.get('sha256', '')
    if not re.fullmatch(r'[0-9a-f]{64}', expected):
        return scent_id, 'failed', 'Missing pinned SHA-256'
    destination = root / relative
    try:
        if destination.is_file() and hashlib.sha256(destination.read_bytes()).hexdigest() == expected:
            return scent_id, 'verified', None
        if verify_only:
            raise ValueError('Missing image or checksum mismatch')
        url = info['url']
        if urlparse(url).scheme != 'https':
            raise ValueError('Only HTTPS image sources are accepted')
        attempt = 0
        while True:
            try:
                _download(url, destination, expected, opener)
                return scent_id, 'downloaded', None
            except Exception as error:
                if attempt >= retries or not _is_transient(error):
                    raise
                delay = _retry_after(error)
                sleep(delay if delay is not None else min(2 ** attempt, 8))
                attempt += 1
    except Exception as error:
        return scent_id, 'failed', str(error)


def select_items(manifest, only=None, limit=None):
    items = sorted(manifest.items())
    if only:
        wanted = set(only)
        items = [item for item in items if item[0] in wanted]
    if limit is not None:
        items = items[:limit]
    return items


def main(argv=None, root=ROOT, opener=urlopen):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verify-only', action='store_true')
    parser.add_argument('--only', help='comma-separated catalogue ids to restore')
    parser.add_argument('--limit', type=int, help='restore at most this many entries')
    parser.add_argument('--workers', type=int, default=3)
    parser.add_argument('--retries', type=int, default=4)
    args = parser.parse_args(argv)
    for name in ('limit', 'workers'):
        value = getattr(args, name)
        if value is not None and value < 1:
            parser.error(f'--{name} must be a positive integer')
    if args.retries < 0:
        parser.error('--retries must not be negative')
    manifest = json.loads((root / 'photos.json').read_text())
    only = [part.strip() for part in args.only.split(',') if part.strip()] if args.only else None
    items = select_items(manifest, only=only, limit=args.limit)
    counts = {}
    failures = []
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        results = pool.map(
            lambda item: restore(item, args.verify_only, root=root, opener=opener, retries=args.retries),
            items,
        )
        for scent_id, status, error in results:
            counts[status] = counts.get(status, 0) + 1
            print(json.dumps({'id': scent_id, 'status': status, **({'error': error} if error else {})}))
            if error:
                failures.append(scent_id)
    print(json.dumps({'summary': counts, 'failed': failures}))
    return bool(failures)


if __name__ == '__main__':
    raise SystemExit(main())
