"""Pixel Magic B. Original procedural score. No samples, third-party music or live Web Audio.
Rebuild the distributable PCM and MP3 with Python 3 and an ffmpeg build with libmp3lame.
"""
from pathlib import Path
import array, hashlib, json, math, subprocess, sys, wave
out=Path(__file__).resolve().parent
rate=44100; duration=1.36; data=[0.0]*round(rate*duration)
def voice(t0,midi,length,kind,volume):
    hz=440*2**((midi-69)/12)
    for i in range(round(length*rate)):
        t=i/rate;p=2*math.pi*hz*t;end=min(1,(length-t)/.032)
        attack=min(1,t/(.018 if kind=='chord' else .006))
        if kind=='pixel':s=sum(math.sin(k*p)/k for k in (1,3,5) if k*hz<7500);decay=math.exp(-t/.083)
        elif kind=='bell':s=math.sin(p)+.28*math.sin(2*p)+.13*math.sin(3*p);decay=math.exp(-t/.091)
        elif kind=='chord':s=math.sin(p)+.08*math.sin(3*p);decay=math.exp(-t/.25)
        else:s=math.sin(p)+.05*math.sin(2*p);decay=math.exp(-t/.112)
        data[round(t0*rate)+i]+=volume*s*attack*decay*end
melody=[72,79,76,84,88]
for i,k in enumerate(melody):voice(i*.085,k,.115,'pixel',.32);voice(i*.085,k,.38,'bell',.21)
for k in [72,76,79]:voice(.48,k,.70,'chord',.11)
for t,k in zip([.55,.66,.77],[91,88,96]):voice(t,k,.48,'spark',.11)
scale=10**(-4/20)/max(map(abs,data));pcm=array.array('h',(round(x*32767*scale) for x in data))
if sys.byteorder!='little':pcm.byteswap()
wav=out/'victory_pixel_magic_master.wav';mp3=out/'victory_pixel_magic_runtime.mp3'
with wave.open(str(wav),'wb') as w:w.setparams((1,2,rate,0,'NONE','not compressed'));w.writeframes(pcm.tobytes())
subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),'-map_metadata','-1','-ac','1','-c:a','libmp3lame','-b:a','160k','-write_xing','1',str(mp3)],check=True)
decoded=array.array('h');decoded.frombytes(subprocess.check_output(['ffmpeg','-v','error','-i',str(mp3),'-f','s16le','-ac','1','-ar',str(rate),'-']))
def quality(a):return {'seconds':len(a)/rate,'peakDbFS':round(20*math.log10(max(map(abs,a))/32768),3),'clippedSamples':sum(abs(v)>=32767 for v in a),'tail50msMax':max(map(abs,a[-2205:]))}
def onset(a):return next(i for i,n in enumerate(a) if abs(n)>80)
q={'title':'Pixel Magic / 像素魔法','source':'Original math synthesis only. No external samples.','sampleRate':rate,'channels':1,'pcmBits':16,'melodyMidi':melody,'chordMidi':[72,76,79],'sparkMidi':[91,88,96],'master':quality(pcm),'decodedMP3':quality(decoded),'decodedOnsetDifferenceMs':round((onset(decoded)-onset(pcm))*1000/rate,3),'runtimeBytes':mp3.stat().st_size,'sha256':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (wav,mp3)}}
assert all(v['peakDbFS']<=-3 and v['clippedSamples']==v['tail50msMax']==0 and 1.25<=v['seconds']<=1.45 for v in (q['master'],q['decodedMP3']))
assert q['runtimeBytes']<50000 and abs(q['decodedOnsetDifferenceMs'])<5
(out/'quality.json').write_text(json.dumps(q,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(json.dumps(q,ensure_ascii=True))
