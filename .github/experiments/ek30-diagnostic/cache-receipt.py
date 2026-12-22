"""Read exact selected tarballs ONLY from the isolated npm CACache. Never fetch/extract/execute."""
import base64
import hashlib
import json
import re
import stat
import sys
import tarfile
from pathlib import Path, PurePosixPath

LOCK_SHA = 'ce4a5f747b53589b6f18497f426d2bd1cebfcf63196b84b65267e5d4b79c61be'
SELECTED = {
 '@napi-rs/simple-git':'1.2.0','@napi-rs/simple-git-linux-x64-gnu':'1.2.0','@napi-rs/simple-git-linux-x64-musl':'1.2.0',
 'sharp':'0.35.5','@img/sharp-linux-x64':'0.35.5','@img/sharp-linuxmusl-x64':'0.35.5','@img/sharp-libvips-linux-x64':'1.3.4','@img/sharp-libvips-linuxmusl-x64':'1.3.4',
 '@myriaddreamin/typst-ts-node-compiler':'0.7.0','@myriaddreamin/typst-ts-node-compiler-linux-x64-gnu':'0.7.0','@myriaddreamin/typst-ts-node-compiler-linux-x64-musl':'0.7.0',
 '@parcel/watcher':'2.6.0','@parcel/watcher-linux-x64-glibc':'2.6.0','@parcel/watcher-linux-x64-musl':'2.6.0',
 'lightningcss':'1.33.0','lightningcss-linux-x64-gnu':'1.33.0','lightningcss-linux-x64-musl':'1.33.0',
}
MAX_COMPRESSED=40*1024*1024
MAX_UNPACKED=80*1024*1024
MAX_TOTAL_COMPRESSED=180*1024*1024
MAX_TOTAL_UNPACKED=320*1024*1024
MAX_MEMBERS=4000
MAX_MANIFEST=256*1024

def file_hash(f, kind='sha256'):
 h=hashlib.new(kind)
 while True:
  buf=f.read(1024*1024)
  if not buf:break
  h.update(buf)
 return h

def object_path(cache,sri):
 if not re.fullmatch(r'sha512-[A-Za-z0-9+/]{86}==',sri):raise ValueError('invalid single SHA512 lock integrity')
 digest=base64.b64decode(sri[7:],validate=True).hex()
 if len(digest)!=128:raise ValueError('invalid SHA512 digest length')
 root=Path(cache).resolve(strict=True)
 return root,root/'_cacache/content-v2/sha512'/digest[:2]/digest[2:4]/digest[4:]

def selected_file(name):
 return name.endswith(('.js','.cjs','.mjs','.node','.wasm')) or re.search(r'\.so(?:\.[0-9]+)*$',name) is not None

def attest(cache,name,expected,compressed_limit=MAX_COMPRESSED,unpacked_limit=MAX_UNPACKED):
 status={'name':name,'version':expected.get('version'),'integrity':expected.get('integrity'),'status':'UNATTESTED'}
 try:
  version=expected['version'];sri=expected['integrity']
  if expected['resolved']!=f'https://registry.npmjs.org/{name}/-/{name.split("/")[-1]}-{version}.tgz':raise ValueError('not exact registry source')
  root,p=object_path(cache,sri)
  if not p.exists():return {**status,'status':'UNATTESTED_CACHE_MISSING'}
  if p.resolve(strict=True)!=p or not p.is_relative_to(root) or not stat.S_ISREG(p.lstat().st_mode):raise ValueError('unsafe cache path')
  size=p.stat().st_size;status['compressedBytes']=size
  if size>compressed_limit:return {**status,'status':'UNATTESTED_COMPRESSED_BUDGET'}
  with p.open('rb') as f:
   if 'sha512-'+base64.b64encode(file_hash(f,'sha512').digest()).decode()!=sri:return {**status,'status':'UNATTESTED_SRI_MISMATCH'}
   f.seek(0);manifest=None;files={};seen=set();total=0
   with tarfile.open(fileobj=f,mode='r|gz') as archive:
    for member in archive:
     total+=member.size;status['unpackedBytes']=total
     if total>unpacked_limit: return {**status,'status':'UNATTESTED_UNPACKED_BUDGET','unpackedBytes':total}
     if len(seen)>=MAX_MEMBERS:return {**status,'status':'UNATTESTED_MEMBER_BUDGET'}
     rel=PurePosixPath(member.name)
     if rel.is_absolute() or not rel.parts or rel.parts[0]!='package' or '..' in rel.parts or str(rel)!=member.name.rstrip('/') or str(rel) in seen:raise ValueError('unsafe/duplicate archive member')
     seen.add(str(rel))
     wanted=str(rel)=='package/package.json' or selected_file(str(rel))
     if not wanted:continue # No extraction, no link traversal, no executing any member.
     if not member.isfile():raise ValueError('selected archive member is not regular')
     data=archive.extractfile(member)
     if str(rel)=='package/package.json':
      if member.size>MAX_MANIFEST:raise ValueError('oversized manifest')
      raw=data.read(MAX_MANIFEST+1);manifest=json.loads(raw);digest=hashlib.sha256(raw).hexdigest()
     else:digest=file_hash(data).hexdigest()
     files[str(rel)]={'sha256':digest,'bytes':member.size}
  status['unpackedBytes']=total
  if not isinstance(manifest,dict) or manifest.get('name')!=name or manifest.get('version')!=version:raise ValueError('missing/wrong packed identity')
  keys=('os','cpu','libc','dependencies','optionalDependencies','peerDependencies','peerDependenciesMeta')
  delta={k:{'lock':expected.get(k),'packed':manifest.get(k)} for k in keys if expected.get(k)!=manifest.get(k)}
  return {**status,'status':'SRI_ATTESTED','manifest':{k:manifest.get(k) for k in ('name','version',*keys,'main','exports')},'lockVsManifest':delta,'fileHashes':files}
 except (OSError,ValueError,TypeError,KeyError,tarfile.TarError,EOFError) as exc:
  return {**status,'status':'UNATTESTED_INVALID_CACHE_OR_ARCHIVE','reason':str(exc)}

def collect(cache,lock):
 receipts=[];c=0;u=0
 for name,version in SELECTED.items():
  row=lock['packages'].get('node_modules/'+name)
  if not isinstance(row,dict) or row.get('version')!=version: receipts.append({'name':name,'status':'UNATTESTED_LOCK_ENTRY_CHANGED'});continue
  if c>=MAX_TOTAL_COMPRESSED or u>=MAX_TOTAL_UNPACKED:receipts.append({'name':name,'status':'UNATTESTED_TOTAL_BUDGET'});continue
  r=attest(cache,name,row,min(MAX_COMPRESSED,MAX_TOTAL_COMPRESSED-c),min(MAX_UNPACKED,MAX_TOTAL_UNPACKED-u));receipts.append(r)
  c+=r.get('compressedBytes',0);u+=r.get('unpackedBytes',0)
 return receipts

if __name__=='__main__':
 if len(sys.argv)!=4:raise SystemExit('usage: cache-receipt.py npm-cache lock.json receipt.json')
 raw=Path(sys.argv[2]).read_bytes()
 if hashlib.sha256(raw).hexdigest()!=LOCK_SHA:raise SystemExit('wrong lock authority')
 results=collect(sys.argv[1],json.loads(raw))
 with Path(sys.argv[3]).open('x') as out:json.dump(results,out,indent=2);out.write('\n')
 # Log metadata, archive status and all selected digests, but never package content.
 for record in results:print(json.dumps(record,separators=(',',':')))
