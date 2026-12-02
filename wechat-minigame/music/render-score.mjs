// Render the original eight-bar puzzle loop. Only battle.mp3 ships in the player.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const rate=32000, beat=60/100, length=32*beat;
const mix=new Float32Array(Math.round(rate*length));
const chords=[[50,57,62,66],[47,54,59,62],[43,55,59,62],[45,52,57,61],
              [50,54,57,62],[43,50,55,59],[45,52,57,62],[45,52,57,61]];
const melody=[
  [0,69,.9],[1.5,66,.45],[2,64,.8],[3,62,.6],
  [4.5,66,.7],[5.5,69,.45],[6,71,1.1],
  [8,67,1.2],[9.5,66,.5],[10,62,1.4],
  [12.5,64,.6],[13.5,61,.6],[15,64,.7],
  [16,69,1],[17.5,74,.8],[19,71,.7],
  [20.5,67,.7],[21.5,66,.45],[22,62,1.15],
  [24,64,1],[25.5,69,.45],[26,67,.9],
  [28,66,1],[29.5,64,.6],[30.5,61,.8]
];
function pluck(time,midi,beats,gain,bright=0.18){
  const offset=Math.round(time*beat*rate), duration=beats*beat+.18, frequency=440*2**((midi-69)/12);
  for(let i=0;i<duration*rate;i++){
    const t=i/rate,phase=2*Math.PI*frequency*t;
    const envelope=Math.min(1,t/.012)*Math.exp(-t/(beats*beat*.43+.04))*Math.min(1,(duration-t)/.10);
    const sample=gain*envelope*(Math.sin(phase)+bright*Math.sin(2*phase)*Math.exp(-t/.16));
    mix[(offset+i)%mix.length]+=sample;
  }
}
for(let n=0;n<chords.length;n++){
  const [bass,...upper]=chords[n];
  pluck(n*4,bass-12,1.5,.17,.12);pluck(n*4+2.5,bass-5,.8,.11,.1);
  [0,1,2,1].forEach((voice,i)=>pluck(n*4+.5+i,upper[voice],.65,.095,.32));
}
for(const [time,note,beats] of melody){pluck(time,note,beats,.21,.36);pluck(time+.31,note,beats*.75,.04,.20);}
const samples=Buffer.alloc(mix.length*2);
mix.forEach((value,i)=>samples.writeInt16LE(Math.round(30000*Math.tanh(value)),i*2));
const path=fileURLToPath(new URL('./battle.mp3',import.meta.url));
const run=spawnSync('ffmpeg',['-v','error','-y','-f','s16le','-ar',String(rate),'-ac','1','-i','pipe:0','-map_metadata','-1','-codec:a','libmp3lame','-b:a','64k',path],{input:samples});
if(run.error||run.status!==0)throw run.error??Error(String(run.stderr));
console.log('已生成 '+length.toFixed(1)+' 秒原创战斗循环');
