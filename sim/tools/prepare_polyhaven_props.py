"""Build self-contained GLBs from the public, fixed Poly Haven dependencies."""
from pathlib import Path
import concurrent.futures,hashlib,struct,json,urllib.request
from urllib.parse import urlsplit
d=Path(__file__).resolve().parents[2] / '.local/decision-engine/scene-intake'
d.mkdir(parents=True,exist_ok=True)
def fetch(row):
    if urlsplit(row['url']).hostname!='dl.polyhaven.org' or not 0<row['size']<3_000_000: raise ValueError('unexpected asset location or size')
    with urllib.request.urlopen(row['url'], timeout=20) as r: data=r.read(row['size']+1)
    assert len(data)==row['size'] and hashlib.md5(data).hexdigest()==row['md5']
    return data
MANIFESTS={"sofa_02":"ec2590dc8433a523d0fe9e507766c16f",
           "vintage_day_bed":"1e252681b0bfdbe4aff997f52ea95101"}

for name,md5 in MANIFESTS.items():
    with urllib.request.urlopen('https://api.polyhaven.com/files/'+name,timeout=15) as res:
        t=json.loads(res.read(2_000_000))['gltf']['1k']['gltf']
    if t['md5']!=md5: raise ValueError('asset changed; review before replacing '+name)
    g=json.loads(fetch(t));refs=t['include']
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as e:
        data=dict(zip(refs,e.map(fetch,refs.values())))
    def pad(b,c=b'\x00'):return b+c*((-len(b))%4)
    assert len(g['buffers'])==1
    body=pad(data[g['buffers'][0].pop('uri')])
    for im in g['images']:
        url=im.pop('uri')
        orig=data[url]
        im.update(bufferView=len(g['bufferViews']),mimeType='image/jpeg')
        g['bufferViews'].append({'buffer':0,'byteOffset':len(body),'byteLength':len(orig)})
        body+=pad(orig)
    g['buffers'][0]['byteLength']=len(body)
    g['asset']['copyright']='Poly Haven CC0; original asset '+name
    h=pad(json.dumps(g,separators=(',',':')).encode(),b' ')
    packed=struct.pack('<4sII',b'glTF',2,28+len(h)+len(body))+struct.pack('<I4s',len(h),b'JSON')+h+struct.pack('<I4s',len(body),b'BIN\x00')+body
    path=d/(name+'.glb');path.write_bytes(packed)
    print(path,len(packed),hashlib.sha256(packed).hexdigest())
