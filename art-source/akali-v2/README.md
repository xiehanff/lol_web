# Akali V2 crouch redraw

All normal and empowered frames are re-authored around a low ready stance. Olive cloth, charcoal/plum hair and trousers, shoulder tattoos, silver kama (right hand), and a smaller kunai (left hand) are consistent through idle, attack and locomotion. Passive uses the registered normal combat silhouette with a jade weapon treatment instead of switching anatomy/pose.

Sources:
- `crouch-combat.png`: idle, windup, attack, recover, down/right/up/left.
- `crouch-walk.png`: front alternating contact/passing steps.
- `crouch-walk-refined.png`: revised side and rear steps, consistent hand ownership.
- `crouch-skills.png`: Q/W/E/R with authored rear row hand correction.
- `crouch-throw.png`: refined four-direction E pose.
- `crouch-down-throws.png` and `crouch-up-throws.png`: orthogonal Q/E foreshortened chest/high-center weapon poses. They replace the original front/back Q/E cells so the weapon tip does not point toward the feet or sideways.

Rebuild: `uv run --with pillow python scripts/build-akali-crouch-atlas.py`.

The atlas is 16 columns × 4 directions, 64 logical pixels, a native 256px detail cell (4096×1024) and 128px fallback cell (2048×512). Independent PNG sources remain intact; extraction assigns connected alpha regions and drops isolated chromatic fringe. One shared registration scale is used for main sheets, with a fixed ground pivot and measured orthogonal cast corrections. No gameplay stats, skill radius, cooldown, or collision rules changed here.

Actual room checks use an isolated art-lab; logs and real screenshot paths are recorded in qa.json. Never instrument a live checkout for QA.
