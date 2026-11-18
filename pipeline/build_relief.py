"""Render the local Web Mercator hillshade from public Mapzen Terrarium elevation tiles."""
import argparse
from io import BytesIO
from math import asinh, cos, floor, pi, radians, tan
from pathlib import Path
from urllib.request import urlopen

import numpy as np
from PIL import Image

from pipeline.osm_extract import BOUNDS

ZOOM = 11
ROOT = Path(__file__).resolve().parents[1]


def pixels(lon, lat):
    size = 256 * 2**ZOOM
    return ((lon + 180) / 360 * size, (1 - asinh(tan(radians(lat))) / pi) / 2 * size)


def render(cache, output):
    west, south, east, north = BOUNDS
    left, top = pixels(west, north)
    right, bottom = pixels(east, south)
    x0, y0, x1, y1 = [floor(v / 256) for v in (left, top, right, bottom)]
    terrain = np.empty(((y1-y0+1)*256, (x1-x0+1)*256), dtype=float)
    cache.mkdir(exist_ok=True, parents=True)
    for x in range(x0, x1+1):
        for y in range(y0, y1+1):
            path = cache / f"accesscampus-dem-{x}-{y}.png"
            if not path.exists():
                url = f"https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{ZOOM}/{x}/{y}.png"
                with urlopen(url, timeout=60) as response:
                    data = response.read()
                Image.open(BytesIO(data)).verify()
                path.write_bytes(data)
            rgb = np.asarray(Image.open(path).convert("RGB"), dtype=float)
            elevation = rgb[:,:,0] * 256 + rgb[:,:,1] + rgb[:,:,2] / 256 - 32768
            i, j = (y-y0)*256, (x-x0)*256
            terrain[i:i+256, j:j+256] = elevation
    resolution = 156543.034 * cos(radians((south+north)/2)) / 2**ZOOM
    dy, dx = np.gradient(terrain, resolution)
    # Northwest light, with north pointing toward the top of the raster.
    intensity = (0.55*dx + 0.55*dy + 0.63) / np.sqrt(1 + dx*dx + dy*dy)
    luminance = np.clip(214 + (intensity - 0.63) * 260, 75, 255)
    steps = np.floor(terrain / 100)
    lines = (steps != np.roll(steps, 1, axis=0)) | (steps != np.roll(steps, 1, axis=1))
    image = Image.fromarray(np.clip(luminance - 20*lines, 0, 255).astype("uint8"))
    box = (left-x0*256, top-y0*256, right-x0*256, bottom-y0*256)
    output.parent.mkdir(exist_ok=True, parents=True)
    image.resize((round(right-left), round(bottom-top)), Image.Resampling.BILINEAR, box=box).save(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--output", type=Path, default=ROOT / "data" / "atlas" / "relief.png")
    args = parser.parse_args()
    render(args.cache, args.output)
