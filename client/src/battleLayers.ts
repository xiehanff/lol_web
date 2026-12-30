/** Legacy authored skill shapes are world-space painters; Phaser owns their
 * presentation, sorting, texture lifecycle and backend selection. */
export type Painter=(ctx:CanvasRenderingContext2D)=>void;
