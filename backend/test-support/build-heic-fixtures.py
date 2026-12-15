"""Generate synthetic HEVC still images. Requires Pillow and pillow-heif in the test environment."""
import argparse
import random
from pathlib import Path

from PIL import Image, ImageDraw
import pillow_heif

parser = argparse.ArgumentParser()
parser.add_argument("directory", type=Path)
parser.add_argument("--large", action="store_true")
parser.add_argument("--load", action="store_true", help="Generate the reproducible 12 MP load fixture")
args = parser.parse_args()
args.directory.mkdir(parents=True, exist_ok=True)
sizes = [(640, 480), (4000, 3000), (6000, 4000), (8000, 6000)] if args.large else [(640, 480)]

if args.load:
    width, height = 4000, 3000
    base = Image.frombytes("L", (width, height), random.Random(20261219).randbytes(width * height))
    image = Image.blend(base, Image.new("L", (width, height), 142), 0.30).convert("RGB")
    ImageDraw.Draw(image).rectangle((230, 240, 1380, 920), fill="#a24933")
    pillow_heif.from_pillow(image).save(args.directory / "og-load-12mp.heic", quality=49)
    raise SystemExit(0)

for width, height in sizes:
    im = Image.new("RGB", (width, height), "#425d6e")
    ImageDraw.Draw(im).rectangle((0, 0, width // 3, height // 4), fill="#a24933")
    pillow_heif.from_pillow(im).save(args.directory / f"synthetic-{width}.heic", quality=78)
