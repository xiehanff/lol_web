# Lucian · coherent chibi gunslinger
New four-direction combat, natural walking and skill art for the same gray-blue coat, dark skin, silver twin relic pistols. Idle and walk both visibly hold the guns upright toward the sky; ordinary attack is a centered parallel two-gun pose; Q/W independent single-gun poses, E low dash, R sustained dual-gun firing. Front and rear muzzle axes are now central instead of sideways, no baked effects.

Rebuild `python3 scripts/marksman-redraw-atlas.py lucian` (Pillow). 64px logical cell, 92 world sprite size at 2.55 scale. Measurements from 320px inspection grid:
- AA: down (139,166)/(186,166), right (307,132)/(295,155), up (146,31)/(181,31), left (19,141)/(41,163).
- Q: down (135,135), right (280,129), up (188,15), left (7,131).
- W: down (123,138), right (259,125), up (195,23), left (36,134).
- R/P empowered dual shot: down (121,150)/(195,150), right (287,133)/(282,159), up (139,18)/(182,18), left (29,132)/(31,158).
