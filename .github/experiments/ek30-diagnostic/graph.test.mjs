import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {readNpmLock} from '../ek30/compare.mjs';
import {compareDiagnostic,diagnoseArm} from './graph.mjs';
const platform={os:'linux',cpu:'x64',libc:'glibc'};
const n=s=>'node_modules/'+s;
const pkg=(name,version='1.0.0',extra={})=>({version,resolved:`https://registry.npmjs.org/${name}/-/${name.split('/').at(-1)}-${version}.tgz`,integrity:'sha512-'+createHash('sha512').update(name+version).digest('base64'),...extra});
function fixture(t){
 const dir=mkdtempSync(path.join(tmpdir(),'ek30-diagnostic-fixture-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const packages={'':{name:'root',version:'1.0.0',dependencies:{fdir:'1',helper:'*'},devDependencies:{dev:'1'}},[n('fdir')]:pkg('fdir','1.0.0',{optionalDependencies:{native1:'1',native2:'1'},peerDependencies:{picomatch:'^3 || ^4'},peerDependenciesMeta:{picomatch:{optional:true}}}),[n('native1')]:pkg('native1','1.0.0',{optional:true,os:['linux'],cpu:['x64']}),[n('native2')]:pkg('native2','1.0.0',{optional:true,os:['linux'],cpu:['x64']}),[n('picomatch')]:pkg('picomatch','2.3.2'),[n('helper')]:pkg('helper','1.0.0',{dependencies:{picomatch:'4'}}),[n('helper')+'/'+n('picomatch')]:pkg('picomatch','4.0.7'),[n('dev')]:pkg('dev')};
 writeFileSync(path.join(dir,'package-lock.json'),JSON.stringify({lockfileVersion:3,packages}));
 const install=(arm,p=structuredClone(packages))=>{const root=path.join(dir,arm);for(const [pname,v] of Object.entries(p)){const dest=path.join(root,pname);mkdirSync(dest,{recursive:true});writeFileSync(path.join(dest,'package.json'),JSON.stringify(pname?{...v,name:pname.split('node_modules/').at(-1)}:v));}return root;};
 return {packages,install,lock:readNpmLock(dir)};
}
test('all candidate platform anomalies, independent active peer drift and unknown actual packages collected together',t=>{
 const f=fixture(t),npm=structuredClone(f.packages),bun=structuredClone(f.packages);
 npm[n('native1')].libc=['musl'];npm[n('native2')].libc=['musl'];delete bun[n('native1')];delete bun[n('native2')];
 bun[n('fdir')+'/'+n('picomatch')]=bun[n('helper')+'/'+n('picomatch')];
 bun[n('unknown')]=pkg('unknown','1.0.0',{dependencies:{picomatch:'*'}});delete bun[n('dev')];
 const r=compareDiagnostic(f.lock,f.install('npm',npm),f.install('bun',bun),platform);
 assert.equal(r.npm.issues.filter(x=>x.code==='LOCK_PERMITS_PACKED_PLATFORM_INCOMPATIBLE').length,2);
 assert.equal(r.bun.issues.filter(x=>x.code==='MISSING_LOCK_PERMITTED_TARGET').length,3);
 const drift=r.bun.issues.find(x=>x.code==='RESOLVED_TARGET_DRIFT');assert.equal(drift.expectedTarget.identity,'picomatch@2.3.2');assert.equal(drift.actualTarget.identity,'picomatch@4.0.7');
 assert(r.bun.issues.some(x=>x.code==='UNKNOWN_LOCK_IDENTITY'));assert(r.bun.issues.some(x=>x.code==='UNPAIRED_ACTUAL_PACKAGE'&&x.identity==='unknown@1.0.0'));
 assert(r.bun.actualEdges.some(([,row])=>row.importer===n('unknown')&&row.target.identity==='picomatch@2.3.2'));
 assert.equal(r.physicalObservation,'DIFFERENT');assert.equal(r.logicalObservation,'DIFFERENT');assert.equal(r.equivalenceVerdict,'NOT_ADJUDICATED');assert.equal(r.projectionApproved,false);
});
test('unsafe symlink does not get followed and other anomalies are recorded',t=>{
 const f=fixture(t),p=structuredClone(f.packages);delete p[n('dev')];const root=f.install('unsafe',p);
 symlinkSync(path.join(root,n('helper')),path.join(root,n('unknown')));
 const r=diagnoseArm(f.lock,root,platform);assert(r.issues.some(x=>x.code==='UNSAFE_PACKAGE_PATH'));assert(r.issues.some(x=>x.code==='MISSING_LOCK_PERMITTED_TARGET'&&x.key==='dev:dev'));assert(!r.inventory.some(([x])=>x===n('unknown')));
});
test('declared root dependency adding unknown edge is not masked by inventory parity',t=>{
 const f=fixture(t),p=structuredClone(f.packages);p[''].dependencies.extra='1';const r=compareDiagnostic(f.lock,f.install('npm'),f.install('bun',p),platform);assert(r.bun.issues.some(x=>x.code==='DECLARATION_DIFF'&&x.key==='dependency:extra'));assert.equal(r.logicalObservation,'DIFFERENT');
});
test('different physical placement retained even when logical targets identical',t=>{
 const f=fixture(t),p=structuredClone(f.packages);p[n('fdir')+'/'+n('native1')]=p[n('native1')];delete p[n('native1')];
 const r=compareDiagnostic(f.lock,f.install('npm'),f.install('bun',p),platform);
 assert.equal(r.logicalObservation,'NO_RECORDED_DIFFERENCE');assert.equal(r.physicalObservation,'DIFFERENT');assert.equal(r.projectionApproved,false);
});
test('equal observations never provide a promotion/equivalence verdict',t=>{const f=fixture(t);const r=compareDiagnostic(f.lock,f.install('a'),f.install('b'),platform);assert.equal(r.physicalObservation,'NO_RECORDED_DIFFERENCE');assert.equal(r.logicalObservation,'NO_RECORDED_DIFFERENCE');assert.equal(r.equivalenceVerdict,'NOT_ADJUDICATED');assert.equal(r.projectionApproved,false);});
