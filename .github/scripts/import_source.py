"""Import the pinned Nafes handoff once, preserving every archived byte."""
from pathlib import Path, PurePosixPath
import datetime
import hashlib
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import zipfile

ARCHIVE_SHA256 = '3b91ae1ec117ede1f861f72ef12d6c1ec781715ce612a31662b45f020649fbc6'
ARCHIVE_BYTES = 67441464
ROOT = 'Nafes_Claude_Handoff'
BOOTSTRAP = {
    'README.md', '.gitignore', '.gitattributes',
    '.github/scripts/import_source.py', '.github/workflows/import-source.yml',
}


def git(*args):
    return subprocess.check_output(['git', *args])


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def main():
    archive = Path(sys.argv[1]).resolve()
    repo = Path.cwd().resolve()
    expected = os.environ['EXPECTED_MAIN_SHA']
    require(re.fullmatch(r'[0-9a-f]{40}', expected), 'Invalid expected commit')
    require(os.environ.get('GITHUB_REF') == 'refs/heads/main', 'Run on main only')
    require(git('rev-parse', 'HEAD').decode().strip() == expected, 'Checkout advanced; stop')
    require(git('ls-remote', 'origin', 'refs/heads/main').decode().split()[0] == expected,
            'Remote main advanced; stop')
    require(not git('status', '--porcelain'), 'Checkout is not clean')
    tracked = set(git('ls-files', '-z').decode().rstrip('\0').split('\0'))
    require(tracked == BOOTSTRAP, 'Repository already contains source or unexpected files; stop')
    require(archive.stat().st_size == ARCHIVE_BYTES, 'Archive length mismatch')
    require(hashlib.sha256(archive.read_bytes()).hexdigest() == ARCHIVE_SHA256,
            'Archive SHA256 mismatch')
    require(not archive.is_relative_to(repo), 'Download must be outside the checkout')

    with tempfile.TemporaryDirectory(prefix='nafes-source-', dir=os.environ['RUNNER_TEMP']) as td:
        staging = Path(td)
        with zipfile.ZipFile(archive) as z:
            entries = z.infolist()
            require(len(entries) == 1925, 'Unexpected archive entry count')
            require(sum(i.file_size for i in entries) == 123046336, 'Unexpected unpacked size')
            names = {}
            normalized = set()
            for item in entries:
                raw = item.filename
                path = PurePosixPath(raw)
                require(not item.is_dir() and not path.is_absolute() and
                        '\\' not in raw and ':' not in raw and
                        raw == '/'.join(path.parts) and
                        len(path.parts) > 1 and path.parts[0] == ROOT and
                        not any(part in ('.', '..', '.git', '.github') for part in path.parts),
                        'Unexpected archive path')
                require(not stat.S_ISLNK(item.external_attr >> 16), 'Symbolic link refused')
                rel = '/'.join(path.parts[1:])
                require(rel not in names and rel.casefold() not in normalized, 'Duplicate archive path')
                names[rel] = item
                normalized.add(rel.casefold())
            manifest = json.loads(z.read(names['FILES_SHA256.json']))
            require(manifest['root'] == ROOT and manifest['excludes_itself'] is True,
                    'Unexpected manifest format')
            records = manifest['files']
            paths = [r['path'] for r in records]
            require(len(records) == 1924 and len(set(paths)) == 1924 and
                    set(paths) | {'FILES_SHA256.json'} == set(names), 'Manifest path set mismatch')
            expected_files = {r['path']: r for r in records}
            for rel, item in names.items():
                data = z.read(item)
                if rel in expected_files:
                    record = expected_files[rel]
                    require(len(data) == record['bytes'] and
                            hashlib.sha256(data).hexdigest() == record['sha256'],
                            'Manifest checksum mismatch: ' + rel)
                require(not (repo / rel).exists(), 'Refusing to replace: ' + rel)
                dest = staging / rel
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(data)

        for rel in names:
            dest = repo / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(staging / rel, dest)

        receipt_path = 'handoff/github-import-receipt.json'
        receipt = {
            'archive_sha256': ARCHIVE_SHA256,
            'archive_bytes': ARCHIVE_BYTES,
            'imported_file_count': len(names),
            'bootstrap_commit': expected,
            'main_source_commit': '807d01eaa2d54802ae97d062d2e669fd342d5388',
            'pending_journey_commit': '9eb3c04313ba24f0a678ff0d9ae67e67345b0be1',
            'github_run_id': os.environ.get('GITHUB_RUN_ID'),
            'imported_at_utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
            'note': 'Byte-preserving source import; no journey merge or production deployment.',
        }
        (repo / receipt_path).write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
        added = set(names) | {receipt_path}
        pathspec = staging / 'import-paths.nul'
        pathspec.write_bytes(b'\0'.join(p.encode() for p in sorted(added)) + b'\0')
        subprocess.run(['git', 'add', '--force', '--pathspec-from-file=' + str(pathspec),
                        '--pathspec-file-nul'], check=True)
        index = {}
        for raw in git('ls-files', '--stage', '-z').split(b'\0'):
            if not raw:
                continue
            meta, rel = raw.split(b'\t', 1)
            mode, oid, stage = meta.decode().split()
            require(stage == '0', 'Unmerged index')
            index[rel.decode()] = (mode, oid)
        require(set(index) == BOOTSTRAP | added, 'Git index lost or added unexpected files')
        object_format = git('rev-parse', '--show-object-format').decode().strip()
        for rel in added:
            data = (repo / rel).read_bytes()
            oid = hashlib.new(object_format, f'blob {len(data)}\0'.encode() + data).hexdigest()
            require(index[rel] == ('100644', oid), 'Git index content differs: ' + rel)
        print(json.dumps({'verified_files': len(names), 'index_files': len(index),
                          'archive_sha256': ARCHIVE_SHA256}))


if __name__ == '__main__':
    main()
