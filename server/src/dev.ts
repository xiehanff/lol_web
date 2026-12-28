// Only the explicit development entry point enables the training protocol.
process.env.LOL_WEB_TRAINING='1';
await import('./index.js');
export {};
