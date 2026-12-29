"""Fit a CPU word-level neural LM from private authored stems only, no user uploads.
Python 3, NumPy. The grade split precedes vocabulary fitting. No Qwen updates.
"""
from pathlib import Path
import base64, collections, json, os, re
for name in ['OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS']:
    os.environ[name]='1'
import numpy as np
here=Path(__file__).resolve().parent
bank=here.parent/'cloudflare/published81/wisaa/bank-packs/v8-1447h'
def tokens(text):
    return tuple(re.findall('[ء-ي]+',re.sub('[ً-ٟـ]','',text)))
train=set()
held=set()
for f in sorted(bank.glob('*.json')):
    if not re.match(r'(pair19-)?[msp][1-6](?:-|[.])',f.name):continue
    pack=json.loads(f.read_text(encoding='utf-8'))
    if pack.get('rightsStatus')!='original_authored_1447h' or pack.get('isOfficialExam') is not False:continue
    items=pack.get('items',[]) or [x for sem in pack['semesters'].values() for m in sem['models'] for x in m['items']]
    for item in items:
        ws=tokens(item['q'])
        if 4<=len(ws)<=55:
            (held if pack['gradeId'] in ('m1','p5','s2') else train).add(ws)
held-=train
assert len(train)>500 and len(held)>100
freq=collections.Counter(w for seq in sorted(train) for w in seq)
vocab=['<unk>','<bos>','<eos>']+[w for w,_ in freq.most_common(1347)]
ids={t:i for i,t in enumerate(vocab)}
def dataset(seqs):
    rows=[]
    for ws in sorted(seqs):
        ts=[1,1]+[ids.get(t,0) for t in ws]+[2]
        rows.extend(zip(ts,ts[1:],ts[2:]))
    return np.array(rows)
a,b=dataset(train),dataset(held)
rng=np.random.default_rng(2112)
v=len(vocab)
d,h=14,20
params=[rng.normal(0,.15,(v,d)),rng.normal(0,.16,(2*d,h)),np.zeros(h),rng.normal(0,.14,(h,v)),np.zeros(v)]
def forward(data,params):
    E,W,C,U,B=params
    x=E[data[:,:2]].reshape(-1,2*d)
    z=np.tanh(x@W+C)
    logits=z@U+B
    p=np.exp(logits-logits.max(axis=1,keepdims=True))
    p/=p.sum(axis=1,keepdims=True)
    return x,z,p
m=[np.zeros_like(x) for x in params]
s=[np.zeros_like(x) for x in params]
step=0
for epoch in range(9):
    order=rng.permutation(len(a))
    for k in range(0,len(a),256):
        batch=a[order[k:k+256]]
        E,W,C,U,B=params
        x,z,g=forward(batch,params)
        g[np.arange(len(batch)),batch[:,2]]-=1
        g/=len(batch)
        dz=(g@U.T)*(1-z*z)
        de=np.zeros_like(E)
        np.add.at(de,batch[:,:2],(dz@W.T).reshape(-1,2,d))
        step+=1
        for i,grad in enumerate([de,x.T@dz,dz.sum(axis=0),z.T@g,g.sum(axis=0)]):
            m[i]=.9*m[i]+.1*grad
            s[i]=.999*s[i]+.001*grad**2
            params[i]-=.008*(m[i]/(1-.9**step))/(np.sqrt(s[i]/(1-.999**step))+1e-8)
model=dict(schema='wisaa.wordlm.v21',vocab=vocab,d=d,h=h,weights=[])
for i,p in enumerate(params):
    scale=float(np.max(np.abs(p))/127 or 1)
    q=np.rint(p/scale).astype('int8')
    model['weights'].append([scale,base64.b64encode(q.tobytes()).decode()])
    params[i]=q*scale
uni=np.bincount(a[:,2],minlength=v)+1
uni=uni/uni.sum()
_,_,p=forward(b,params)
surprisal=-np.log(p[np.arange(len(b)),b[:,2]])
base=-np.log(uni[b[:,2]])
known=b[:,2]>=3
def ppl(x):return round(float(np.exp(x.mean())),4)
model['metrics']=dict(trainStems=len(train),heldStems=len(held),heldGrades=['p5','m1','s2'],trainTargets=len(a),heldTargets=len(b),heldUnknownRate=round(float((b[:,2]==0).mean()),4),perplexity=ppl(surprisal),unigramPerplexity=ppl(base),knownWordPerplexity=ppl(surprisal[known]),knownWordUnigramPerplexity=ppl(base[known]),vocabularySize=v,epochs=9)
print(json.dumps(model['metrics']))
assert ppl(surprisal)<ppl(base)
payload=json.dumps(model,ensure_ascii=False,separators=(',',':')).encode()
assert len(payload)<100000
(here/'word-lm-v21.json').write_bytes(payload+b'\n')
