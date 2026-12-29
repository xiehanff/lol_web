"""Reapply the original, authored gait corrections at any atlas density."""
from PIL import ImageOps

def correct_gait(hero, atlas):
    cell = atlas.height // 4
    def crop(row, col):
        return atlas.crop((col*cell,row*cell,(col+1)*cell,(row+1)*cell))
    def put(row, col, image):
        atlas.paste(image,(col*cell,row*cell))
    if hero == "blitzcrank":
        for row,col in [(0,4),(0,7),(2,7)]:
            put(row,col,ImageOps.mirror(crop(row,col)))
    elif hero == "ashe":
        for row in (0,2):
            for col in (6,7):
                box=(col*cell,row*cell+43*cell//64,(col+1)*cell,(row+1)*cell)
                atlas.paste(ImageOps.mirror(atlas.crop(box)),box[:2])
    elif hero == "malphite":
        for col in (6,7): put(0,col,ImageOps.mirror(crop(0,col)))
        old2,old4=crop(2,5),crop(2,7)
        put(2,5,old4);put(2,7,old2);put(2,6,ImageOps.mirror(crop(2,6)))
