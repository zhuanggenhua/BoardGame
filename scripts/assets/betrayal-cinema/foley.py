"""Master only the local manor SFX, leaving common audio intact."""
import os, json, re
from pathlib import Path
import soundfile as sf
import numpy as np
from scipy.signal import butter, sosfilt, resample_poly

dest = Path(os.environ['CODEX_ARTIFACT_DIR'])
keys = set(re.findall(r"foley\('([^']+)'\)", Path('src/games/betrayal/audio.config.ts').read_text('utf8')))
library = {e['key']: e['src'] for e in json.loads(Path('src/assets/audio/registry-slim.json').read_text('utf8'))['entries']}
for key in sorted(keys):
    name = key.split('.')[-1]
    path = Path('public/assets/common/audio') / library[key]
    data, rate = sf.read(path.parent/'compressed'/path.name, always_2d=True)
    data = resample_poly(data, 48000, rate, axis=0)
    # Lower bright transients without removing the onset of a step or die.
    bright = re.search('chime|spring|glass|metal|magic|dispel|spell|placing|radio', name)
    soft = re.search('footstep|button|handling|handle|paper|cloth|chime', name)
    low = sosfilt(butter(2, 1900 if bright else 3100, fs=48000, output='sos'), data, axis=0)
    y = .82 * low + .18 * data
    peak = np.max(abs(y))
    assert peak > 0, name
    active = y[abs(y) > peak*.04]
    target = -32 if soft else -29 if bright else -26
    y *= min(1.35, 10**(target/20) / np.sqrt(np.mean(active**2)), .32 / peak)
    fade = min(960, len(y)//3)
    y[-fade:] *= np.linspace(1, 0, fade)[:, None]
    sf.write(dest/(name+'.ogg'), y, 48000, subtype='VORBIS')
print(len(keys), 'sounds')
