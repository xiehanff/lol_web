import type {ServerOptions} from 'ws';
/** Independent compressed frames; preserve bounded CPU cost and full state. */
export const lanCompression:ServerOptions['perMessageDeflate']={
  threshold:1024,
  serverNoContextTakeover:true,
  clientNoContextTakeover:true,
  zlibDeflateOptions:{level:1,memLevel:5},
  concurrencyLimit:10,
};
