/** Read-only graph census. No platform projection or equivalence authorization. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstatSync, readFileSync, readdirSync, realpathSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readNpmLock} from '../ek30/compare.mjs';

const SHA=s=>createHash('sha256').update(s).digest('hex');
const validName=s=>typeof s==='string'&&/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(s)&&s.split('/').every(x=>x!=='.'&&x!=='..');
const validVersion=s=>typeof s==='string'&&/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(s);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const ordered=m=>[...m.entries()].sort(([a],[b])=>cmp(a,b));
const serialized=x=>JSON.stringify(x);
const same=(a,b)=>serialized(a)===serialized(b);
const nameAt=p=>p.split('node_modules/').at(-1);
const id=(p,m)=>`${p?nameAt(p):m.name}@${m.version}`;
function stat(p){try{return lstatSync(p);}catch(e){if(e.code==='ENOENT')return null;throw e;}}
function physicalDirectory(p){const s=stat(p);return s?.isDirectory()&&!s.isSymbolicLink();}
function jsonFile(p){const s=stat(p);assert(s?.isFile()&&!s.isSymbolicLink()&&s.size<=2*1024*1024,'invalid manifest file');const b=readFileSync(p);const obj=JSON.parse(b);assert(obj&&typeof obj==='object'&&!Array.isArray(obj),'invalid manifest');return {obj,hash:SHA(b)};}
function declarations(pkg,root){
  assert(!pkg.bundleDependencies&&!pkg.bundledDependencies&&!pkg.link,'unsupported bundle/link');
  assert(!root||!pkg.workspaces,'unsupported root workspaces');
  const result=new Map();
  const asMap=(v={})=>{assert(v&&typeof v==='object'&&!Array.isArray(v),'invalid declaration map');return v;};
  const opt=asMap(pkg.optionalDependencies),peerMeta=asMap(pkg.peerDependenciesMeta);
  for(const [name,m] of Object.entries(peerMeta))assert(validName(name)&&m&&typeof m==='object'&&!Array.isArray(m)&&Object.keys(m).every(k=>k==='optional')&&(m.optional===undefined||typeof m.optional==='boolean'),'unsupported peer meta');
  for(const [kind,v] of [['dependency',pkg.dependencies],['optional',opt],['peer',pkg.peerDependencies],...(root?[['dev',pkg.devDependencies]]:[])]){
    for(const [name,spec] of Object.entries(asMap(v))){assert(validName(name)&&typeof spec==='string'&&spec.length,'invalid dependency');if(kind==='dependency'&&Object.hasOwn(opt,name))continue;result.set(`${kind}:${name}`,{kind,name,spec,optionalPeer:kind==='peer'&&peerMeta[name]?.optional===true});}
  }
  return result;
}
function compatible(pkg,platform){
  for(const k of ['os','cpu','libc']){const items=pkg[k],v=platform[k];if(items===undefined)continue;assert(Array.isArray(items)&&items.every(x=>typeof x==='string'&&x.length>0)&&v,'unknown platform metadata');if(items.includes('!'+v))return false;const pos=items.filter(x=>!x.startsWith('!'));if(pos.length&&!pos.includes(v)&&!pos.includes('any'))return false;}return true;
}
function lookup(nodes,importer,name){for(let p=importer;;p=path.posix.dirname(p)){if(path.posix.basename(p)!=='node_modules'){const k=path.posix.join(p,'node_modules',name);if(nodes.has(k))return k;}if(p===''||p==='.')return null;}}
const host=()=>({os:process.platform,cpu:process.arch,libc:process.platform==='linux'&&process.report.getReport().header.glibcVersionRuntime?'glibc':undefined});
const issue=(list,code,detail)=>{assert(list.length<20000,'diagnostic issue budget exhausted; no complete verdict');list.push({code,...detail});};
const span=(pkg)=>({os:pkg.os??null,cpu:pkg.cpu??null,libc:pkg.libc??null});

function census(root,lock,platform,list){
  root=realpathSync(root);assert(physicalDirectory(root),'invalid diagnostic root');const nodes=new Map();let count=0;
  const problem=(code,detail)=>issue(list,code,detail);
  function add(rel){
    assert(++count<=5000,'package census budget exhausted; no complete verdict');const full=path.join(root,rel);
    if(!physicalDirectory(full)){problem('UNSAFE_PACKAGE_PATH',{path:rel});return;}
    try{
      const {obj:pkg,hash}=jsonFile(path.join(full,'package.json'));
      assert(validName(pkg.name)&&validVersion(pkg.version)&&(!rel||pkg.name===nameAt(rel)),'identity/alias mismatch');
      const identity=id(rel,pkg),sri=rel?lock.identities.get(identity)??null:null;
      if(rel&&sri===null)problem('UNKNOWN_LOCK_IDENTITY',{path:rel,identity});
      let decl=null,platformCompatible=null;
      try{decl=declarations(pkg,!rel);}catch(e){problem('UNSUPPORTED_MANIFEST_DECLARATIONS',{path:rel,identity,reason:e.message});}
      try{platformCompatible=compatible(pkg,platform);}catch(e){problem('INDETERMINATE_PLATFORM',{path:rel,identity,reason:e.message});}
      if(rel&&platformCompatible===false)problem('OBSERVED_INCOMPATIBLE_PACKAGE',{path:rel,identity,metadata:span(pkg)});
      nodes.set(rel,{path:rel,pkg,identity,sri,manifestSha256:hash,decl,platformCompatible});
    }catch(e){problem('UNREADABLE_OR_INVALID_PACKAGE',{path:rel,reason:e.message});}
    walk(rel);
  }
  function walk(rel){
    const nm=path.posix.join(rel,'node_modules'),full=path.join(root,nm);if(!stat(full))return;
    if(!physicalDirectory(full)){problem('UNSAFE_NODE_MODULES',{path:nm});return;}
    for(const n of readdirSync(full).sort(cmp)){
      if(n==='.bin'){if(!physicalDirectory(path.join(full,n)))problem('UNSAFE_BIN_DIRECTORY',{path:path.posix.join(nm,n)});continue;}
      if(n==='.package-lock.json'){const s=stat(path.join(full,n));if(!s?.isFile()||s.isSymbolicLink())problem('UNSAFE_METADATA',{path:path.posix.join(nm,n)});continue;}
      if(n.startsWith('@')){
        if(!validName(n+'/member')||!physicalDirectory(path.join(full,n))){problem('UNSAFE_SCOPE',{path:path.posix.join(nm,n)});continue;}
        for(const member of readdirSync(path.join(full,n)).sort(cmp)){if(!validName(n+'/'+member)||member.includes('/'))problem('UNKNOWN_PACKAGE_LAYOUT',{path:path.posix.join(nm,n,member)});else add(path.posix.join(nm,n,member));}
      }else if(!validName(n)||n.startsWith('.'))problem('UNKNOWN_PACKAGE_LAYOUT',{path:path.posix.join(nm,n)});else add(path.posix.join(nm,n));
    }
  }
  add('');
  for(let p=path.dirname(root);;p=path.dirname(p)){if(stat(path.join(p,'node_modules')))problem('ANCESTOR_NODE_MODULES',{path:path.relative(root,path.join(p,'node_modules'))});if(p===path.dirname(p))break;}
  return nodes;
}
function target(nodes,p){if(p===null)return null;const n=nodes.get(p);return {path:p,identity:n.identity,sri:n.sri};}
function actualEdges(nodes){let count=0;const result=new Map();for(const [p,n] of ordered(nodes))for(const [key,edge] of ordered(n.decl??new Map())){assert(++count<=50000,'edge budget exhausted; no complete verdict');result.set(serialized([p,key]),{importer:p,identity:n.identity,edge,target:target(nodes,lookup(nodes,p,edge.name))});}return result;}
function actualTarget(edge){return edge?.target?{identity:edge.target.identity,sri:edge.target.sri}:null;}

export function diagnoseArm(lock,root,platform=host()){
  const issues=[],nodes=census(root,lock,platform,issues),edges=actualEdges(nodes);
  const queue=[['','']],seen=new Set(),reached=new Set(),pairings=new Map(),logical=new Map();
  for(let i=0;i<queue.length;i++){
    assert(i<=50000,'pairing budget exhausted; no complete verdict');
    const [expectedPath,actualPath]=queue[i],pair=serialized([expectedPath,actualPath]);if(seen.has(pair))continue;seen.add(pair);
    const e=lock.packages.get(expectedPath),a=nodes.get(actualPath);if(!e||!a){issue(issues,'MISSING_IMPORTER',{expectedPath,actualPath});continue;}
    reached.add(actualPath);const expectedId=id(expectedPath,e);
    if(a.identity!==expectedId){issue(issues,'IMPORTER_IDENTITY_DRIFT',{expectedPath,actualPath,expectedId,actualId:a.identity});continue;}
    if(!pairings.has(expectedPath))pairings.set(expectedPath,new Set());pairings.get(expectedPath).add(actualPath);
    if(expectedPath){try{if(compatible(e,platform)&&a.platformCompatible===false)issue(issues,e.optional===true?'LOCK_PERMITS_PACKED_PLATFORM_INCOMPATIBLE':'ACTIVE_PLATFORM_CONFLICT',{expectedPath,actualPath,identity:expectedId,lockMetadata:span(e),installedMetadata:span(a.pkg),lockOptional:e.optional===true});}catch(err){issue(issues,'INDETERMINATE_LOCK_PLATFORM',{expectedPath,reason:err.message});}}
    let expectedDecl;try{expectedDecl=declarations(e,!expectedPath);}catch(err){issue(issues,'UNSUPPORTED_LOCK_DECLARATIONS',{expectedPath,reason:err.message});continue;}
    if(!a.decl)continue;
    for(const key of [...new Set([...expectedDecl.keys(),...a.decl.keys()])].sort(cmp)){
      const ex=expectedDecl.get(key),ac=a.decl.get(key),actual=edges.get(serialized([actualPath,key]));
      const detail={expectedPath,actualPath,importerIdentity:expectedId,key,expectedDeclaration:ex??null,actualDeclaration:ac??null,actualTarget:actual?.target??null};
      if(!same(ex??null,ac??null))issue(issues,'DECLARATION_DIFF',detail);
      const rowKey=serialized([expectedPath,key]),value={declaration:ac??null,target:actualTarget(actual)};
      if(logical.has(rowKey)&&!same(logical.get(rowKey),value))issue(issues,'AMBIGUOUS_LOGICAL_PAIR',{...detail,prior:logical.get(rowKey),current:value});else logical.set(rowKey,value);
      if(!ex)continue;
      const pinned=lookup(lock.packages,expectedPath,ex.name);let expectedTarget=null,platformOmitted=false;
      if(pinned!==null){const pkg=lock.packages.get(pinned);expectedTarget={path:pinned,identity:id(pinned,pkg),sri:pkg.integrity};try{platformOmitted=!compatible(pkg,platform);}catch(err){issue(issues,'INDETERMINATE_LOCK_TARGET_PLATFORM',{...detail,expectedTarget,reason:err.message});continue;}
        if(platformOmitted&&!(pkg.optional===true&&['optional','peer'].includes(ex.kind)))issue(issues,'INCOMPATIBLE_REQUIRED_LOCK_EDGE',{...detail,expectedTarget});
      }else if(ex.kind!=='peer')issue(issues,'UNLOCKED_EDGE',{...detail});
      if(pinned===null||platformOmitted){if(actual?.target)issue(issues,platformOmitted?'UNEXPECTED_LOCK_PLATFORM_TARGET':'UNEXPECTED_PEER_TARGET',{...detail,expectedTarget});continue;}
      if(!actual?.target){issue(issues,'MISSING_LOCK_PERMITTED_TARGET',{...detail,expectedTarget,lockTargetOptional:lock.packages.get(pinned).optional===true,lockTargetMetadata:span(lock.packages.get(pinned))});continue;}
      if(actual.target.identity!==expectedTarget.identity||actual.target.sri!==expectedTarget.sri){issue(issues,'RESOLVED_TARGET_DRIFT',{...detail,expectedTarget});continue;}
      queue.push([pinned,actual.target.path]);
    }
  }
  for(const [p,n] of ordered(nodes))if(!reached.has(p))issue(issues,'UNPAIRED_ACTUAL_PACKAGE',{path:p,identity:n.identity,sri:n.sri});
  for(const [p,ps] of ordered(pairings))if(ps.size>1)issue(issues,'MULTIPLE_PHYSICAL_PAIRINGS',{expectedPath:p,actualPaths:[...ps].sort(cmp)});
  const inventory=ordered(nodes).map(([p,n])=>[p,{identity:n.identity,sri:n.sri,manifestSha256:n.manifestSha256,platform:span(n.pkg),platformCompatible:n.platformCompatible}]);
  const actual=ordered(edges);const logicalRows=ordered(logical);
  const unpairedLock=ordered(lock.packages).filter(([p])=>!pairings.has(p)).map(([p,m])=>[p,{identity:id(p,m),sri:m.integrity??null,lockOptional:m.optional===true,platform:span(m)}]);
  return {issues,inventory,actualEdges:actual,logicalRows,unpairedLock,pairings:ordered(pairings).map(([p,s])=>[p,[...s].sort(cmp)]),physicalSha256:SHA(serialized([inventory,actual])),logicalSha256:SHA(serialized(logicalRows))};
}
function differences(left,right){const l=new Map(left),r=new Map(right);return [...new Set([...l.keys(),...r.keys()])].sort(cmp).flatMap(key=>same(l.get(key),r.get(key))?[]:[{key,npm:l.get(key)??null,bun:r.get(key)??null}]);}
export function compareDiagnostic(lock,npmRoot,bunRoot,platform=host()){
  const npm=diagnoseArm(lock,npmRoot,platform),bun=diagnoseArm(lock,bunRoot,platform);
  const inventoryDiff=differences(npm.inventory,bun.inventory),edgeDiff=differences(npm.actualEdges,bun.actualEdges),logicalDiff=differences(npm.logicalRows,bun.logicalRows);
  return {diagnosticOnly:true,platform,npm,bun,inventoryDiff,edgeDiff,logicalDiff,physicalObservation:inventoryDiff.length||edgeDiff.length?'DIFFERENT':'NO_RECORDED_DIFFERENCE',logicalObservation:logicalDiff.length?'DIFFERENT':'NO_RECORDED_DIFFERENCE',equivalenceVerdict:'NOT_ADJUDICATED',projectionApproved:false};
}
if(process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url))){
  assert.equal(process.argv.length,5,'usage: graph.mjs npm-root bun-root report.json');const [, ,npmRoot,bunRoot,out]=process.argv;
  const result=compareDiagnostic(readNpmLock(npmRoot),npmRoot,bunRoot);writeFileSync(out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  for(const arm of ['npm','bun']){for(const row of result[arm].issues)console.log(JSON.stringify({arm,...row}));for(const [expectedPath,row] of result[arm].unpairedLock)console.log(JSON.stringify({arm,code:'UNPAIRED_LOCK_INVENTORY',expectedPath,...row}));}
  for(const kind of ['inventoryDiff','edgeDiff','logicalDiff'])for(const row of result[kind])console.log(JSON.stringify({kind,...row}));
  console.log(JSON.stringify({diagnosticOnly:true,physicalObservation:result.physicalObservation,logicalObservation:result.logicalObservation,inventoryDifferences:result.inventoryDiff.length,edgeDifferences:result.edgeDiff.length,logicalDifferences:result.logicalDiff.length,npmIssues:result.npm.issues.length,bunIssues:result.bun.issues.length,equivalenceVerdict:result.equivalenceVerdict,projectionApproved:false}));
}
