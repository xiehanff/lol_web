import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {requiredCases,validateReport,candidateFingerprint} from '../qa/hero-acceptance-gate.mjs';
test('hero gate requires per-skill cases, current candidate and real evidence; no approval inferred',()=>{
 const dir=mkdtempSync(join(tmpdir(),'hero-matrix-'));
 try{
  writeFileSync(join(dir,'evidence.log'),'recorded result');
  const options={fingerprint:'abc',version:'6.0.0'};
  const report={schema:1,hero:'example',...options,cases:requiredCases().map(id=>({id,status:'passed',expected:'declared behavior',observed:'observed behavior',evidence:['evidence.log']}))};
  const check=(final=false)=>validateReport(report,dir,{...options,final});
  assert.deepEqual(check(true),[]);
  const final=report.cases.find(c=>c.id==='user-acceptance');final.status='pending';
  assert.deepEqual(check(),[]);assert.ok(check(true).some(e=>e.includes('user-acceptance')));
  const row=report.cases.find(c=>c.id==='R/control-interrupt');row.status='pending';
  assert.ok(check().some(e=>e.includes('R/control-interrupt')));
  row.status='not-applicable';assert.ok(check().some(e=>e.includes('invalid N/A')));
  row.reason='No interruptible state specified';assert.deepEqual(check(),[]);
  const normal=report.cases.find(c=>c.id==='Q/normal');normal.status='not-applicable';normal.reason='skip';
  assert.ok(check().some(e=>e.includes('Q/normal')));
  normal.status='passed';normal.evidence=['missing.log'];assert.ok(check().some(e=>e.includes('invalid evidence')));
  normal.evidence=['evidence.log'];report.fingerprint='old';assert.ok(check().some(e=>e.includes('fingerprint mismatch')));
  report.fingerprint='abc';report.cases.pop();assert.ok(check().some(e=>e.includes('missing: user-acceptance')));
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('candidate hash includes shared protocol and untracked hero sources, not ignored logs',()=>{
 const repo=mkdtempSync(join(tmpdir(),'hero-fingerprint-'));
 try{
  execFileSync('git',['init','-q',repo]);mkdirSync(join(repo,'shared'));mkdirSync(join(repo,'logs'));
  writeFileSync(join(repo,'.gitignore'),'logs/\n');writeFileSync(join(repo,'package.json'),'{}');
  const file=join(repo,'shared','protocol.mjs');writeFileSync(file,'original');
  const before=candidateFingerprint(repo);writeFileSync(join(repo,'logs','qa.json'),'evidence');
  assert.equal(candidateFingerprint(repo),before);
  writeFileSync(file,'changed');assert.notEqual(candidateFingerprint(repo),before);
 }finally{rmSync(repo,{recursive:true,force:true});}
});
