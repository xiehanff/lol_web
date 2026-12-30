"""Register the authored right-facing sword across the four Tryndamere walk poses.

The original walk sheet puts the third blade in front and omits it in the fourth.
Reuse the corresponding contact/passing pose's weapon pixels and keep the original
leg poses. Coordinates are measured on the high-density (384 px) authored cell;
scale the masks for the normal and detail atlases alike.
"""
from PIL import Image, ImageChops, ImageDraw

CONTACT_WEAPON = (
    (76,318),(90,314),(113,299),(119,284),(133,285),(139,272),
    (155,263),(164,252),(185,251),(197,235),(202,225),(229,229),
    (247,227),(269,229),(273,242),(269,254),(250,268),(230,274),
    (215,286),(196,294),(173,302),(168,315),(146,316),(138,327),
    (115,337),(92,340),(79,332),
)
PASSING_WEAPON = (
    (103,309),(116,308),(128,294),(134,278),(146,270),(155,254),
    (171,250),(179,238),(195,242),(208,249),(214,251),(225,250),
    (222,261),(215,273),(204,282),(190,289),(179,301),(160,306),
    (153,321),(140,329),(121,331),(104,322),
)
WRONG_BLADE = (
    (212,246),(236,237),(260,229),(277,247),(273,260),(288,271),
    (306,280),(321,293),(340,304),(345,331),(326,344),(306,344),
    (277,334),(251,310),(241,289),(226,278),(221,268),(210,256),
)

def correct_tryndamere_gait(atlas):
    cell = atlas.height // 4
    scale = cell / 384
    def px(n):
        return round(n * scale)
    def mask(points):
        result = Image.new("L", (cell, cell))
        ImageDraw.Draw(result).polygon([(px(x), px(y)) for x,y in points], fill=255)
        return result
    def frame(col):
        return atlas.crop((col*cell, cell, (col+1)*cell, 2*cell))
    def layer(col, donor_col, shape, dx, dy, erase=None):
        target, donor = frame(col), frame(donor_col)
        if erase:
            target.putalpha(ImageChops.multiply(target.getchannel("A"), ImageChops.invert(mask(erase))))
        donor.putalpha(ImageChops.multiply(donor.getchannel("A"), mask(shape)))
        target.alpha_composite(donor, (px(dx), px(dy)))
        atlas.paste(target, (col*cell, cell))
    layer(6, 4, CONTACT_WEAPON, -8, -12, WRONG_BLADE)
    layer(7, 5, PASSING_WEAPON, -18, 3)
