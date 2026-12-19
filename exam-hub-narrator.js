(() => {
  'use strict';
  const workerURL=new URL('./exam-hub-narrator-worker.js?v=2',document.currentScript.src);
  const clipURL=new URL('./exam-hub-voice-grade5.mp3',document.currentScript.src);
  let context, active, node, worker, request, seq=0, run=0, rate=.92, lastFocus=null, clip, spoken=false;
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
  function retireWorker() {
    if(worker){worker.terminate();worker=null;}
    if(request){const r=request;request=null;clearTimeout(r.timeout);clearTimeout(r.limit);r.reject(Error('Narration ended'));}
  }
  function stop(message='Reading stopped.') {
    run++;
    if (request) retireWorker();
    if (node) {try{node.stop();}catch{} node=null;}
    if (clip) {clip.pause();clip=null;}
    if (spoken) {spoken=false;window.speechSynthesis?.cancel();}
    if(active){active.halt.disabled=true;active.status.textContent=message;active=null;}
  }
  function render(text,ui) {
    return new Promise((resolve,reject)=>{
      if(!worker) {
        try{worker=new Worker(workerURL,{type:'module'});}catch(error){reject(error);return;}
        worker.onmessage=({data})=>{
          if(!request || request.id!==data?.id)return;
          if(Number.isFinite(data.progress)){
            if(data.progress>(request.progress??-1)){request.progress=data.progress;clearTimeout(request.timeout);request.timeout=setTimeout(retireWorker,30000);}
            request.ui.status.textContent='Downloading the voice: '+data.progress+'%. You can keep studying.';
            return;
          }
          const r=request;request=null;clearTimeout(r.timeout);clearTimeout(r.limit);
          if(data.failed || !data.audio?.length || !data.sampleRate){r.reject(Error('No narration'));return;}
          r.resolve(data);
        };
        worker.onerror=()=>retireWorker();
        worker.onmessageerror=()=>retireWorker();
      }
      const id=++seq;
      const timeout=setTimeout(retireWorker,30000),limit=setTimeout(retireWorker,90000);
      request={id,ui,resolve,reject,timeout,limit};
      try{worker.postMessage({id,text,speed:rate});}catch{retireWorker();}
    });
  }
  function recordedCard(parts) {
    const lines=parts.filter(Boolean);
    return lines.length===5 && lines[0]==='Avery has 8.40 meters of cord and uses 3.75 meters. How much cord remains?' &&
      lines.slice(1).join('|')==='Choice A. 4.75 m|Choice B. 4.65 m|Choice C. 5.35 m|Choice D. 12.15 m';
  }
  async function start(ui,parts) {
    stop();
    ui.fallback.hidden=true;
    const queue=chunks(parts);
    if(!queue.length){ui.status.textContent='There’s no visible text to read here.';return;}
    const token=++run;active=ui;ui.halt.disabled=false;
    try {
      if(recordedCard(parts)){
        const recording=new Audio(clipURL);clip=recording;
        recording.playbackRate=rate/.92;
        recording.onended=()=>{if(run===token)stop('Finished reading.');};
        recording.onerror=()=>{if(run===token)unavailable(ui,parts);};
        await recording.play();
        if(run===token)ui.status.textContent='Reading question and choices.';
        return;
      }
      const AudioContextClass=window.AudioContext||window.webkitAudioContext;
      if(!AudioContextClass) throw Error('Web Audio unavailable');
      if(!context || context.state==='closed') context=new AudioContextClass();
      const unlocked=context.resume();unlocked.catch(()=>{});
      const silent=context.createBufferSource();
      silent.buffer=context.createBuffer(1,1,context.sampleRate);
      silent.connect(context.destination);silent.start();
      ui.status.textContent=worker?'Preparing narration…':'Loading the voice in the background. You can keep studying.';
      for(let i=0;i<queue.length;i++){
        const wav=await render(queue[i],ui);
        if(run!==token)return;
        await Promise.race([unlocked,new Promise((_,reject)=>setTimeout(()=>reject(Error('Audio did not start')),2500))]);
        if(run!==token)return;
        const buffer=context.createBuffer(1,wav.audio.length,wav.sampleRate);
        buffer.getChannelData(0).set(wav.audio);
        ui.status.textContent='Reading '+(i+1)+' of '+queue.length+'.';
        await new Promise(resolve=>{
          const n=context.createBufferSource();node=n;n.buffer=buffer;n.connect(context.destination);
          n.onended=()=>{n.disconnect();if(node===n)node=null;resolve();};n.start();
        });
      }
      if(run===token)stop('Finished reading.');
    } catch(err) {
      if(run===token)unavailable(ui,parts);
    }
  }
  function unavailable(ui,parts){
    stop('The British voice didn’t start. You can retry, or use your device’s voice below.');
    if(window.speechSynthesis && window.SpeechSynthesisUtterance){
      ui.fallback.hidden=false;ui.fallback.onclick=()=>device(ui,parts);
    }else ui.status.textContent='The British voice didn’t start. You can retry or use your device’s screen reader.';
  }
  function device(ui,parts){
    stop();const token=++run;active=ui;ui.halt.disabled=false;spoken=true;
    const queue=chunks(parts);let n=0;
    function next(){
      if(token!==run)return;
      if(n>=queue.length){spoken=false;stop('Finished reading with device voice.');return;}
      const u=new SpeechSynthesisUtterance(queue[n++]);u.lang='en-GB';u.rate=rate;
      u.onend=next;u.onerror=()=>{if(token===run)stop('Device voice unavailable. Try your screen reader.');};
      window.speechSynthesis.speak(u);
    }
    ui.status.textContent='Reading with device voice.';next();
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
    const fallback=element('button','Use device voice instead');fallback.type='button';fallback.hidden=true;
    const ui={halt,status,fallback};
    play.onclick=()=>start(ui,typeof parts==='function'?parts():parts);
    halt.onclick=()=>stop();
    speed.onchange=()=>{rate=Number(speed.value);document.querySelectorAll('.fal-narration select').forEach(s=>s.value=speed.value);if(active)stop();};
    wrap.append(play,halt,speedLabel);
    if(full){
      const focused=element('button','Read last focused item');focused.type='button';
      focused.onclick=()=>start(ui,lastFocus?.isConnected?visibleParts(lastFocus):[]);
      wrap.append(focused);
    }
    wrap.append(status,fallback);holder.append(wrap);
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
