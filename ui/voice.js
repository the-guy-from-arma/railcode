(()=>{
 const $=id=>document.getElementById(id),dialog=$('voice-dialog');
 let stream,context,capture,source,silent,session=0,mode=null,muted=false,processing=false,frames=[],pre=[],speaking=false,quiet=0,elapsed=0,controller,audio,objectURL,ownsChat=false,speechQueue=[],speechBuffer='',pumping=false,chatDone=false,draft='';
 const state=(text,kind='listening')=>{$('voice-state').textContent=text;$('voice-orb').dataset.state=kind;$('voice-interrupt').disabled=!ownsChat;$('voice-send').disabled=processing;$('voice-mute').disabled=!stream;};
 const wav=chunks=>{const length=chunks.reduce((n,c)=>n+c.length,0),buf=new ArrayBuffer(44+length*2),v=new DataView(buf);const str=(p,s)=>[...s].forEach((c,i)=>v.setUint8(p+i,c.charCodeAt(0)));str(0,'RIFF');v.setUint32(4,36+length*2,true);str(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,length*2,true);let p=44;for(const c of chunks)for(const x of c){v.setInt16(p,Math.max(-32768,Math.min(32767,x*32767)),true);p+=2;}return buf;};
 async function request(role,body,signal){const r=await fetch('/api/voice/'+role,{method:'POST',headers:{'Content-Type':body instanceof ArrayBuffer?'audio/wav':'application/json'},body:body instanceof ArrayBuffer?body:JSON.stringify(body),signal});if(!r.ok){const v=await r.json().catch(()=>({}));throw Error(v.error||'Voice is unavailable. Please try again.');}return r;}
 function resetSpeech(){speechQueue=[];speechBuffer='';pumping=false;chatDone=false;}
 function clearRecording(){frames=[];pre=[];speaking=false;quiet=0;elapsed=0;}
 function stopPlayback(){if(audio){audio.pause();audio.src='';audio=null;}if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null;}}
 function cleanup(){if(mode==='conversation'){$('prompt').value=draft;window.resizeComposer?.();}session++;resetSpeech();mode=null;controller?.abort();if(ownsChat)$('stop').click();ownsChat=false;stopPlayback();capture?.disconnect();source?.disconnect();silent?.disconnect();stream?.getTracks().forEach(t=>t.stop());context?.close().catch(()=>{});stream=context=capture=source=silent=null;clearRecording();processing=false;$('dictate').classList.remove('recording');$('dictate').setAttribute('aria-label','Dictate a message');}
 function end(){cleanup();if(dialog.open)dialog.close();}
 async function begin(nextMode){if(mode){end();return;}if(!user){$('account').click();return;}if(busy){status('Wait for the current answer before starting voice.');return;}if(!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode){status('Voice needs a supported browser with microphone access.');return;}
  mode=nextMode;draft=$('prompt').value;$('voice-interrupt').hidden=nextMode==='dictate';const id=++session;muted=false;processing=true;controller=new AbortController();$('voice-transcript').textContent='';$('voice-mute').textContent='Mute';$('voice-mute').setAttribute('aria-pressed','false');state('Connecting…','thinking');dialog.showModal();$('voice-heading-label').textContent=nextMode==='dictate'?'Dictate a message':'Voice conversation';$('voice-choice').hidden=nextMode==='dictate';$('voice-hint').textContent='Allow microphone access to begin.';
  try{
   // Create/resume in the user gesture so iOS can play returned speech.
   context=new AudioContext();await context.resume();
   const r=await fetch('/api/voice/status',{signal:controller.signal});if(!r.ok)throw Error('Please sign in to use voice.');const available=(await r.json()).services||{}; $('voice-experimental').disabled=!available.vibevoice;
   if(!available.vad||!available.stt||(nextMode==='conversation'&&!available.kokoro))throw Error('Voice is warming up. Please try again shortly.');
   const mic=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});if(id!==session){mic.getTracks().forEach(t=>t.stop());return;}stream=mic;
   await context.audioWorklet.addModule('/audio-capture.js');if(id!==session)return;
   source=context.createMediaStreamSource(stream);capture=new AudioWorkletNode(context,'thunder-capture');silent=context.createGain();silent.gain.value=0;source.connect(capture);capture.connect(silent);silent.connect(context.destination);capture.port.onmessage=e=>onAudio(e.data);processing=false;state('Listening');$('voice-hint').textContent='Speak naturally. Pause to send, or tap Send.';
  }catch(e){if(id!==session)return;cleanup();state(e.name==='NotAllowedError'?'Microphone access was declined.':e.message,'error');$('voice-hint').textContent='Close this window and try again when you’re ready.';}
 }
 function onAudio(chunk){if(!mode||muted||processing)return;const rms=Math.sqrt(chunk.reduce((n,x)=>n+x*x,0)/chunk.length);pre.push(chunk);if(pre.length>3)pre.shift();if(rms>.012){if(!speaking){speaking=true;frames=pre.slice(0,-1);}quiet=0;}else quiet+=.1;
  if(speaking){frames.push(chunk);elapsed+=.1;if(quiet>=1.1||elapsed>=40)finishUtterance();}
 }
 async function finishUtterance(){if(!mode||processing||!frames.length)return;const id=session,data=wav(frames);clearRecording();processing=true;state('Understanding…','thinking');
  try{const detection=await(await request('vad',data,controller.signal)).json();if(id!==session)return;if(!detection.speech){processing=false;state('Listening');return;}const result=await(await request('stt',data,controller.signal)).json();if(id!==session)return;const text=result.text?.trim();if(!text){processing=false;state('Listening');return;}$('voice-transcript').textContent=text;
   if(mode==='dictate'){$('prompt').value=[$('prompt').value,text].filter(Boolean).join(' ');window.resizeComposer?.();end();$('prompt').focus();return;}
   if(busy)throw Error('Another reply is running. Please try again.');$('prompt').value=text;window.resizeComposer?.();resetSpeech();ownsChat=true;$('voice-transcript').textContent+='\n\n';state('Thinking…','thinking');window.thunderVoiceSubmitting=true;try{$('composer').requestSubmit();}finally{window.thunderVoiceSubmitting=false;}if(!busy){ownsChat=false;throw Error('Choose an available model before starting voice.');}
  }catch(e){if(id!==session)return;processing=false;state(e.message,'error');}
 }
 function queueSpeech(text,flush=false){
  speechBuffer+=text;
  while(speechBuffer.length){let cut=-1;const match=speechBuffer.match(/[.!?](?:\s|$)|\n/);if(match)cut=match.index+match[0].length;if(cut<0&&speechBuffer.length>450){cut=speechBuffer.lastIndexOf(' ',450);if(cut<1)cut=450;}if(cut<0&&flush)cut=speechBuffer.length;if(cut<0)break;const part=speechBuffer.slice(0,cut).replace(/[*#`]/g,'').trim();speechBuffer=speechBuffer.slice(cut);if(part)speechQueue.push(part.slice(0,600));}
  pumpSpeech();
 }
 async function pumpSpeech(){if(pumping||!mode||!ownsChat)return;const id=session;pumping=true;
  try{while(speechQueue.length&&id===session){const text=speechQueue.shift();state('Preparing voice…','thinking');const r=await request($('voice-choice').value==='vibevoice'?'vibevoice':'kokoro',{text,voice:$('voice-choice').value},controller.signal);const bytes=await r.arrayBuffer();if(id!==session)return;const decoded=await context.decodeAudioData(bytes);if(id!==session)return;state('Speaking','speaking');await new Promise(resolve=>{const node=context.createBufferSource();node.buffer=decoded;node.connect(context.destination);const signal=controller.signal;const stop=()=>{try{node.stop();}catch{}resolve();};signal.addEventListener('abort',stop,{once:true});node.onended=()=>{signal.removeEventListener('abort',stop);resolve();};node.start();});}
   if(id===session){pumping=false;if(chatDone){ownsChat=false;processing=false;clearRecording();state(muted?'Microphone muted':'Listening');}else state('Thinking…','thinking');}
  }catch(e){if(id===session){pumping=false;ownsChat=false;processing=false;speechQueue=[];state(e.message,'error');}}
 }
 window.addEventListener('thunder-chat-delta',e=>{if(mode&&ownsChat){$('voice-transcript').textContent+=e.detail;queueSpeech(e.detail);}});
 window.addEventListener('thunder-chat-finished',e=>{if(!mode||!ownsChat)return;if(e.detail.error){session++;resetSpeech();ownsChat=false;controller.abort();controller=new AbortController();speechQueue=[];processing=false;state('The response stopped. You can try again.','error');}else{chatDone=true;queueSpeech('',true);}});
 $('voice-interrupt').onclick=()=>{if(!mode)return;session++;controller.abort();controller=new AbortController();if(ownsChat)$('stop').click();ownsChat=false;resetSpeech();processing=false;clearRecording();state(muted?'Microphone muted':'Listening');};
 $('voice-open').onclick=()=>begin('conversation');$('dictate').onclick=()=>begin('dictate');$('voice-end').onclick=end;$('voice-close').onclick=end;dialog.addEventListener('cancel',()=>cleanup());dialog.addEventListener('close',()=>{if(mode)cleanup();});$('voice-send').onclick=finishUtterance;
 $('voice-mute').onclick=()=>{muted=!muted;stream?.getAudioTracks().forEach(t=>t.enabled=!muted);clearRecording();$('voice-mute').textContent=muted?'Unmute':'Mute';$('voice-mute').setAttribute('aria-pressed',String(muted));if(!processing)state(muted?'Microphone muted':'Listening');};
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode)end();});window.addEventListener('pagehide',cleanup);
})();
