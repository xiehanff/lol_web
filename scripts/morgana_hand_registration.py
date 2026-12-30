from PIL import Image

# Align the center of the two authored palms with the actor's central ray in
# the vertical rows. Both normal and winged sprites share their source style.
PALMS={(0,2):156,(0,8):179,(0,14):150,(0,16):174,
       (2,2):157,(2,8):174,(2,14):145,(2,16):166}
def align_morgana_palms(atlas):
    cell=atlas.height//4
    for (row,col),x in PALMS.items():
        offset=round((160-x)*cell/320)
        frame=atlas.crop((col*cell,row*cell,(col+1)*cell,(row+1)*cell))
        box=frame.getchannel('A').point(lambda a:255 if a>=128 else 0).getbbox()
        if box is None or not 0<=box[0]+offset<box[2]+offset<=cell:
            raise ValueError(f'Morgana palm registration would clip {row}/{col}')
        target=Image.new('RGBA',(cell,cell));target.alpha_composite(frame,(offset,0))
        atlas.paste(target,(col*cell,row*cell))
