"""Export the generated world-unit cutouts with stable in-game pivots."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'art-source' / 'world-units-v2'
DST = ROOT / 'client' / 'public' / 'art' / 'world-units-v2'
ALPHA_NOISE = 12
RESAMPLE = Image.Resampling.LANCZOS


def trim_sprite(source: Image.Image, box: tuple[int, int, int, int]) -> Image.Image:
    crop = source.crop(box).convert('RGBA')
    alpha = crop.getchannel('A').point(lambda a: 0 if a <= ALPHA_NOISE else a)
    crop.putalpha(alpha)
    bbox = alpha.getbbox()
    if bbox is None:
        raise ValueError(f'No artwork in source box {box}')
    return crop.crop(bbox)


def fit_sprite(sprite: Image.Image, size: tuple[int, int], cell: int, bottom: int) -> Image.Image:
    scale = min(size[0] / sprite.width, size[1] / sprite.height)
    w, h = round(sprite.width * scale), round(sprite.height * scale)
    sprite = sprite.resize((w, h), RESAMPLE)
    tile = Image.new('RGBA', (cell, cell))
    tile.alpha_composite(sprite, ((cell - w) // 2, bottom - h))
    return tile


def sheet(name: str, cell: int, x_edges: list[int], y_edges: list[int],
          limits: list[list[tuple[int, int]]], bottom: int | list[int]) -> None:
    source = Image.open(SRC / f'{name}.png').convert('RGBA')
    if source.size != (1536, 1024):
        raise ValueError(f'Unexpected {name} source dimensions: {source.size}')
    canvas = Image.new('RGBA', (cell * 3, cell * 2))
    for row in range(2):
        for col in range(3):
            box = (x_edges[col], y_edges[row], x_edges[col + 1], y_edges[row + 1])
            sprite = trim_sprite(source, box)
            tile = fit_sprite(sprite, limits[row][col], cell, bottom[col] if isinstance(bottom, list) else bottom)
            canvas.alpha_composite(tile, (col * cell, row * cell))
    canvas.save(DST / f'{name}.webp', lossless=True, method=6, exact=True)
    print(f'{name}: {canvas.size}, {(DST / f"{name}.webp").stat().st_size:,} bytes')


if __name__ == '__main__':
    DST.mkdir(parents=True, exist_ok=True)
    sheet('minions', 128, [0, 512, 1024, 1536], [0, 512, 1024],
          [[(110, 104), (104, 106), (116, 102)]] * 2, 109)
    # Input nexus is just left of its nominal cell; crop at the actual clear gutters.
    sheet('structures', 256, [0, 452, 1030, 1536], [0, 500, 1024],
          [[(136, 228), (190, 214), (136, 96)],
           [(136, 228), (190, 214), (190, 108)]], 248)

    # Super minion and small crystal; align super sprite with ordinary minion pivots.
    sheet('inhibitors-super', 256, [0, 512, 1024, 1536], [0, 512, 1024],
          [[(232, 216), (172, 196), (174, 108)]] * 2, [218, 248, 248])
