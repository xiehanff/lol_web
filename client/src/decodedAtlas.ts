/** Static image data stays in a reusable, renderer-friendly bitmap. Decoding
 * and bitmap creation are asynchronous, never synchronously read back pixels. */
export type DecodedAtlas=HTMLImageElement|ImageBitmap;
export async function decodeAtlas(image:HTMLImageElement):Promise<DecodedAtlas>{
  if(typeof image.decode==='function')await image.decode();
  if(typeof createImageBitmap==='function'){
    try{return await createImageBitmap(image);}catch{/* browser fallback */}
  }
  return image;
}
export function releaseAtlas(atlas:DecodedAtlas):void{
  if('close' in atlas)atlas.close();
}
