// Synchronous SHA-256 for the one pinned level in a resumed WeChat save.
// No dependency on crypto.subtle, TextEncoder or Node in the player bundle.
const constants = [
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
];
const rotr=(x:number,n:number)=>(x>>>n)|(x<<(32-n));
export function saveDigest(text:string):string {
  const state=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const block=new Uint8Array(64),view=new DataView(block.buffer),w=new Uint32Array(64);
  function compress(){
    for(let i=0;i<16;i++)w[i]=view.getUint32(i*4);
    for(let i=16;i<64;i++){
      const x=w[i-15],y=w[i-2];
      w[i]=(rotr(x,7)^rotr(x,18)^(x>>>3))+w[i-16]+(rotr(y,17)^rotr(y,19)^(y>>>10))+w[i-7];
    }
    let [a,b,c,d,e,f,g,h]=state;
    for(let i=0;i<64;i++){
      const x=h+(rotr(e,6)^rotr(e,11)^rotr(e,25))+((e&f)^(~e&g))+constants[i]+w[i];
      const y=(rotr(a,2)^rotr(a,13)^rotr(a,22))+((a&b)^(a&c)^(b&c));
      h=g;g=f;f=e;e=(d+x)|0;d=c;c=b;b=a;a=(x+y)|0;
    }
    state[0]+=a;state[1]+=b;state[2]+=c;state[3]+=d;state[4]+=e;state[5]+=f;state[6]+=g;state[7]+=h;
  }
  let size=0;
  function add(x:number){block[size++%64]=x;if(size%64===0)compress();}
  for(const ch of text){
    let n=ch.codePointAt(0)!;
    if(n>=0xd800&&n<=0xdfff)n=0xfffd;
    if(n<128)add(n);
    else{
      if(n<0x800)add(192|(n>>6));
      else{
        if(n<0x10000)add(224|(n>>12));
        else{add(240|(n>>18));add(128|((n>>12)&63));}
        add(128|((n>>6)&63));
      }
      add(128|(n&63));
    }
  }
  const bits=size*8;
  add(128);
  while(size%64!==56)add(0);
  view.setUint32(56,Math.floor(bits/4294967296));view.setUint32(60,bits);compress();
  return Array.from(state,n=>n.toString(16).padStart(8,'0')).join('');
}
