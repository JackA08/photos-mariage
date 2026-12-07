"""Generate synthetic HEVC still images. Requires Pillow and pillow-heif in the test environment."""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw
import pillow_heif

parser = argparse.ArgumentParser()
parser.add_argument("directory", type=Path)
parser.add_argument("--large", action="store_true")
args = parser.parse_args()
args.directory.mkdir(parents=True, exist_ok=True)
sizes = [(640, 480), (4000, 3000), (6000, 4000), (8000, 6000)] if args.large else [(640, 480)]

for width, height in sizes:
    im = Image.new("RGB", (width, height), "#425d6e")
    ImageDraw.Draw(im).rectangle((0, 0, width // 3, height // 4), fill="#a24933")
    pillow_heif.from_pillow(im).save(args.directory / f"synthetic-{width}.heic", quality=78)
