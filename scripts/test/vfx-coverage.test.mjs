import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../../server/package.json',import.meta.url)),ts=require('typescript');
const root=new URL('../../server/src/',import.meta.url),registry=JSON.parse(readFileSync(new URL('../qa/vfx-coverage.json',import.meta.url)));
function literals(node){
 if(!node)return ['<untagged>'];
 if(ts.isStringLiteralLike(node))return [node.text];
 if(ts.isConditionalExpression(node))return [...literals(node.whenTrue),...literals(node.whenFalse)];
 throw Error('Dynamic visual must be explicitly classified: '+node.getText());
}
test('every instantaneous line/cone emission is classified, including non-weapon exceptions; no unknown can silently pass',()=>{
 const found=new Set();
 for(const file of readdirSync(root).filter(f=>f.endsWith('.ts'))){
  const sf=ts.createSourceFile(file,readFileSync(new URL(file,root),'utf8'),ts.ScriptTarget.Latest,true);
  function walk(node){
   if(ts.isObjectLiteralExpression(node)){
    const prop=name=>node.properties.find(p=>ts.isPropertyAssignment(p)&&p.name.getText()===name)?.initializer;
    const kind=prop('kind');
    if(kind&&ts.isStringLiteralLike(kind)&&['hero_line','hero_cone'].includes(kind.text)){
      for(const id of literals(prop('visual')))found.add(kind.text+':'+id);
    }
   }
   ts.forEachChild(node,walk);
  }
  walk(sf);
 }
 assert.deepEqual([...found].sort(),Object.keys(registry).sort(),'New visual requires a defined source, exception type and real acceptance scenario');
 for(const r of Object.values(registry)){assert.ok(r.kind&&r.required);assert.ok(r.check===null||typeof r.check==='string');}
});
