"""Current legacy Malphite gait correction, applied once to freshly built art."""
from PIL import ImageOps

def correct_gait(hero,atlas):
    if hero!="malphite":
        raise ValueError("Legacy gait correction only applies to current Malphite art")
    cell=atlas.height//4
    def crop(row,col):
        return atlas.crop((col*cell,row*cell,(col+1)*cell,(row+1)*cell))
    def put(row,col,image):
        atlas.paste(image,(col*cell,row*cell))
    for col in (6,7):
        put(0,col,ImageOps.mirror(crop(0,col)))
    old2,old4=crop(2,5),crop(2,7)
    put(2,5,old4)
    put(2,7,old2)
    put(2,6,ImageOps.mirror(crop(2,6)))
