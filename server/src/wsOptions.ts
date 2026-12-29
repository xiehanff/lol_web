import type {ServerOptions} from 'ws';
/** JSON snapshots repeat field names and values. Cheap, independent deflate
 * frames cut LAN traffic without changing snapshot semantics. */
export const lanCompression:ServerOptions['perMessageDeflate']={
  threshold:1024,
  serverNoContextTakeover:true,
  clientNoContextTakeover:true,
  zlibDeflateOptions:{level:1,memLevel:5},
  concurrencyLimit:10,
};
