(() => {
  'use strict';
  const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
  const VOICE = 'bm_george';
  let model, context, active, node, run = 0, rate = .92, pending = Promise.resolve(), lastFocus = null;
  const element = (tag, text) => {
    const e = document.createElement(tag);
    if (text) e.textContent = text;
    return e;
  };
  function words(s) {
    return String(s ?? '').replace(/[\u00ad\u200b]/g,'').replace(/\s+/g,' ').trim()
      .replace(/([0-9])\.(\d+)(?!\d)/g,(_,whole,digits)=>whole+' point '+[...digits].join(' '))
      .replace(/\b(\d+)\s*%/g,'$1 percent')
      .replace(/≤/g,' is less than or equal to ').replace(/≥/g,' is greater than or equal to ')
      .replace(/≠/g,' is not equal to ').replace(/×/g,' times ').replace(/÷/g,' divided by ')
      .replace(/−/g,' minus ').replace(/√/g,' square root of ')
      .replace(/(?<=\d)\s*m\b/g,' meters');
  }
  function chunks(parts) {
    return parts.map(words).filter(Boolean).flatMap(text => {
      const out=[];
      while (text.length > 220) {
        const edge = text.slice(0,221);
        let stop = Math.max(edge.lastIndexOf('. '),edge.lastIndexOf('; '),edge.lastIndexOf('? '));
        if (stop>75) stop++;
        else stop=edge.lastIndexOf(' ');
        if(stop<15) stop=220;
        out.push(text.slice(0,stop).trim());text=text.slice(stop).trim();
      }
      if(text) out.push(text);
      return out;
    });
  }
  function stop(message='Reading stopped.') {
    run++;
    if (node) { try {node.stop();} catch {} node=null; }
    if(active){active.halt.disabled=true;active.status.textContent=message;active=null;}
  }
  function loadModel(token, ui) {
    if(!model) {
      model = import('./kokoro-1.2.1.web.js').then(({KokoroTTS}) =>
        KokoroTTS.from_pretrained(MODEL,{dtype:'q8',device:'wasm',progress_callback:item=>{
          if(run===token && Number.isFinite(item.progress) && item.file?.endsWith('.onnx'))
            ui.status.textContent='Downloading the narrator: '+Math.floor(item.progress)+'%.';
        }})
      ).catch(err=>{model=null;throw err;});
    }
    return model;
  }
  async function start(ui, parts) {
    const queue=chunks(parts);
    stop();
    if(!queue.length){ui.status.textContent='There’s no visible text to read here.';return;}
    const token=++run;
    active=ui;ui.halt.disabled=false;
    const AudioContextClass=window.AudioContext||window.webkitAudioContext;
    try {
      if(!AudioContextClass) throw Error('Web Audio unavailable');
      if(!context || context.state==='closed') context=new AudioContextClass();
      // Start the audio session inside the click handler, before the first download.
      const unlocked=context.resume();
      unlocked.catch(()=>{});
      const silent=context.createBufferSource();
      silent.buffer=context.createBuffer(1,1,context.sampleRate);
      silent.connect(context.destination);silent.start();
      ui.status.textContent=model?'Preparing narration…':'Loading the narrator. The first download can take a while.';
      const voice=await loadModel(token,ui);
      await unlocked;
      if(run!==token) return;
      for(let i=0;i<queue.length;i++){
        const text=queue[i];
        const job = pending.catch(()=>{}).then(()=>run===token?voice.generate(text,{voice:VOICE,speed:rate}):null);
        pending=job;
        const wav=await job;
        if(run!==token) return;
        if(!wav?.audio?.length || !wav.sampling_rate) throw Error('No audio samples');
        const buffer=context.createBuffer(1,wav.audio.length,wav.sampling_rate);
        buffer.getChannelData(0).set(wav.audio);
        ui.status.textContent='Reading '+(i+1)+' of '+queue.length+'.';
        await new Promise(resolve=>{
          const n=context.createBufferSource();node=n;n.buffer=buffer;n.connect(context.destination);
          n.onended=()=>{n.disconnect();if(node===n) node=null;resolve();};n.start();
        });
      }
      if(run===token){active=null;ui.halt.disabled=true;ui.status.textContent='Finished reading.';}
    } catch(err) {
      if(run!==token)return;
      stop('The narrator couldn’t start. Check your connection and tap Read Aloud to retry. Your device’s screen reader is still available.');
      console.warn('Flip & Learn narrator could not start',err?.message);
    }
  }
  const excluded='script, style, template, noscript, audio, video, [hidden], [aria-hidden="true"], .fal-narration, [data-fal-tools], .skip';
  const atomic='button,a,select,input,textarea,summary,h1,h2,h3,h4,h5,h6,p,dt,dd,th,td,[role="timer"]';
  function readable(e){
    if(e.matches(excluded)) return false;
    const s=getComputedStyle(e);return s.display!=='none'&&s.visibility!=='hidden'&&s.visibility!=='collapse';
  }
  function label(e){
    const explicit=e.getAttribute('aria-label');
    if(explicit) return explicit;
    return [...(e.labels||[])].map(x=>[...x.childNodes].filter(y=>y.nodeType===3).map(y=>y.textContent).join(' ').trim()).filter(Boolean).join(' ');
  }
  function visibleParts(root){
    if(!root || root.closest('[hidden], [aria-hidden="true"]')) return [];
    const result=[];
    const push = t=>{if(String(t||'').trim()) result.push(String(t).trim());};
    function visit(n){
      if(n.nodeType===3){push(n.textContent);return;}
      if(n.nodeType!==1 || !readable(n))return;
      const tag=n.tagName;
      if(tag==='DETAILS' && !n.open){const sum=n.querySelector(':scope > summary');if(sum)visit(sum);return;}
      if(tag==='SELECT'){push([label(n),n.selectedOptions[0]?.textContent].filter(Boolean).join('. '));return;}
      if(tag==='INPUT'||tag==='TEXTAREA'){push(label(n)||n.getAttribute('placeholder')); return;}
      if(n.getAttribute('role')==='timer'){const name=label(n)||'Time remaining'; const raw=(n.innerText||n.textContent||'').trim();const vals=raw.split(':').map(Number); const units=vals.length===3?['hours','minutes','seconds']:['minutes','seconds'];push(name+'. '+(vals.length>=2&&vals.length<=3&&vals.every(Number.isFinite)?vals.map((x,i)=>x+' '+(x===1?units[i].slice(0,-1):units[i])).join(', '):raw));return;}
      if(tag==='IMG'){push(n.alt);return;}
      if(tag==='SVG'){push(n.getAttribute('aria-label')||n.querySelector('title')?.textContent);return;}
      if(n.matches(atomic) && !n.querySelector('button,a,select,input,textarea,details,[hidden],[aria-hidden="true"],svg,img')){
        const t=label(n)||n.innerText||n.textContent;
        push(t);return;
      }
      // Keep consecutive inline text together without reading non-rendered descendants.
      const inline=[];const flush=()=>{push(inline.join(' '));inline.length=0;};
      for(const child of n.childNodes){
        if(child.nodeType===3){inline.push(child.textContent);continue;}
        if(child.nodeType===1&&readable(child)&&child.matches('span,strong,em,b,i,small,code')&&!child.hasAttribute('role')&&!child.querySelector('button,a,select,input,textarea,[hidden],[aria-hidden="true"],details,svg,img')){inline.push(child.innerText||child.textContent);continue;}
        flush();visit(child);
      }
      flush();
    }
    visit(root);return result;
  }
  function add(holder,title,parts,full=false){
    const wrap=element('div');wrap.className='fal-narration';
    wrap.setAttribute('role','group');wrap.setAttribute('aria-label',title);wrap.dataset.falTools='';
    const play=element('button',title),halt=element('button','Stop reading'),status=element('p'),speed=element('select'),speedLabel=element('label','Reading speed');
    play.type=halt.type='button';halt.disabled=true;
    status.className='fal-voice-status';status.setAttribute('role','status');
    for(const [name,value] of [['Slower',.8],['Steady',.92],['Faster',1.04]])speed.append(new Option(name,value));
    speed.value=String(rate);speedLabel.append(speed);
    const ui={halt,status};
    play.onclick=()=>start(ui,typeof parts==='function'?parts():parts);
    halt.onclick=()=>stop();
    speed.onchange=()=>{rate=Number(speed.value);document.querySelectorAll('.fal-narration select').forEach(s=>s.value=speed.value);if(active)stop();};
    wrap.append(play,halt,speedLabel);
    if(full){
      const focused=element('button','Read last focused item');focused.type='button';
      focused.onclick=()=>start(ui,lastFocus?.isConnected?visibleParts(lastFocus):[]);
      wrap.append(focused);
    }
    wrap.append(status);holder.append(wrap);
    return ui;
  }
  document.addEventListener('focusin',e=>{if(e.target.nodeType===1&&!e.target.closest('[data-fal-tools]'))lastFocus=e.target;});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&active)stop();});
  window.addEventListener('pagehide',()=>stop());
  window.FLNarration={
    add, options:choices=>Array.isArray(choices)?choices.map((v,i)=>'Choice '+String.fromCharCode(65+i)+'. '+v):[],
    reset(){if(active)stop();},
    enableScreen(){
      const root=element('section');root.dataset.falTools='';
      root.setAttribute('aria-label','Read Aloud accessibility tools');
      const target=document.querySelector('main')||document.body;
      target.before(root);
      add(root,'Read this screen',()=>{
        const openDialog=document.querySelector('dialog[open]');
        return openDialog?visibleParts(openDialog):visibleParts(document.body);
      },true);
      for(const dialog of document.querySelectorAll('dialog')){
        const tools=element('div');tools.dataset.falTools='';dialog.prepend(tools);
        add(tools,'Read this dialog',()=>visibleParts(dialog));
        dialog.addEventListener('close',()=>{if(active&&tools.contains(active.halt))stop();});
      }
    }
  };
})();
