"""Count isolated luma peaks in fixed regions of this edit, before captions."""
if __name__ == '__main__':
    import os as _artifact_os
    if _artifact_os.name == 'nt' and _artifact_os.path.isfile('D:/codex-home/tools/artifact_entry.py'):
        import runpy as _artifact_runpy
        _artifact_runpy.run_path('D:/codex-home/tools/artifact_entry.py')['launch'](__file__)
import subprocess
import sys

import numpy as np


def count_peaks(path, second):
    data = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-ss', str(second), '-i', path, '-t', '1',
        '-vf', 'crop=640:320:320:100,extractplanes=y', '-f', 'rawvideo', '-',
    ])
    y = np.frombuffer(data, dtype=np.uint8).reshape(30, 320, 640).astype(np.int16)
    neighbors = np.maximum.reduce([
        y[:, :-2, 1:-1], y[:, 2:, 1:-1], y[:, 1:-1, :-2], y[:, 1:-1, 2:],
    ])
    return np.count_nonzero(y[:, 1:-1, 1:-1] - neighbors >= 12)


if __name__ == '__main__':
    # Allow for encoder variation while catching a return of the dense dust layer.
    limits = {2: 1400, 9: 6000, 15: 200, 21: 250, 27: 2100}
    failed = False
    for second, limit in limits.items():
        count = count_peaks(sys.argv[1], second)
        print(f'{second}s: {count} (limit {limit})')
        failed |= count > limit
    sys.exit(int(failed))
