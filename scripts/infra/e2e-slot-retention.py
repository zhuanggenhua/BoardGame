"""Reclaim private, reproducible outputs while the runtime owner holds its normal slot lease."""
from pathlib import Path
import hashlib
import json
import os
import re
import stat
import sys
import time

import psutil
import win32con
import win32file


def ordinary(path, directory=False):
    st = path.lstat()
    if st.st_file_attributes & 1025:
        return False
    if directory:
        return stat.S_ISDIR(st.st_mode)
    return stat.S_ISREG(st.st_mode) and st.st_nlink == 1


def available(path):
    # Never request delete sharing, clear attributes, or follow an opened link.
    handle = win32file.CreateFile(str(path), win32con.GENERIC_READ, 0, None,
                              win32con.OPEN_EXISTING, 0x00200000, None)
    handle.Close()


def consumers(slot):
    key = str(slot).lower().replace('\\', '/') + '/'
    for proc in psutil.process_iter(['cmdline']):
        command = ' '.join(proc.info['cmdline'] or []).lower().replace('\\', '/')
        if key in command:
            return True
    return False


def private_tree(root, path):
    if not path.is_relative_to(root):
        return False
    for parent in (path, *path.parents):
        if not ordinary(parent, True) or any(os.path.lexists(parent / flag)
                for flag in ('.keep', '.git', '.active', '.lock')):
            return False
        if parent == root:
            return True
    return False


def generated_bundles(root):
    parent = root / 'temp/dev-bundles/e2e-single'
    if not parent.exists() or not private_tree(root, parent):
        return
    for bundle in parent.iterdir():
        if not re.fullmatch(r'isolated-single-[A-Za-z0-9_.-]+-[A-Za-z0-9]{6}', bundle.name):
            continue
        if not private_tree(parent, bundle) or not {x.name for x in bundle.iterdir()} <= {'api', 'game'}:
            continue
        for part, entry in [('api', 'main.mjs'), ('game', 'server.mjs')]:
            directory = bundle / part
            if not directory.exists() or not private_tree(bundle, directory):
                continue
            output = directory / entry
            manifest = directory / (entry + '.sources.json')
            if set(directory.iterdir()) != {output, manifest} or not all(map(ordinary, (output, manifest))):
                continue
            data = json.loads(manifest.read_bytes())
            if data.get('files') and all(isinstance(item.get('path'), str)
                    and re.fullmatch('[a-f0-9]{64}', item.get('hash', '')) for item in data['files']):
                yield output, manifest


def copies(cwd, slot):
    seal = slot / 'seal.json'
    root = slot / 'root'
    if not ordinary(seal) or not private_tree(slot, root):
        return
    for name, proof in json.loads(seal.read_bytes()).items():
        if not re.fullmatch('[a-f0-9]{64}', proof['hash']) or re.search(r'(^|/)\.\.?(/|$)|[\\:]', name):
            continue
        key = Path(name)
        if key.is_absolute() or key.parts[0] not in ('src','server','apps','infra','scripts','plugins','vite-plugins','public'):
            continue
        target = root / key
        if not target.is_relative_to(root) or not target.exists():
            continue
        if not private_tree(root, target.parent):
            continue
        if not ordinary(target) or os.path.lexists(str(target)+'.keep'):
            continue
        original = cwd / key
        if key.is_relative_to('public/.e2e-asset-metadata'):
            original = cwd / 'public/assets' / key.relative_to('public/.e2e-asset-metadata')
        if not original.is_file() or not ordinary(original) or original.resolve() != original:
            continue
        if original.stat().st_size != target.stat().st_size:
            continue
        if all(hashlib.sha256(p.read_bytes()).hexdigest() == proof['hash'] for p in (target, original)):
            yield target,


def sweep(cwd, number, lease, deadline):
    slot = cwd / '.tmp/e2e-source-slots' / number
    if not re.fullmatch('[0-9]+', number) or not re.fullmatch(r'\d+-[0-9a-f-]{36}', lease):
        raise ValueError('Unexpected slot identity')
    marker = slot / 'lease' / lease
    if not ordinary(cwd, True) or cwd.resolve()!=cwd or not private_tree(cwd / ".tmp", marker.parent) or not ordinary(marker) or consumers(slot):
        return
    if not lease.startswith(str(os.getppid())+'-') or json.loads(marker.read_bytes()) != {'phase':'preparing'}:
        raise ValueError('Slot lease lost')
    limit = time.time() - 86400 if deadline else time.time()
    seal = slot / 'seal.json'
    count = size = 0
    if not private_tree(slot, slot / 'root'):
        return
    groups = generated_bundles(slot / 'root')
    if seal.is_file() and ordinary(seal) and seal.stat().st_mtime <= limit:
        from itertools import chain
        groups = chain(groups, copies(cwd, slot))
    for group in groups:
        if deadline and time.time() * 1000 >= deadline:
            break
        expected = [p.lstat() for p in group]
        if any(s.st_mtime > limit for s in expected):
            continue
        if not marker.is_file() or not private_tree(slot, group[0].parent):
            break
        if any(not ordinary(p) or os.path.lexists(str(p)+'.keep') for p in group):
            continue
        for p in group:
            available(p)
        for p, before in zip(group, expected):
            latest = p.lstat()
            if (latest.st_ino, latest.st_size, latest.st_mtime_ns) != (before.st_ino, before.st_size, before.st_mtime_ns):
                raise ValueError('Output changed under slot lease')
            available(p)
            p.unlink()
            count += 1
            size += before.st_size
    print(json.dumps(dict(slot=number, files=count, bytes=size)))


if __name__ == '__main__':
    sweep(Path.cwd(), sys.argv[1], sys.argv[2], int(sys.argv[3]))
