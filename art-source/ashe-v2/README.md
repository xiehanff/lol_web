# Ashe · coherent chibi frost archer
Newly-authored combat (idle/windup/attack/recover), 4-pose natural walk and Q/W/E/R sheets, with separate central rear archery and vertical scouting poses. Original generator PNGs are preserved; a transparent 80-logical-pixel atlas gives vertical bow and arrow full extent while the character body stays 51 logical pixels. `corrections.json` identifies authored replacement cells.

Rebuild both atlas densities: `python3 scripts/marksman-redraw-atlas.py ashe` (Pillow).
Measured 320px grid, sprite 115 world units for 2.55 display scale:
- AA/empowered Q: down (172,199), right (243,184), up (159,10), left (70,178).
- W: down (158,196), right (235,185), up (162,10), left (84,183).
- E (palm): down (147,187), right (260,182), up (160,81), left (59,180).
- R: down (160,195), right (255,188), up (159,10), left (62,188).
