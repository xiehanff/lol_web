from PIL import Image

# Center the authored actor's actual staff tip (320-pixel inspection grid).
# Every cell is from the new design; translation only fixes grid registration.
GEMS={(0,2):160,(0,8):188,(0,11):150,(2,2):150,(2,8):190,(2,11):149}
def align_veigar_gems(atlas):
    cell=atlas.height//4
    for (row,col),x in GEMS.items():
        offset=round((160-x)*cell/320)
        frame=atlas.crop((col*cell,row*cell,(col+1)*cell,(row+1)*cell))
        box=frame.getchannel("A").point(lambda a:255 if a>=128 else 0).getbbox()
        if box is None or not 0<=box[0]+offset<box[2]+offset<=cell:
            raise ValueError(f"Veigar gem registration would clip {row}/{col}")
        target=Image.new("RGBA",(cell,cell));target.alpha_composite(frame,(offset,0))
        atlas.paste(target,(col*cell,row*cell))
