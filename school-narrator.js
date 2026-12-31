(() => {
  'use strict';
  const here=new URL('.',document.currentScript.src);
  const index=window.FLRecordedIndex||{}, schoolIndex=window.SchoolAudioIndex||{}; const packCache=new Map();
  const cache=new Map();
  let active, generation=0, rate=1, lastFocus=null;
  const player=new Audio();
  const element=(tag,label)=>{const e=document.createElement(tag);if(label)e.textContent=label;return e;};
  function normalize(text){return String(text??'').replace(/[\u00ad\u200b]/g,'').replace(/\s+/g,' ').trim();}
  function split(s){
    const out=[];s=normalize(s);
    while(s.length>200){
      let edge=s.slice(0,201);
      let n=Math.max(edge.lastIndexOf('. '),edge.lastIndexOf('? '),edge.lastIndexOf('; '));
      n=n>70?n+1:edge.lastIndexOf(' ');if(n<15)n=200;
      out.push(s.slice(0,n).trim());s=s.slice(n).trim();
    }
    if(s)out.push(s);
    return out;
  }
  // Decompose only structurally known app counters, never freeform question text.
  function units(t){
    let m;
    const signs={'+':'plus sign','-':'minus sign','−':'minus sign','=':'equals sign','×':'multiplication sign','÷':'division sign','≤':'less than or equal to','≥':'greater than or equal to','%':'percent sign','?':'question mark','√':'square root sign'};
    if(Object.hasOwn(signs,t))return [signs[t]];
    if(t==='Time remaining. Time is up. You can review your draft when ready.')return ['Time remaining','Time is up. You can review your draft when ready.'];
    if((m=t.match(/^(Choice [A-H]\.)\s+(.+)$/)))return [m[1],m[2]];
    if((m=t.match(/^(Correct|Review)\s+·\s+(.+)$/)))return [m[1],m[2]];
    if((m=t.match(/^(\d+)\s*\/\s*(\d+) (scored correct|correct) · (\d+)(?: of (\d+))? answered(\. .+)?$/)))
      return [m[1],'out of',m[2],m[3],m[4],...(m[5]?['of',m[5]]:[]),'answered',...(m[6]?[m[6].slice(2)]:[])];
    if((m=t.match(/^Latest mini-mock: (\d+)\/(\d+) correct · (Review first: |No missed domains\.)(.*)$/))) {
      const domains=[...m[4].matchAll(/(?:^|,\s*)(.+?)\s*\((\d+)\/(\d+)\)/g)];
      if(domains.map(d=>d[0]).join('')!==m[4])return [t];
      return ['Latest mini-mock',m[1],'out of',m[2],'correct',m[3].trim(),...domains.flatMap(d=>[d[1],d[2],'out of',d[3]])];
    }
    if((m=t.match(/^(\d+) questions · (\d+) minutes\. (Answers stay hidden until you finish\..+)$/)))
      return [m[1],'questions',m[2],'minutes',m[3]];
    if((m=t.match(/^((?:All reserved|Quick|Focused)) · (\d+) questions$/)))
      return [m[1],m[2],'questions'];
    if((m=t.match(/^Submit (\d+) answers now\? (You cannot change them after scoring\.)$/)))
      return ['Submit',m[1],'answers now?',m[2]];
    if((m=t.match(/^(Time remaining|Time left)\.\s*((?:\d+\s+(?:hours?|minutes?|seconds?)(?:,\s*|$)){1,3})$/i)))
      return [m[1],...m[2].split(/,\s*/).flatMap(s=>s.split(/\s+/))];
    if((m=t.match(/^(\d{1,3})\.\s+(Correct|Review)\s+·\s+(.+)$/)))
      return ['Question',m[1],m[2],m[3]];
    if((m=t.match(/^(Correct answer:|Your answer:|Not quite\. Correct answer:)\s+(.+)$/i)))
      return [m[1],m[2]];
    if((m=t.match(/^Card (\d+) of (\d+) · (.+)$/)))return ['Card',m[1],'of',m[2],m[3]];
    if((m=t.match(/^(.+?) · Question (\d+) (?:of|\/) (\d+)(?: · (Time left))?$/)))
      return [m[1],'Question',m[2],'of',m[3],...(m[4]?[m[4]]:[])];
    if((m=t.match(/^((?:Novice|Foundational|Advanced|Professional) · .+) · (\d+) \/ (\d+)$/)))
      return [...m[1].split(' · '),m[2],'of',m[3]];
    if((m=t.match(/^(Question) (\d+)( \(.+\))?$/)))return [m[1],m[2],...(m[3]?[m[3].trim().slice(1,-1)]:[])];
    if((m=t.match(/^(\d+) practiced · (\d+) to revisit · (.+)$/)))return [m[1],'practiced',m[2],'to revisit',m[3]];
    if((m=t.match(/^(\d+) answered · (\d+) flagged$/)))return [m[1],'answered',m[2],'flagged'];
    if((m=t.match(/^(\d+) (cards?) in (.+)\.$/)))return [m[1],m[2],'in',m[3]];
    if((m=t.match(/^([^:]+):\s*(\d+)\s*\/\s*(\d+)$/)))return [m[1],m[2],'out of',m[3]];
    return [t];
  }
  function audioParts(parts, preserveExact=false) {
    return parts.flatMap(t=>{const n=normalize(t);return preserveExact&&(Object.hasOwn(index,n)||Object.hasOwn(schoolIndex,n))?[n]:units(n).flatMap(u=>u===n?[u]:units(u));}).flatMap(split).filter(t=>/[\p{L}\p{N}]/u.test(t));
  }
  function resolve(parts) {
    const urls=[],missing=[];
    const okay=t=>Object.prototype.hasOwnProperty.call(index,t)||Object.prototype.hasOwnProperty.call(schoolIndex,t);
    function lookup(t) {
      if(okay(t))return [t];
      // Only known app readouts are decomposed. Never guess a phrase or omit its text.
      let m=t.match(/^([A-Za-z][^:]{0,80}):\s*(\d{1,3})\s*\/\s*(\d{1,3})$/);
      if(m) return [m[1],m[2],'out of',m[3]];
      m=t.match(/^(?:Card\s+)?(\d{1,3})\s+(?:\/|of)\s+(\d{1,3})\s+answered\.?$/i);
      if(m) return [m[1],'out of',m[2],'answered'];
      m=t.match(/^(Time remaining|Time left)\.\s*((?:\d+\s+(?:hours?|minutes?|seconds?)(?:,\s*|$)){1,3})$/i);
      if(m) return [m[1],...m[2].split(/,\s*/).flatMap(s=>s.split(/\s+/))];
      m=t.match(/^(Correct answer:|Your answer:|Not quite\. Correct answer:)\s+(.+)$/i);
      if(m) return [m[1],m[2]];
      m=t.match(/^(\d{1,3})\.\s+(Correct|Review)\s+·\s+(.+)$/);
      if(m)return ['Question',m[1],m[2],m[3]];
      m=t.match(/^(Correct|Review)\s+·\s+(.+)$/);
      if(m)return [m[1],m[2]];
      return null;
    }
    function add(t) {
      const pieces=lookup(t);
      if(!pieces||!pieces.every(okay)){missing.push(t);return;}
      for(const text of pieces){const pack=schoolIndex[text];if(Array.isArray(pack)){if(Array.isArray(pack[0]))urls.push(...pack);else urls.push(pack);}else{const id=index[text];urls.push(new URL('clips/'+id.slice(0,2)+'/'+id+'.mp3',here).href);}}
    }
    for(const t of audioParts(parts,true))add(t);
    return {urls,missing};
  }
  let mediaBlob=null;
  function release(entry) {
    entry.controller.abort();
    if(entry.blobURL&&entry.blobURL!==mediaBlob)URL.revokeObjectURL(entry.blobURL);
  }
  function releasePrevious() {
    if(mediaBlob&&![...cache.values()].some(e=>e.blobURL===mediaBlob))URL.revokeObjectURL(mediaBlob);
    mediaBlob=null;
  }
  function warm(url) {
    if(!url||typeof url!=='string'||cache.has(url))return;
    if(cache.size>=8) {
      const [key]=cache.keys();const old=cache.get(key);cache.delete(key);release(old);
    }
    const entry={controller:new AbortController(),blobURL:null};cache.set(url,entry);
    fetch(url,{signal:entry.controller.signal})
      .then(r=>r.ok?r.blob():Promise.reject(new Error('Unavailable recording')))
      .then(blob=>{if(cache.get(url)===entry)entry.blobURL=URL.createObjectURL(blob);})
      .catch(()=>{if(cache.get(url)===entry)cache.delete(url);});
  }
  function stop(message='Reading stopped.') {
    generation++;player.pause();player.onended=null;player.onerror=null;if(window.speechSynthesis)window.speechSynthesis.cancel();
    releasePrevious();
    if(active){active.halt.disabled=true;active.status.textContent=message;active=null;}
  }
  function startDevice(ui,parts){
    stop();
    const texts=audioParts(parts,true);
    if(!texts.length){ui.status.textContent='There is no visible text to read.';return}
    if(!window.speechSynthesis||typeof window.SpeechSynthesisUtterance!=='function'){ui.status.textContent='Device narration is unavailable on this browser; prerecorded audio is not installed for this selection.';return}
    const token=++generation;let at=0;active=ui;ui.halt.disabled=false;
    const lang=document.getElementById('school-voice')?.value||'en-GB';
    function next(){
      if(token!==generation)return;
      if(at>=texts.length){stop('Finished device reading.');return}
      const utter=new SpeechSynthesisUtterance(texts[at++]);utter.lang=lang;utter.rate=rate*.92;
      const voices=window.speechSynthesis.getVoices();const voice=voices.find(v=>v.lang.toLowerCase()===lang.toLowerCase()&&/daniel|george|british/i.test(v.name))||voices.find(v=>v.lang.toLowerCase()===lang.toLowerCase())||voices.find(v=>v.lang.toLowerCase().startsWith(lang.slice(0,2).toLowerCase()));
      if(voice)utter.voice=voice;
      ui.status.textContent='Device voice (fallback), reading '+at+' of '+texts.length+'.';
      utter.onend=next;utter.onerror=()=>{if(token===generation)stop('Device reading could not play. Tap Read Aloud to retry.')};
      try{window.speechSynthesis.speak(utter)}catch(e){if(token===generation)stop('Device reading could not play.')}
    }
    next();
  }
  function fetchPack(name){
    if(!packCache.has(name)){if(packCache.size>=4)packCache.delete(packCache.keys().next().value);
      const promise=fetch(new URL(name,here)).then(r=>{if(!r.ok)throw Error('Recording pack unavailable');return r.arrayBuffer()});
      packCache.set(name,promise);promise.catch(()=>packCache.delete(name));
    }return packCache.get(name);
  }
  function start(ui,parts) {
    stop();const plan=resolve(parts);
    if(plan.missing.length){startDevice(ui,parts);return}
    if(!plan.urls.length){ui.status.textContent='There is no visible text to read.';return;}
    const token=++generation;let at=0;active=ui;ui.halt.disabled=false;
    function fail(){if(token===generation)startDevice(ui,parts);}
    async function next(){
      if(token!==generation)return;
      if(at>=plan.urls.length){stop('Finished reading.');return;}
      const item=plan.urls[at++];releasePrevious();
      try{
        if(Array.isArray(item)){
          const [name,offset,length]=item,buffer=await fetchPack(name);
          if(token!==generation)return;
          mediaBlob=URL.createObjectURL(new Blob([buffer.slice(offset,offset+length)],{type:'audio/mpeg'}));
          player.src=mediaBlob;
        }else{mediaBlob=cache.get(item)?.blobURL??null;player.src=mediaBlob??item;}
        player.playbackRate=rate;ui.status.textContent='Reading prerecorded audio '+at+' of '+plan.urls.length+'.';
        player.onended=next;player.onerror=fail;
        const played=player.play();if(played?.catch)played.catch(fail);
        warm(plan.urls[at]);warm(plan.urls[at+1]);
      }catch(e){fail()}
    }
    next();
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
      if(tag==='SELECT'){push(label(n));push(n.selectedOptions[0]?.textContent);return;}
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
  function focusedParts(root) {
    if(root.tagName!=='SELECT')return visibleParts(root);
    if(!readable(root)||root.closest('[hidden], [aria-hidden="true"]'))return [];
    const options=[...root.options].filter(o=>!o.hidden&&!o.closest('[hidden], [aria-hidden="true"]'));
    const choice=root.selectedOptions[0];
    return [label(root),...(choice?['Selected option',choice.textContent]:[]),
      ...(options.length?['Available options',...options.map(o=>o.textContent)]:[])];
  }
  function add(holder,title,parts,full=false){
    const wrap=element('div');wrap.className='fal-narration';
    wrap.setAttribute('role','group');wrap.setAttribute('aria-label',title);wrap.dataset.falTools='';
    const play=element('button',title),halt=element('button','Stop reading'),status=element('p'),speed=element('select'),speedLabel=element('label','Reading speed');
    play.type=halt.type='button';halt.disabled=true;play.className='fal-primary';
    status.className='fal-voice-status';status.setAttribute('role','status');
    for(const [name,value] of [['Slower',.87],['Steady',1],['Faster',1.13]])speed.append(new Option(name,value));
    speed.value=String(rate);speedLabel.append(speed);
    
    const ui={halt,status};
    play.onclick=()=>start(ui,typeof parts==='function'?parts():parts);
    halt.onclick=()=>stop();
    speed.onchange=()=>{rate=Number(speed.value);document.querySelectorAll('.fal-narration select').forEach(s=>s.value=speed.value);if(active)player.playbackRate=rate;};
    wrap.append(play,halt,speedLabel);
    if(full){
      const focused=element('button','Read last focused item');focused.type='button';
      focused.onclick=()=>start(ui,lastFocus?.isConnected?focusedParts(lastFocus):[]);
      wrap.append(focused);
    }
    wrap.append(status);holder.append(wrap);
    if (!full && typeof parts!=='function') {const plan=resolve(parts);warm(plan.urls[0]);warm(plan.urls[1]);}
    return ui;
  }
  document.addEventListener('focusin',e=>{if(e.target.nodeType===1&&!e.target.closest('[data-fal-tools]'))lastFocus=e.target;});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&active)stop();});
  window.addEventListener('pagehide',()=>stop());
  window.FLNarration={
    add, options:choices=>Array.isArray(choices)?choices.map((v,i)=>'Choice '+String.fromCharCode(65+i)+'. '+v):[],
    reset(){if(active)stop();},
    enableScreen(){
      const root=element('section');root.dataset.falTools='';root.className='fal-top';
      root.append(element('h2','Read Aloud'));
      root.setAttribute('aria-label','Read Aloud accessibility tools');
      const target=document.querySelector('main')||document.body;
      target.before(root);
      add(root,'Read Aloud: This screen',()=>{
        const openDialog=document.querySelector('dialog[open]');
        return openDialog?visibleParts(openDialog):visibleParts(document.body);
      },true);
      requestAnimationFrame(()=>{
        const early=[document.querySelector('h1')?.innerText,document.querySelector('main p')?.innerText];
        for(const url of resolve(early).urls.slice(0,2))warm(url);
      });
      for(const dialog of document.querySelectorAll('dialog')){
        const tools=element('div');tools.dataset.falTools='';dialog.prepend(tools);
        add(tools,'Read this dialog',()=>visibleParts(dialog));
        dialog.addEventListener('close',()=>{if(active&&tools.contains(active.halt))stop();});
      }
    }
  };
})();
