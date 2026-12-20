# The four seasons' skies out of the war room's windows: Poly Haven "puresky" HDRIs (CC0), 2k .hdr,
# tonemapped to sRGB WebP and cut to what lies above the horizon (plus a little below, for the haze).
# Usage: py -I tools/hall/prep_skies.py <folder with the .hdr files> public/hall
import sys, os
import numpy as np
from PIL import Image

# Each season's grade (Damon, 2026-12-20): winter cold blue, spring blue under cloud, summer bright blue,
# autumn golden under cloud. Exposure sets the median of the sky; tint and saturation colour it.
GRADE = {
    'winter': dict(median=0.32, tint=(0.62, 0.88, 1.45), sat=0.55),
    'spring': dict(median=0.36, tint=(1.0, 1.0, 1.0), sat=1.1),
    'summer': dict(median=0.40, tint=(0.95, 1.0, 1.08), sat=1.45),
    'autumn': dict(median=0.36, tint=(1.45, 1.02, 0.5), sat=1.3),
}
SKIES = {
    'winter': 'qwantani_dusk_2_puresky_2k.hdr',
    'spring': 'kloofendal_48d_partly_cloudy_puresky_2k.hdr',
    'summer': 'kloofendal_43d_clear_puresky_2k.hdr',
    'autumn': 'belfast_sunset_puresky_2k.hdr',
}

def read_hdr(path):
    """Radiance RGBE, new-style run-length encoding (what Poly Haven ships)."""
    data = open(path, 'rb').read()
    i = data.index(b'\n\n') + 2
    j = data.index(b'\n', i)
    dims = data[i:j].split()
    h, w = int(dims[1]), int(dims[3])
    pos = j + 1
    out = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        assert data[pos] == 2 and data[pos + 1] == 2, 'only RLE scanlines are handled'
        pos += 4
        for c in range(4):
            x = 0
            row = out[y, :, c]
            while x < w:
                n = data[pos]; pos += 1
                if n > 128:
                    n -= 128
                    row[x:x + n] = data[pos]; pos += 1
                else:
                    row[x:x + n] = np.frombuffer(data, np.uint8, n, pos); pos += n
                x += n
    e = out[..., 3].astype(np.int32)
    scale = np.where(e > 0, np.ldexp(1.0, e - 136), 0.0)
    return out[..., :3].astype(np.float32) * scale[..., None]

src, dst = sys.argv[1], sys.argv[2]
for season, name in SKIES.items():
    rgb = read_hdr(os.path.join(src, name))
    h = rgb.shape[0]
    # the sky above the horizon (the top half), and 6 degrees below it
    rgb = rgb[: h // 2 + h * 6 // 180]
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    g = GRADE[season]
    x = rgb * (g['median'] / np.median(lum)) * np.array(g['tint'], np.float32)
    grey = (x @ np.array([0.2126, 0.7152, 0.0722], np.float32))[..., None]
    x = np.clip(grey + (x - grey) * g['sat'], 0, None)
    x = x / (1 + x * 0.35)  # a soft shoulder, so the sun and the brightest cloud keep their shape
    srgb = np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.clip(x, 0, None), 1 / 2.4) - 0.055)
    img = Image.fromarray((np.clip(srgb, 0, 1) * 255 + 0.5).astype(np.uint8))
    img.save(os.path.join(dst, f'sky_{season}.webp'), 'WEBP', quality=88, method=6)
    print(season, img.size, os.path.getsize(os.path.join(dst, f'sky_{season}.webp')) // 1024, 'KB')
