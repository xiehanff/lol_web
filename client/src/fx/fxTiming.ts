/** Bound presentation-only animation clocks even if a tab resumes or receives NaN. */
export function safeFxDt(dt:number):number{return Number.isFinite(dt)?Math.min(.1,Math.max(0,dt)):0;}
