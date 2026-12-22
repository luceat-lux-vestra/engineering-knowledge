import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtempSync,realpathSync,mkdirSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {verifyInstalledReceipt,singlePairedPath,hostGuard} from './probe.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
function fixture(t){const root=realpathSync(mkdtempSync(path.join(tmpdir(),'ek30-probe-test-')));t.after(()=>rmSync(root,{recursive:true,force:true}));const relative='node_modules/pkg',dir=path.join(root,relative);mkdirSync(dir,{recursive:true});const m=Buffer.from(JSON.stringify({name:'pkg',version:'1.0.0'})),native=Buffer.from('offline-fixture-not-an-executable');writeFileSync(path.join(dir,'package.json'),m);writeFileSync(path.join(dir,'pkg.node'),native);const receipt={name:'pkg',version:'1.0.0',status:'SRI_ATTESTED',fileHashes:{'package/package.json':{bytes:m.length,sha256:hash(m)},'package/pkg.node':{bytes:native.length,sha256:hash(native)}}};return {root,relative,dir,receipt,native};}
test('attested physical package files accepted without native execution',t=>{const f=fixture(t);assert.equal(verifyInstalledReceipt(f.root,f.relative,f.receipt).map.size,2);});
test('unattested cache cannot provide load evidence',t=>{const f=fixture(t);f.receipt.status='UNATTESTED_CACHE_MISSING';assert.throws(()=>verifyInstalledReceipt(f.root,f.relative,f.receipt),/UNATTESTED_CACHE/);});
test('tampered bytes rejected',t=>{const f=fixture(t);writeFileSync(path.join(f.dir,'pkg.node'),Buffer.alloc(f.native.length));assert.throws(()=>verifyInstalledReceipt(f.root,f.relative,f.receipt),/digest mismatch/);});
test('symlink rejected even with correct bytes',t=>{const f=fixture(t);const p=path.join(f.dir,'pkg.node');rmSync(p);const other=path.join(f.root,'other.node');writeFileSync(other,f.native);symlinkSync(other,p);assert.throws(()=>verifyInstalledReceipt(f.root,f.relative,f.receipt),/aliased/);});
test('missing or ambiguous logical package pairing is blocked',()=>{assert.throws(()=>singlePairedPath({pairings:[]},'pkg'),/LOCK_PAIR_MISSING/);assert.throws(()=>singlePairedPath({pairings:[['node_modules/pkg',['a','b']]]},'pkg'),/LOCK_PAIR_AMBIGUOUS/);});
test('non-Linux host rejected before any native call',()=>{if(process.platform!=='linux')assert.throws(()=>hostGuard(),/HOSTED_LINUX_ONLY/);});
