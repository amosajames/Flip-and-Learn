'use strict';
// Runs in a separate browser thread so model initialization cannot block the quiz.
let narrator;
self.onmessage = async ({data}) => {
  const {id,text,speed} = data || {};
  if(!Number.isInteger(id) || typeof text!=='string' || text.length>240 ||
     ![.8,.92,1.04].includes(speed)) return;
  const watchdog = (event) => {
    if (event.file?.endsWith('.onnx') && Number.isFinite(event.progress)) {
      self.postMessage({id,progress:Math.max(0,Math.min(100,Math.floor(event.progress)))});
    }
  };
  try {
    if (!narrator) {
      narrator=import('./kokoro-1.2.1.web.js').then(({KokoroTTS})=>
        KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',
          {dtype:'q8',device:'wasm',progress_callback:watchdog}));
    }
    const voice=await narrator;
    const pcm=await voice.generate(text,{voice:'bm_george',speed});
    if (!pcm.audio?.length || !pcm.sampling_rate) throw Error('No audio samples');
    const audio=new Float32Array(pcm.audio);
    self.postMessage({id,audio,sampleRate:pcm.sampling_rate},[audio.buffer]);
  } catch(error) {
    narrator=null;
    self.postMessage({id,failed:true});
  }
};
