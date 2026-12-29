import type {GameRenderer} from './renderer';

export function drawMinimap(owner: GameRenderer, ctx: CanvasRenderingContext2D): void {
    if (!owner.map || !owner.snapshot) return;
    const mw = Math.min(260, Math.max(180, Math.floor(owner.viewW * 0.21)));
    const mh = Math.floor(mw * (owner.map.worldH / owner.map.worldW));
    const mx = owner.viewW - mw - 14;
    const my = owner.viewH - mh - 14;
    owner.minimapRect = { x: mx, y: my, w: mw, h: mh };

    const sx = mw / owner.map.worldW;
    const sy = mh / owner.map.worldH;

    ctx.save();
    ctx.fillStyle = 'rgba(7, 18, 34, 0.92)';
    ctx.fillRect(mx - 2, my - 2, mw + 4, mh + 4);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.strokeRect(mx - 2, my - 2, mw + 4, mh + 4);

    // Bridge deck
    ctx.fillStyle = '#263f5c';
    ctx.fillRect(
      mx,
      my + owner.map.bridgeTop * sy,
      mw,
      (owner.map.bridgeBottom - owner.map.bridgeTop) * sy
    );

    // Bushes
    ctx.fillStyle = '#1d6b5c';
    for (const b of owner.map.bushes) {
      ctx.fillRect(mx + b.x * sx, my + b.y * sy, b.w * sx, b.h * sy);
    }

    // Relics
    for (const r of owner.snapshot.relics) {
      if (!r.available) continue;
      ctx.fillStyle = '#34d399';
      ctx.fillRect(mx + r.x * sx - 2, my + r.y * sy - 2, 4, 4);
    }

    // Structures
    for (const s of owner.snapshot.structures) {
      if (!s.alive) continue;
      ctx.fillStyle = s.team === 'blue' ? '#60a5fa' : '#f87171';
      const sz = s.kind === 'nexus' ? 6 : s.kind==='inhibitor'?5:4;
      if(s.kind==='inhibitor'){const x=mx+s.x*sx,y=my+s.y*sy;ctx.beginPath();ctx.moveTo(x,y-sz/2);ctx.lineTo(x+sz/2,y);ctx.lineTo(x,y+sz/2);ctx.lineTo(x-sz/2,y);ctx.closePath();ctx.fill();}
      else ctx.fillRect(mx + s.x * sx - sz / 2, my + s.y * sy - sz / 2, sz, sz);
    }

    // Minions
    for (const m of owner.snapshot.minions) {
      ctx.fillStyle = m.team === 'blue' ? '#93c5fd' : '#fca5a5';
      ctx.fillRect(mx + m.x * sx - 1, my + m.y * sy - 1, 2, 2);
    }

    // Players (colored with their unique THEME COLOR!)
    for (const p of owner.snapshot.players) {
      if (!p.alive) continue;
      ctx.fillStyle = p.themeColor.hex;
      ctx.beginPath();
      ctx.arc(mx + p.x * sx, my + p.y * sy, p.id === owner.localPlayerId ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = p.team === 'blue' ? '#e0f2fe' : '#fee2e2';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Viewport box
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(mx + owner.camX * sx, my + owner.camY * sy, owner.viewW / owner.zoom * sx, owner.viewH / owner.zoom * sy);
    ctx.restore();
  }
