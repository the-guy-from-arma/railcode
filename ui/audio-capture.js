class ThunderCapture extends AudioWorkletProcessor {
 constructor(){super();this.samples=[];this.position=0;this.buffer=[];}
 process(inputs){
  const input=inputs[0]?.[0];if(!input)return true;
  // Resample from the actual browser hardware rate to 16 kHz mono.
  this.buffer.push(...input);const step=sampleRate/16000;
  while(this.position+1<this.buffer.length){const i=Math.floor(this.position),f=this.position-i;this.samples.push(this.buffer[i]*(1-f)+this.buffer[i+1]*f);this.position+=step;}
  const used=Math.min(this.buffer.length,Math.floor(this.position));this.buffer.splice(0,used);this.position-=used;
  if(this.samples.length>=1600){const chunk=new Float32Array(this.samples.splice(0,1600));this.port.postMessage(chunk,[chunk.buffer]);}
  return true;
 }
}
registerProcessor('thunder-capture',ThunderCapture);
