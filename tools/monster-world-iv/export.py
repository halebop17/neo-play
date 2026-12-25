#!/usr/bin/env python3
"""export.py <neo-monster4/recomp> : the data of the Monster World IV builder, from the finished build in recomp/work (after conv.py, sound/build.py and build_neo.py).
  public/data/monster-world-iv/p-patch.bin    the program: copies from the player's ROM + the port's own bytes (FZPP, as Fantasy Zone's; prom.ts applies it)
  public/data/monster-world-iv/gfx-plan.bin   which piece of the original's graphics goes where, with which colour numbers (numbers only; gfx.ts)
  public/data/monster-world-iv/m1.bin         the sound program (the port's own) with its table
  src/builders/monster-world-iv/build.json    where the sounds are cut (sound/cuts.json), the graphics lists, SHA-1 of the release's files
Run with the Python of recomp/work/venv. Checks: every background tile is rebuilt from the plan; no literal of the patch holds MIN bytes in a row from the ROM."""
import collections,hashlib,json,os,struct,sys,zlib
import numpy as np
R=os.path.realpath(sys.argv[1]); here=os.path.dirname(os.path.abspath(__file__)); N=os.path.normpath(here+'/../..'); OUT=N+'/public/data/monster-world-iv'; SRC=N+'/src/builders/monster-world-iv'
for d in (OUT,SRC): os.makedirs(d,exist_ok=True)
sys.path.insert(0,R+'/tools'); import conv; from conv import pix,Conv,Out
W=R+'/work'; ROM=open(W+'/mw4.gen','rb').read(); sha=lambda b: hashlib.sha1(b).hexdigest(); MIN,FILL=6,12
def cart():
    g=open(W+'/neo/game.neo','rb').read(); at=4096; r=[]
    for n in struct.unpack('<6I',g[4:28]): r.append(g[at:at+n]); at+=n
    P,S,M,V,_,C=r; P=bytearray(P); P[0::2],P[1::2]=P[1::2],P[0::2]; return bytes(P),S,M,V.ljust(16<<20,b'\x80'),C[0::2],C[1::2]
P,S,M,V,C1,C2=cart()
# ---- program
def patch(src,T):
    idx=collections.defaultdict(list)
    for i in range(len(src)-MIN+1): idx[src[i:i+MIN]].append(i)
    def match(i,p):
        n=0
        while T[i+n:i+n+64]==src[p+n:p+n+64] and i+n+64<=len(T) and p+n+64<=len(src): n+=64
        while i+n<len(T) and p+n<len(src) and T[i+n]==src[p+n]: n+=1
        return n
    ops=[]; lit=bytearray(); i=last=0
    def flush():
        nonlocal lit
        if lit: ops.append(('L',bytes(lit))); lit=bytearray()
    while i<len(T):
        j=i
        while j<len(T) and T[j]==T[i]: j+=1
        best=bp=0; c=idx.get(T[i:i+MIN],()); c=c[-200:] if len(c)>200 else c
        for p in ([last] if last+MIN<=len(src) else [])+list(c):
            n=match(i,p)
            if n>best: best,bp=n,p
        if j-i>=FILL and j-i>=best: flush(); ops.append(('F',T[i],j-i)); i=j
        elif best>=MIN: flush(); ops.append(('C',bp,best)); i+=best; last=bp+best
        else: lit.append(T[i]); i+=1
    flush(); return ops
def varint(v):
    o=bytearray()
    while v>127: o.append(v&127|128); v>>=7
    o.append(v); return bytes(o)
def fzpp(ops,T):
    b=bytearray(); last=0
    for o in ops:
        if o[0]=='L': b+=b'\0'+varint(len(o[1]))+o[1]
        elif o[0]=='F': b+=bytes([2,o[1]])+varint(o[2])
        else: d=o[1]-last; b+=b'\1'+varint(d*2 if d>=0 else -d*2-1)+varint(o[2]); last=o[1]+o[2]
    z=zlib.compressobj(9,zlib.DEFLATED,-15); return struct.pack('<4sII',b'FZPP',1,len(T))+hashlib.sha1(T).digest()+struct.pack('<I',len(b))+z.compress(bytes(b))+z.flush()
ops=patch(ROM,P); have={ROM[i:i+MIN] for i in range(len(ROM)-MIN+1)}; lit=[o[1] for o in ops if o[0]=='L']
bad=[x for x in lit for i in range(len(x)-MIN+1) if x[i:i+MIN] in have and len(set(x[i:i+MIN]))>1]; print('patch: own bytes',sum(map(len,lit)),'copied',sum(o[2] for o in ops if o[0]=='C'),'literals that hold ROM bytes',len(bad)); assert not bad
open(OUT+'/p-patch.bin','wb').write(fzpp(ops,P))
# ---- graphics: conv.py's main() once more, with a note where every tile comes from
C=Conv(); C.scan(); C.swaps(); O=Out(16)
for k in C.keys: C.key(k)
C.keys and conv.fixtiles
save=conv.open if hasattr(conv,'open') else None
class Null:
    def write(s,b): Null.last=bytes(b)
conv.open=lambda f,m='r': Null() if 'w' in m else open(f,m)
for x in conv.fixtiles(C,O): C.t.new(x,x.tobytes())
assert Null.last.ljust(0x20000,b'\0')==S
for l in open(R+'/tools/pics.txt'): conv.picblocks(C,O,l,0)
a0=len(C.t.l); conv.crawl(C,O); a1=len(C.t.l); conv.genie(C); a2=len(C.t.l); conv.zoom(C); a3=len(C.t.l)
lamp=[]; add=C.t.add; calls=[0]
def noted(p,flips=True):
    n=len(C.t.l); r=add(p,flips)
    if len(C.t.l)>n: lamp.append(calls[0])
    calls[0]+=1; return r
C.t.add=noted; conv.lamp(C); assert a3+len(lamp)==len(C.t.l)
D=C.D; tab,asha,_=conv.objects(C,O); figs=[n for n in range(D.npieces()) if tab[n]!=0xffff]; figs+=[x for p in conv.PAIRS for x in p]
T=np.array(C.t.l[:a0]); q=np.stack([T[:,:8,:8],T[:,:8,8:],T[:,8:,:8],T[:,8:,8:]],1).reshape(-1,8,8)
np_=D.npieces(); pool=np.concatenate([np.repeat(np.arange(16,dtype=np.uint8),64).reshape(16,8,8)]+[pix(D.piece(n))[:32] for n in range(np_)])      # 0-15 one colour, then 32 tiles of every piece
ROMAT=1<<21                                               # source numbers from here on: ROM address / 2
def canon(t):
    m={}; return bytes(m.setdefault(v,len(m)) for v in t)
FL=[lambda t:t,lambda t:t[:,::-1],lambda t:t[::-1],lambda t:t[::-1,::-1]]
u,inv=np.unique(q.reshape(-1,64),axis=0,return_inverse=True); inv=inv.ravel(); print('background tiles',a0,'different quarters',len(u)); want={}
for i,t in enumerate(u): want.setdefault(canon(t.tolist()),[]).append(i)
src=[None]*len(u)
def lut(s,t):
    m={}
    for a,b in zip(s.ravel().tolist(),t.ravel().tolist()):
        if m.setdefault(a,b)!=b: return None
    return tuple(m.get(i,0) for i in range(16))
def seek(tiles,number):
    for i in range(len(tiles)):
        for f in range(4):
            s=FL[f](tiles[i]); c=want.get(canon(s.ravel().tolist()))
            if c:
                for j in c:
                    if src[j] is None: src[j]=(number(i),f,lut(s,u[j]))
seek(pool,lambda i:i)
if None in src: seek(pix(ROM),lambda i: ROMAT+i*16)
if None in src: seek(pix(ROM[0x1641da:0x1641da+72*32]),lambda i: ROMAT+(0x1641da>>1)+i*16)
left=[j for j in range(len(u)) if src[j] is None]; print('quarters with merged colours',len(left))
if left:                                                   # two colours became one: no 1:1 match
    P4=[np.stack([FL[f](t) for t in pool]).reshape(-1,64) for f in range(4)]; R4=[np.stack([FL[f](t) for t in pix(ROM)]).reshape(-1,64) for f in range(4)]
    for j in left:
        t=u[j]; done=False
        for A,num in((P4,lambda i:i),(R4,lambda i:ROMAT+i*16)):
            for f in range(4):
                ok=np.ones(len(A[f]),bool)
                for v in np.unique(t):                     # no colour of the source may be on both sides
                    a=A[f][:,t==v]; b=A[f][:,t!=v]; ins=np.zeros((len(a),16),bool); 
                    for c in range(16): ins[:,c]=(a==c).any(1)&((b==c).any(1) if b.shape[1] else False)
                    ok&=~ins.any(1)
                    if not ok.any(): break
                w=np.nonzero(ok)[0]
                if len(w): src[j]=(num(int(w[0])),f,lut(A[f][w[0]],t)); done=True; break
            if done: break
        assert done,('no source for quarter',j)
def tile(n): return pool[n] if n<ROMAT else pix(ROM[(n-ROMAT)*2:(n-ROMAT)*2+32])[0]
for j,(n,f,m) in enumerate(src): assert (np.array(m,np.uint8)[FL[f](tile(n))]==u[j].reshape(8,8)).all()
L=sorted({s[2] for s in src}); li={m:i for i,m in enumerate(L)}; assert len(L)<65536
b=struct.pack('<4s5I',b'MWGP',1,a0,len(u),len(L),len(lamp))
b+=np.array(L,np.uint8).tobytes()+np.array([s[0]|s[1]<<30 for s in src],'<u4').tobytes()+np.array([li[s[2]] for s in src],'<u2').tobytes()+inv.astype('<u4').tobytes()+np.array(lamp,'<u2').tobytes()
z=zlib.compressobj(9,zlib.DEFLATED,-15); open(OUT+'/gfx-plan.bin','wb').write(struct.pack('<I',len(b))+z.compress(b)+z.flush())
open(OUT+'/m1.bin','wb').write(M)
cuts=json.load(open(W+'/sound/cuts.json')); it=os.path.getsize(W+'/intro/c1.bin'); lo=cuts['logo']; ia=os.path.getsize(W+'/intro/adpcma.bin')
json.dump(dict(release={k:sha(v) for k,v in dict(p=P,s=S,m=M,v=V,c1=C1,c2=C2).items()},pieces=np_,figures=figs,crawl=a0,genie=a1,zoom=a2,lamp=a3,tiles=len(C.t.l),sound=cuts),open(SRC+'/build.json','w'),separators=(',',':'))
print({f:os.path.getsize(OUT+'/'+f) for f in os.listdir(OUT)},'luts',len(L),'lamp',len(lamp),'crawl tiles',a1-a0,'figure pieces',len(figs))
