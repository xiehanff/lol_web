// Compatibility entry: use the same real-painted center-axis gate as instant-q.
if(process.env.QA_VARIANT&&!['swain','swainR'].includes(process.env.QA_VARIANT))throw Error('Choose swain or swainR');
process.env.QA_VARIANTS='swain,swainR';
await import('./instant-q.mjs');
