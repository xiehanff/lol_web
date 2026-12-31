import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawEzrealProjectile} from '../src/ezrealEffects.ts';
import type {SnapshotProjectile} from '../src/protocol.ts';

test('Ezreal R compositing respects and restores inherited opacity',()=>{
 const draws:number[]=[],stack:number[]=[];
 const context={globalAlpha:.4,fillStyle:'',save(){stack.push(this.globalAlpha);},
   restore(){this.globalAlpha=stack.pop()!;},beginPath(){},moveTo(){},quadraticCurveTo(){},
   fill(){draws.push(this.globalAlpha);},fillRect(){draws.push(this.globalAlpha);}};
 const p={visual:'ezreal_r',radius:43} as SnapshotProjectile;
 assert.ok(drawEzrealProjectile(context as unknown as CanvasRenderingContext2D,p,.2));
 assert.equal(context.globalAlpha,.4);assert.equal(stack.length,0);
 assert.equal(draws.length,10);assert.ok(draws.every(a=>a>0&&a<=.4));
});
