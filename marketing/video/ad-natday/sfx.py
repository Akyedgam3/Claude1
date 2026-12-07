# مؤثرات خفيفة + ذيل موسيقي لإعلان العيد: python3 sfx.py out.wav
import sys, wave, numpy as np
SR=44100; DUR=61.5; N=int(SR*DUR); rng=np.random.default_rng(3)
F=np.zeros((N,2))
def t_(n): return np.arange(n)/SR
def filt(x,lo=None,hi=None,o=4):
    X=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/SR)
    if hi: X*=1/np.sqrt(1+(f/hi)**o)
    if lo: X*=1/np.sqrt(1+(lo/np.maximum(f,1))**o)
    return np.fft.irfft(X,len(x))
def env(n,a,d):
    e=np.ones(n); na=max(1,min(n,int(a*SR))); nd=max(1,min(n,int(d*SR))); e[:na]=np.linspace(0,1,na); e[-nd:]*=np.linspace(1,0,nd); return e
def add(sig,at,g=1,pan=0):
    i=int(at*SR); sig=sig[:N-i]; l=np.cos((pan+1)*np.pi/4)*1.414; r=np.sin((pan+1)*np.pi/4)*1.414
    F[i:i+len(sig),0]+=sig*g*l; F[i:i+len(sig),1]+=sig*g*r
def note(m): return 440*2**((m-69)/12)
def whoosh(d=0.7):
    n=int(d*SR); t=t_(n); s=filt(rng.standard_normal(n),lo=300,hi=3500)
    return s*np.sin(np.pi*t/d)**2*0.5
def pop(m=84):
    n=int(0.16*SR); t=t_(n); f=note(m)*(1+0.5*np.exp(-t*60))
    return np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*30)
def tick():
    n=int(0.05*SR); t=t_(n); return filt(rng.standard_normal(n),lo=2000)*np.exp(-t*120)*0.6
def chime(ms,g=1):
    n=int(1.6*SR); t=t_(n); s=np.zeros(n)
    for k,m in enumerate(ms):
        f=note(m); o=int(k*0.06*SR); x=(np.sin(2*np.pi*f*t)+0.3*np.sin(2*np.pi*2*f*t)*np.exp(-t*4))*np.exp(-t*2.6)
        s[o:]+=x[:n-o]
    return s*env(n,0.004,0.2)*g
def strike():
    n=int(0.35*SR); t=t_(n); return filt(rng.standard_normal(n),lo=800,hi=6000)*np.exp(-t*9)*0.5
# تحركات الكاميرا
for a in [2.6,5.0,15.9,18.25,23.4,26.75,30.05,32.1,34.15,35.95,38.75,43.85]: add(whoosh(),a-0.05,0.35,0.3)
add(whoosh(0.9),10.2,0.5); add(whoosh(1.0),13.75,0.5); add(whoosh(0.9),49.1,0.5)
add(strike(),3.5,0.5)
for a in [15.18,15.72]: add(tick(),a,0.7)
for a,m in [(17.0,79),(17.74,79)]: add(pop(m),a,0.35)
for a in [18.8,19.05,19.84,27.3,28.62,28.84,29.62,30.75,31.2,32.9,33.84,34.0]: add(pop(86),a,0.22,(rng.random()-.5)*.6)
for a in [18.9,19.15,20.48,22.1,28.94,29.8,31.75,31.95,33.32,33.95,34.1,45.74]+[43.5+i*0.12 for i in range(5)]: add(tick(),a,0.45,(rng.random()-.5)*.8)
add(chime([72,76,79,84],0.35),11.1)        # ظهور اللوغو
add(chime([79,84,88],0.3),22.1)            # واتساب
for k in range(30):                        # عدّاد 30%
    add(tick(),42.0+0.9*(k/30)**0.5,0.18)
add(chime([72,79,84,88],0.45),42.9)
add(chime([72,76,79,84],0.35),49.86)
# ذيل موسيقي هادي تحت لوحة الأرقام
def pad(ms,dur):
    n=int(dur*SR); t=t_(n); s=np.zeros(n)
    for m in ms:
        for d in (-0.08,0,0.08): s+=2*((t*note(m)*2**(d/12)+rng.random())%1)-1
    return filt(s/(len(ms)*3),hi=1200)*env(n,1.2,1.6)
def ep(m,dur,v=1):
    n=int(dur*SR); t=t_(n); f=note(m)
    return (np.sin(2*np.pi*f*t)+0.4*np.sin(2*np.pi*2*f*t)*np.exp(-t*3.5))*np.exp(-t*1.6)*env(n,0.006,0.2)*v
T0=53.8
for i,ch in enumerate([[60,64,67,71],[57,60,64,67],[53,57,60,64],[55,59,62,67]]):
    add(pad(ch,2.3),T0+i*1.9,0.16)
    for j,m in enumerate(ch): add(ep(m+12,1.5,0.5),T0+i*1.9+j*0.2,0.09,(j-1.5)*0.3)
add(pad([60,64,67,72],2.6),T0+7.6-0.2,0.14)
F[int(60.3*SR):]*=np.linspace(1,0,N-int(60.3*SR))[:,None]
F=np.clip(F,-1,1)
with wave.open(sys.argv[1],'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((F*32767).astype('<i2').tobytes())
