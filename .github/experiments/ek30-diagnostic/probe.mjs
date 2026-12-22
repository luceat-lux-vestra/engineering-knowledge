/** Hosted-only, evidence-only per-family runtime binding probe. No projection. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,realpathSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';

const base='c0f553f893cfd76f3c0bbe8ba0da91588844e216';
const families={
 'simple-git':{wrapper:'@napi-rs/simple-git',gnu:['@napi-rs/simple-git-linux-x64-gnu'],musl:['@napi-rs/simple-git-linux-x64-musl'],cjs:'index.js',modes:['cjs']},
 sharp:{wrapper:'sharp',gnu:['@img/sharp-linux-x64','@img/sharp-libvips-linux-x64'],musl:['@img/sharp-linuxmusl-x64','@img/sharp-libvips-linuxmusl-x64'],cjs:'dist/index.cjs',esm:'dist/index.mjs',modes:['cjs','esm']},
 typst:{wrapper:'@myriaddreamin/typst-ts-node-compiler',gnu:['@myriaddreamin/typst-ts-node-compiler-linux-x64-gnu'],musl:['@myriaddreamin/typst-ts-node-compiler-linux-x64-musl'],cjs:'index.js',modes:['cjs']},
 parcel:{wrapper:'@parcel/watcher',gnu:['@parcel/watcher-linux-x64-glibc'],musl:['@parcel/watcher-linux-x64-musl'],cjs:'index.js',modes:['cjs']},
 lightning:{wrapper:'lightningcss',gnu:['lightningcss-linux-x64-gnu'],musl:['lightningcss-linux-x64-musl'],cjs:'node/index.js',esm:'node/index.mjs',modes:['cjs','esm']},
};
const hash=b=>createHash('sha256').update(b).digest('hex');
function inside(root,rel){
 assert(typeof rel==='string'&&rel.length&&!path.isAbsolute(rel)&&rel.split('/').every(x=>x&&x!=='.'&&x!=='..'),'unsafe relative path');
 const p=path.resolve(root,rel);assert(path.relative(root,p)===rel&&realpathSync(p)===p,'aliased/outside graph path');return p;
}
export function singlePairedPath(graphArm,name){const rows=graphArm.pairings.filter(([p])=>p==='node_modules/'+name);assert.equal(rows.length,1,'LOCK_PAIR_MISSING');assert.equal(rows[0][1].length,1,'LOCK_PAIR_AMBIGUOUS');return rows[0][1][0];}
export function verifyInstalledReceipt(root,relative,receipt){
 assert.equal(receipt?.status,'SRI_ATTESTED','UNATTESTED_CACHE');const dir=inside(root,relative);
 assert(lstatSync(dir).isDirectory(),'invalid package directory');const map=new Map();
 assert(receipt.fileHashes['package/package.json'],'missing attested manifest');
 for(const [p,row] of Object.entries(receipt.fileHashes)){
  assert(p.startsWith('package/'),'invalid archive prefix');const rel=p.slice(8),file=inside(dir,rel),s=lstatSync(file);
  assert(s.isFile()&&!s.isSymbolicLink()&&s.size===row.bytes&&s.size<=80*1024*1024,'packed file size/type mismatch');
  assert.equal(hash(readFileSync(file)),row.sha256,'packed file digest mismatch: '+rel);map.set(rel,file);
 }
 const manifest=JSON.parse(readFileSync(map.get('package.json'),'utf8'));
 assert.equal(manifest.name,receipt.name);assert.equal(manifest.version,receipt.version);
 return {dir,map,manifest};
}
function singleFile(pkg,pattern){const entries=[...pkg.map].filter(([p])=>pattern.test(p));assert.equal(entries.length,1,'expected exactly one native member');return entries[0][1];}
function expectedEntry(pkg,entry){const p=pkg.map.get(entry);assert(p,'expected packed loader missing');return p;}
function presentVariantStatus(root,arm,receipt,name){
 const identity=name+'@'+(receipt?.version??'unknown');const found=arm.inventory.filter(([,n])=>n.identity.startsWith(name+'@'));
 if(found.some(([,n])=>n.identity!==identity))return {name,status:'BLOCKED_VARIANT_IDENTITY_DRIFT',observed:found.map(([p,n])=>({path:p,identity:n.identity}))};
 if(!found.length)return {name,status:receipt?.status==='SRI_ATTESTED'?'NOT_OBSERVED':'NOT_OBSERVED_UNATTESTED',archiveStatus:receipt?.status??'UNATTESTED'};
 if(receipt?.status!=='SRI_ATTESTED')return {name,status:'OBSERVED_UNATTESTED',archiveStatus:receipt?.status??'UNATTESTED',paths:found.map(([p])=>p)};
 try{assert.equal(found.length,1,'multiple variant instances');const paired=singlePairedPath(arm,name);assert.equal(paired,found[0][0]);const pkg=verifyInstalledReceipt(root,paired,receipt);assert.deepEqual(pkg.manifest.libc,['musl']);return {name,status:'OBSERVED_BYTES_ATTESTED_NO_PROJECTION',path:paired};}
 catch(err){return {name,status:'BLOCKED_VARIANT',reason:err.message,paths:found.map(([p])=>p)};}
}
async function smoke(family,object,worktree){
 if(family==='simple-git'){const repo=new object.Repository(worktree);try{assert.equal(repo.head().target(),base);}finally{repo.dispose();}return {head:base};}
 if(family==='lightning'){const result=object.transform({filename:'fixture.css',code:Buffer.from('a{margin:0}'),minify:true});assert.equal(Buffer.from(result.code).toString().trim(),'a{margin:0}');return {cssSha256:hash(result.code)};}
 if(family==='sharp'){const sharp=object.default??object;const buf=await sharp(Buffer.from([10,20,30]),{raw:{width:1,height:1,channels:3}}).raw().toBuffer();assert.deepEqual([...buf],[10,20,30]);assert.equal(sharp.versions.vips,'8.18.7');return {rgb:[...buf],libvips:sharp.versions.vips};}
 const work=mkdtempSync(path.join(tmpdir(),'ek30-native-smoke-'));
 try{
  if(family==='parcel'){const dir=path.join(work,'watch');mkdirSync(dir);const snap=path.join(work,'snapshot');await object.writeSnapshot(dir,snap);const file=path.join(dir,'fixture.txt');writeFileSync(file,'fixture');const events=await object.getEventsSince(dir,snap);assert(Array.isArray(events)&&events.some(e=>e.type==='create'&&path.resolve(e.path)===file),'missing native watcher event');return {created:true};}
  if(family==='typst'){const compiler=object.NodeCompiler.create({workspace:work});const res=compiler.compile({mainFileContent:'#set page(width: 100mm, height: 100mm)\n#rect(width: 10mm, height: 10mm)'});assert.equal(res.hasError(),false);assert.equal(res.result?.numOfPages,1);return {pages:1};}
  assert.fail('unsupported family');
 }finally{rmSync(work,{recursive:true,force:true});}
}
export function hostGuard(){
 assert.equal(process.platform,'linux','HOSTED_LINUX_ONLY');assert.equal(process.arch,'x64','HOSTED_X64_ONLY');assert.equal(process.version,'v26.15.1','PINNED_NODE_ONLY');process.report.excludeNetwork=true;
 assert(process.report.getReport().header.glibcVersionRuntime,'GLIBC_HOST_REQUIRED');
 for(const k of Object.keys(process.env))assert(k!=='NODE_OPTIONS'&&k!=='NODE_PATH'&&!/^(?:NAPI_RS_|LD_|SHARP_|CSS_TRANSFORMER_)/.test(k),'UNEXPECTED_LOADER_OVERRIDE');
}
async function probe(family,mode,rootArg,armName,graphPath,receiptPath){
 hostGuard();const spec=families[family];assert(spec&&spec.modes.includes(mode),'unsupported probe');assert(['npm','bun'].includes(armName));
 const root=realpathSync(rootArg),arm=JSON.parse(readFileSync(graphPath,'utf8'))[armName],receipts=JSON.parse(readFileSync(receiptPath,'utf8'));
 const get=name=>receipts.find(r=>r.name===name);
 const variant=spec.musl.map(name=>presentVariantStatus(root,arm,get(name),name));
 try{
  const verify=name=>verifyInstalledReceipt(root,singlePairedPath(arm,name),get(name));
  const wrapper=verify(spec.wrapper),active=spec.gnu.map(verify);for(const gnu of active)assert.deepEqual(gnu.manifest.libc,['glibc'],'active package libc metadata');
  const req=createRequire(path.join(root,'package.json')),wrapperEntry=expectedEntry(wrapper,spec[mode]);assert.equal(req.resolve(spec.wrapper),expectedEntry(wrapper,spec.cjs),'root wrapper resolution differs');
  const importer=createRequire(wrapperEntry),native=singleFile(active[0],/\.node$/);
  if(family==='sharp'){
   const entry=expectedEntry(active[0],'index.cjs');assert.equal(importer.resolve(spec.gnu[0]+'/sharp.node'),entry,'unexpected addon resolver');
   const libvips=active[1],library=expectedEntry(libvips,'lib/libvips-cpp.so.8.18.7');assert.equal(createRequire(entry).resolve(spec.gnu[1]+'/binary'),library,'unexpected libvips resolver');
  }else{assert.equal(importer.resolve(spec.gnu[0]),native,'unexpected native resolver');}
  assert(!Object.keys(req.cache).some(p=>p.endsWith('.node')),'not a fresh process');
  const object=mode==='esm'?await import(pathToFileURL(wrapperEntry).href):req(spec.wrapper);
  const result=await smoke(family,object,path.dirname(root));
  const loaded=Object.keys(req.cache).filter(p=>p.endsWith('.node'));assert.deepEqual(loaded,[native],'unexpected native loaded');
  if(family==='simple-git')assert.equal(object,req.cache[native].exports,'native export alias mismatch');
  let libraries=[];
  if(family==='sharp'){
   const libvips=active[1],expected=expectedEntry(libvips,'lib/libvips-cpp.so.8.18.7');
   const found=process.report.getReport().sharedObjects.filter(p=>/libvips[^/]*\.so/.test(path.basename(p))).map(p=>realpathSync(p));
   assert(found.includes(expected),'attested GNU libvips not actually loaded');
   assert(found.every(p=>[...libvips.map.values()].includes(p)),'unattested/global/musl libvips loaded');libraries=found.map(p=>path.relative(root,p));
  }
  return {family,mode,arm:armName,status:'ACTUAL_GNU_LOAD_VERIFIED_DIAGNOSTIC_ONLY',native:path.relative(root,native),nativeSha256:hash(readFileSync(native)),libraries,variant,result,projectionApproved:false};
 }catch(err){return {family,mode,arm:armName,status:'BLOCKED_NATIVE_PROBE',reason:err.message,variant,projectionApproved:false};}
}
if(process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url))){
 try{assert.equal(process.argv.length,8,'usage probe.mjs family mode root arm graph receipt');const result=await probe(...process.argv.slice(2));console.log(JSON.stringify(result));if(result.status.startsWith('BLOCKED'))process.exitCode=2;}
 catch(err){console.log(JSON.stringify({family:process.argv[2],mode:process.argv[3],arm:process.argv[5],status:'BLOCKED_PROBE_GUARD',reason:err.message,projectionApproved:false}));process.exitCode=2;}
}
