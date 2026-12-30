# Miss Fortune · chibi four-direction redraw

A coherent big-head, short-body redesign of the prior pirate silhouette.
Each source sheet is newly image-authored, with natural low-step walk poses
and matching burgundy, black, red-hair and brass palette.

- `combat.png`: idle / windup / attack / recovery.
- `walk.png`: four alternating low-step poses.
- `skills.png`: Q / W / E / R.
- `vertical-muzzles.png`: north-facing Q and R with parallel muzzle tips
  above the hat, instead of guns pointing outward at the sides.
- `qa.json`: reproducible frame registration information.

Generate both runtime atlases: `python3 scripts/missfortune-redesign-atlas.py`
(Pillow required). Do not substitute the old vertical-R correction or
generic gait patch. The generated alpha is isolated locally to suppress any
faint guide lines; the original image-generated source remains unchanged.
All frames register the feet to the same ground pivot, and muzzle anchor
coordinates are measured on the final 320px inspection grid.

| Pose | Down | Right | Up | Left |
|---|---|---|---|---|
| AA | (139,150) | (258,152) | (161,36) | (58,145) |
| Q | (117,147) | (299,141) | (183,7) | (18,145) |
| R | (131,166), (192,166) | (279,144), (278,171) | (144,8), (167,8) | (42,145), (43,177) |
