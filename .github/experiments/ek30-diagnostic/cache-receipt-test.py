import base64, hashlib, importlib.util, io, json, pathlib, tarfile, tempfile, unittest
spec=importlib.util.spec_from_file_location('receipt',pathlib.Path(__file__).with_name('cache-receipt.py'))
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
class Receipts(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.cache=pathlib.Path(self.tmp.name)
 def fixture(self,members=None):
  if members is None:members=[('package/package.json',json.dumps({'name':'pkg','version':'1.0.0','libc':['musl']}).encode()),('package/pkg.node',b'\x7fELFfixture')]
  b=io.BytesIO()
  with tarfile.open(fileobj=b,mode='w:gz') as t:
   for name,data in members:
    info=tarfile.TarInfo(name);info.size=len(data);t.addfile(info,io.BytesIO(data))
  raw=b.getvalue();sri='sha512-'+base64.b64encode(hashlib.sha512(raw).digest()).decode();h=hashlib.sha512(raw).hexdigest();p=self.cache/'_cacache/content-v2/sha512'/h[:2]/h[2:4]/h[4:];p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(raw)
  return p,{'version':'1.0.0','integrity':sri,'resolved':'https://registry.npmjs.org/pkg/-/pkg-1.0.0.tgz'}
 def test_receipt_and_metadata_gap(self):
  p,e=self.fixture();res=r.attest(self.cache,'pkg',e);self.assertEqual(res['status'],'SRI_ATTESTED');self.assertEqual(res['lockVsManifest']['libc']['packed'],['musl']);self.assertEqual(res['fileHashes']['package/pkg.node']['sha256'],hashlib.sha256(b'\x7fELFfixture').hexdigest());self.assertTrue(p.exists())
 def test_missing_no_network(self):
  p,e=self.fixture();p.unlink();self.assertEqual(r.attest(self.cache,'pkg',e)['status'],'UNATTESTED_CACHE_MISSING')
 def test_corrupt(self):
  p,e=self.fixture();p.write_bytes(b'modified');self.assertEqual(r.attest(self.cache,'pkg',e)['status'],'UNATTESTED_SRI_MISMATCH')
 def test_symlink(self):
  p,e=self.fixture();q=p.with_name('other');p.rename(q);p.symlink_to(q);self.assertEqual(r.attest(self.cache,'pkg',e)['status'],'UNATTESTED_INVALID_CACHE_OR_ARCHIVE')
 def test_unsafe_member(self):
  p,e=self.fixture([('package/../escape',b'no')]);self.assertEqual(r.attest(self.cache,'pkg',e)['status'],'UNATTESTED_INVALID_CACHE_OR_ARCHIVE')
 def test_duplicate_member(self):
  p,e=self.fixture([('package/package.json',b'{}'),('package/package.json',b'{}')]);self.assertEqual(r.attest(self.cache,'pkg',e)['status'],'UNATTESTED_INVALID_CACHE_OR_ARCHIVE')
 def test_budget(self):
  _,e=self.fixture();self.assertEqual(r.attest(self.cache,'pkg',e,compressed_limit=1)['status'],'UNATTESTED_COMPRESSED_BUDGET');self.assertEqual(r.attest(self.cache,'pkg',e,unpacked_limit=1)['status'],'UNATTESTED_UNPACKED_BUDGET')
 def test_wrong_source(self):
  _,e=self.fixture();e['resolved']='https://alternate.invalid/pkg.tgz';self.assertEqual(r.attest(self.cache,'pkg',e)['status'],'UNATTESTED_INVALID_CACHE_OR_ARCHIVE')
if __name__=='__main__':unittest.main()
