
'use strict';
const $ = id => document.getElementById(id);
let saved = {messages:[], notes:[], tasks:[]};
let busy = false;
const error = msg => $('error').textContent = msg || '';
const STORE='mitra-v2';
let visitor=localStorage.getItem('mitra-visitor');
if(!/^[a-f0-9]{64}$/.test(visitor||'')){visitor=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');localStorage.setItem('mitra-visitor',visitor);}
function readLocal(){try{return Object.assign({messages:[],notes:[],tasks:[],projects:[],corrections:[],focus:false,profile:{name:''}},JSON.parse(localStorage.getItem(STORE))||{});}catch{return {messages:[],notes:[],tasks:[],projects:[],corrections:[],focus:false,profile:{name:''}};}}
function writeLocal(state){state.messages=state.messages.slice(-100);localStorage.setItem(STORE,JSON.stringify(state));}
function recall(s,q){const tokens=new Set(q.toLowerCase().match(/\p{L}{3,}/gu)||[]);const score=t=>(String(t).toLowerCase().match(/\p{L}{3,}/gu)||[]).filter(x=>tokens.has(x)).length;const older=s.messages.slice(0,-8).map(m=>m.role+': '+m.content.slice(0,1000));const fixes=(s.corrections||[]).map(c=>'Personal correction for '+c.question+': '+c.correction);const matches=older.filter(t=>score(t)>0).sort((a,b)=>score(b)-score(a)).slice(0,3);return [...fixes.sort((a,b)=>score(b)-score(a)).slice(0,3),...matches].join('\n').slice(0,6000);}
async function remote(path,data){const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Mitra-Visitor':visitor},body:JSON.stringify(data)});const x=await r.json();if(!r.ok)throw Error(x.error||'Request failed');return x;}
async function api(path,data){
 if(path==='state')return readLocal();if(path==='status'){const r=await fetch('/api/status');return r.json();}const state=readLocal();
 if(path==='chat'){const preferred=(state.profile&&state.profile.name?state.profile.name.trim():'');const outbound=preferred?`Preferred user name: ${preferred}. Please address the user naturally by this name when helpful.\n\n${data.message}`:data.message;const x=await remote('chat',{message:outbound,history:state.messages.slice(-8).map(m=>({role:m.role,content:m.content.slice(0,3000)})),notes:state.notes.slice(-6).map(n=>n.content),memory:recall(state,data.message),mode:$('mode').value,share:$('share').checked});const created=new Date().toISOString();state.messages.push({role:'user',content:data.message,created},{role:'assistant',content:x.answer,created});writeLocal(state);return x;}
 if(path==='clear')state.messages=[];
 else if(path==='note'||path==='task'){const c=data.content.trim();if(!c||c.length>1000)throw Error('Enter 1–1000 characters.');state[path==='note'?'notes':'tasks'].push({id:Date.now()+Math.random(),content:c,done:0});}
 else if(path==='note/delete')state.notes=state.notes.filter(n=>n.id!==data.id);
 else if(path==='task/delete')state.tasks=state.tasks.filter(t=>t.id!==data.id);
 else if(path==='task/toggle'){const t=state.tasks.find(t=>t.id===data.id);if(t)t.done=1-t.done;}
 else throw Error('Unknown operation');writeLocal(state);return {ok:true};
}
function propose(p){const panel=$('proposal');panel.replaceChildren();if(!p)return;panel.append(element('strong','Permission requested: '+p.kind+' — '+p.value));panel.append(action('Approve',()=>{const s=readLocal();if(p.kind==='task')s.tasks.push({id:Date.now(),content:p.value,done:0});else if(p.kind==='project')s.projects.push(p.value);else if(p.kind==='focus')s.focus=true;writeLocal(s);panel.replaceChildren(element('p','Approved. Action completed.'));refresh().catch(e=>error(e.message));}),action('Decline',()=>panel.replaceChildren(element('p','Declined. Nothing changed.'))));}
async function docs(){const r=await remote('docs',{});$('docs').replaceChildren();for(const d of r.docs){const row=element('div',undefined,'item');row.append(element('span',d.name),action('×',async()=>{try{await remote('pdf/delete',{id:d.id});await docs();}catch(e){error(e.message);}}));$('docs').append(row);}}
async function correction(question){if(busy)return error('Finish the current reply first.');const c=prompt('Enter the correct answer. It will be remembered in this browser.');if(!c||!c.trim())return;const s=readLocal();s.corrections.push({question:question.slice(0,4000),correction:c.trim().slice(0,4000)});s.corrections=s.corrections.slice(-50);writeLocal(s);error('Correction saved in your private workspace.');if(!confirm('Optionally share this question and correction with the owner for review and possible reuse by others? Do not share sensitive details.'))return;try{await remote('feedback',{question:question.slice(0,4000),correction:c.slice(0,4000),consent:true});error('Correction saved and submitted for owner review.');}catch(e){error('Private correction saved; owner submission failed: '+e.message);}}

function element(tag, text, cls) {const el=document.createElement(tag); if(text!==undefined)el.textContent=text; if(cls)el.className=cls; return el;}
function action(text, fn) { const b=element('button',text); b.type='button'; b.onclick=fn; return b; }
const SIGNATURE = '';
function extractName(text){const m=String(text||'').match(/(?:^|\b)(?:my name is|i am|i'm|this is)\s+([A-Za-z][A-Za-z .'-]{0,40})/i);return m?m[1].trim().replace(/\s+/g,' '):'';}
let recognition = null, speechToken = 0, speaking = false, micConsent = false;
function activity(){const mode=recognition?'listening':busy?'thinking':speaking?'speaking':'idle';document.body.dataset.mode=mode; $('activity').textContent=({idle:'STANDBY',thinking:'PROCESSING',speaking:'SPEAKING',listening:'LISTENING'})[mode];}
// The browser does not expose gender metadata. Prefer known female voice names,
// particularly local English voices, and allow an explicit manual selection.
const femaleNames = /female|zira|hazel|susan|heera|aria|jenny|samantha|siri.*female|sonia|libby|natasha|michelle|emma|jane|ana|neerja|swara|prabhat.*female|karen|tessa|moira|fiona|veena|sangeeta|aditi|raveena|kavya|google us english|google uk english female/i;
// Device-local preferences: a fixed voice stays selected across replies and reloads.
const VOICE_STORE='mitra-voice-v1';
function readVoicePrefs(){try{return JSON.parse(localStorage.getItem(VOICE_STORE))||{};}catch{return {};}}
let voicePrefs=Object.assign({uri:'',online:false,autoSpeak:true,showText:true,autoSend:true,language:'en-IN',rate:'0.95',pitch:'1.05'},readVoicePrefs());
function saveVoicePrefs(){try{localStorage.setItem(VOICE_STORE,JSON.stringify(voicePrefs));}catch{}}
function voiceStatus(msg){$('voiceStatus').textContent=msg;}
function resolveVoice(voices){
  if(voicePrefs.uri)return voices.find(v=>v.voiceURI===voicePrefs.uri)||null;
  const lang=$('language').value.split('-')[0];
  const allowed=voices.filter(v=>v.localService===true||voicePrefs.online===true);
  const score=v=>(femaleNames.test(v.name)?100:0)+(v.lang.startsWith(lang)?30:0)+(v.localService?10:0)+(v.default?2:0);
  return allowed.slice().sort((a,b)=>score(b)-score(a))[0]||null;
}
function loadVoices(){
  if(!('speechSynthesis' in window)){voiceStatus('Speech is not supported in this browser.');return;}
  const sel=$('voiceSelect'),voices=speechSynthesis.getVoices();
  sel.replaceChildren(new Option('Automatic — female preferred',''));
  voices.forEach(v=>sel.add(new Option(v.name+' · '+v.lang+(v.localService?' · local':' · online'),v.voiceURI)));
  if(voicePrefs.uri&&!voices.some(v=>v.voiceURI===voicePrefs.uri))sel.add(new Option('Saved voice — currently unavailable',voicePrefs.uri));
  sel.value=voicePrefs.uri;
  const v=resolveVoice(voices);
  voiceStatus(!v?(voicePrefs.uri?'Saved voice unavailable. Select another voice or use Automatic.':'No permitted voice available. Enable online voices or install a local voice.'):(!v.localService&&!voicePrefs.online?'Online voice selected. Enable online voices once to use it.':(voicePrefs.uri?'Saved voice: ':'Automatic voice: ')+v.name));
}
$('voiceSelect').onchange=()=>{stopSpeaking();voicePrefs.uri=$('voiceSelect').value;saveVoicePrefs();loadVoices();};
$('allowOnlineVoice').checked=voicePrefs.online===true;
$('allowOnlineVoice').onchange=()=>{stopSpeaking();voicePrefs.online=$('allowOnlineVoice').checked;saveVoicePrefs();loadVoices();};
$('language').value=voicePrefs.language;
if(!$('language').value)$('language').value='en-IN';
$('language').onchange=()=>{voicePrefs.language=$('language').value;saveVoicePrefs();loadVoices();};
$('autoSpeak').checked=voicePrefs.autoSpeak!==false;
$('showText').checked=voicePrefs.showText!==false;
$('autoSend').checked=voicePrefs.autoSend!==false;
$('voiceRate').value=voicePrefs.rate;
$('voicePitch').value=voicePrefs.pitch;
$('rateLabel').value=$('voiceRate').value;
$('pitchLabel').value=$('voicePitch').value;
$('autoSend').onchange=()=>{voicePrefs.autoSend=$('autoSend').checked;saveVoicePrefs();};
// Retry enumeration after initial page load; some browsers populate voices asynchronously.
// Approximate lip sync: use speech boundary events when available, and a timed
// character-based fallback. Browser speech synthesis does not expose phonemes.
let lipTimer = null;
let voiceWatchdog = null;
let coreEnergy=0;
function setMouth(amount){coreEnergy = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : Math.max(0,Math.min(1,amount/10));}
function stopLips(){clearInterval(lipTimer);lipTimer=null;clearInterval(voiceWatchdog);voiceWatchdog=null;setMouth(0);}
function lipSync(u, text, token){
  let anchor = performance.now(), offset = 0;
  const rate = u.rate || 1;
  u.onboundary = e => {if(token!==speechToken || !speaking)return; if(Number.isFinite(e.charIndex)){offset=e.charIndex;anchor=performance.now();}};
  u.onstart = () => {
    if(token!==speechToken)return;
    clearInterval(lipTimer);speaking=true;activity();anchor=performance.now();offset=0;
    lipTimer=setInterval(()=>{
      if(token!==speechToken || !speaking || speechSynthesis.paused || !speechSynthesis.speaking){setMouth(0);return;}
      const elapsed=(performance.now()-anchor)/1000;
      const index=Math.min(text.length-1,offset+Math.floor(elapsed*13*rate));
      const c=(text[index]||'').toLowerCase();
      const next=(text[index+1]||'').toLowerCase();
      const beat=0.65+0.35*Math.sin(performance.now()/52);
      let open=/[\s.,!?;:]/.test(c)?0:/[bmp]/.test(c)?0.5:/[aeiou]/.test(c)?9:/[fv]/.test(c)?2:5;
      if(/[aeiou]/.test(next)&&open===5)open=6;
      setMouth(open*beat);
    },65);
  };
}
function stopSpeaking(){speechToken++;speaking=false;stopLips();if('speechSynthesis' in window)speechSynthesis.cancel();activity();}
function speak(text){
  if(!('speechSynthesis' in window))return error('Speech output is unavailable.');
  if(recognition)return error('Stop the microphone before speaking.');
  const v=resolveVoice(speechSynthesis.getVoices());
  if(!v||(!v.localService&&!voicePrefs.online)){
    $('showText').checked=true;if(!busy)render();loadVoices();return;
  }
  stopSpeaking();const token=speechToken;
  const clean=text.replace(/```[\s\S]*?```/g,' Code block omitted from speech. ').replace(/[*#`]/g,'');
  const pieces=(clean.match(/[^.!?\n]+[.!?]?|[.!?]/g)||[clean]).flatMap(x=>x.match(/.{1,180}(?:\s|$)|.{1,180}/gu)||[]).map(x=>x.trim()).filter(Boolean);
  let i=0;
  function next(){
    if(token!==speechToken)return;
    stopLips();speaking=false;activity();
    if(i>=pieces.length)return;
    const part=pieces[i++],u=new SpeechSynthesisUtterance(part);
    if(v)u.voice=v;u.lang=v?v.lang:$('language').value;u.rate=Number($('voiceRate').value);u.pitch=Number($('voicePitch').value);
    lipSync(u,part,token);
    u.onend=next;
    u.onerror=e=>{if(token!==speechToken)return;stopSpeaking();$('showText').checked=true;render();error('Voice: '+e.error+'. Written answers are now visible.');};
    // Some browsers fail to emit an end event. Release the jaw after a generous timeout.
    speechSynthesis.speak(u);
    const deadline=performance.now()+Math.max(30000,part.length*450/u.rate);
    voiceWatchdog=setInterval(()=>{if(token===speechToken&&performance.now()>deadline){stopSpeaking();error('Voice playback timed out. Use Speak to retry.');}},1000);
  }
  next();
}
function message(role,text,thinking=false){const wrap=element('article',undefined,'message '+role), bubble=element('div',undefined,'bubble');if(role==='assistant')wrap.append(element('div','M','avatar'));bubble.append(element('div',role==='user'?'YOU':'MITRA','who'));if(thinking){const dots=element('div',undefined,'dots');dots.setAttribute('aria-label','Thinking');for(let i=0;i<3;i++)dots.append(element('i'));bubble.append(dots);}else{const signed=role==='assistant'&&text.endsWith('\n\n'+SIGNATURE);const hidden=role==='assistant'&&!$('showText').checked; if(hidden)bubble.append(element('div','Voice response · replay anytime','voice-receipt')); bubble.append(element('div',signed?text.slice(0,-SIGNATURE.length-2):text,'body'+(hidden?' voice-hidden':'')));if(signed)bubble.append(element('div',SIGNATURE,'signature'+(hidden?' voice-hidden':'')));if(role==='assistant'){const tools=element('div',undefined,'bubble-tools');tools.append(action('Correct answer',()=>{const idx=saved.messages.findIndex(m=>m.role==='assistant'&&m.content===text);const q=saved.messages[idx-1];if(q&&q.role==='user')correction(q.content);}),action('▷ Replay voice',()=>speak(text)),action('Copy',async()=>{try{await navigator.clipboard.writeText(text);}catch(e){error('Copy is unavailable in this browser.');}}));bubble.append(tools);}}wrap.append(bubble);if(role==='user')wrap.append(element('div','P','avatar'));$('chat').append(wrap);$('chat').scrollTop=$('chat').scrollHeight;return wrap;}
function render() {
  $('chat').replaceChildren();
  if (!saved.messages.length) {
    const box=element('div',undefined,'welcome'); box.append(element('h3','Awaiting your directive.'),element('p','Neural interface initialized. Activate the microphone or transmit a command.')); $('chat').append(box);
  } else saved.messages.forEach(m=>message(m.role,m.content));
  $('notes').replaceChildren();
  saved.notes.forEach(n=>{const row=element('div',undefined,'item'); row.append(element('span',n.content),action('×',()=>mutate('note/delete',{id:n.id}))); $('notes').append(row);});
  $('projects').replaceChildren();saved.projects.forEach((p,i)=>{const row=element('div',undefined,'item');row.append(element('span','Project: '+p),action('×',()=>{const s=readLocal();s.projects.splice(i,1);writeLocal(s);refresh();}));$('projects').append(row);});document.body.classList.toggle('focus-mode',saved.focus);$('tasks').replaceChildren();
  saved.tasks.forEach(t=>{const row=element('div',undefined,'item'); const check=element('input');check.type='checkbox';check.checked=!!t.done;check.setAttribute('aria-label','Complete '+t.content);check.onchange=()=>mutate('task/toggle',{id:t.id});row.append(check,element('span',t.content,t.done?'done':''),action('×',()=>mutate('task/delete',{id:t.id})));$('tasks').append(row);});
}
async function refresh(){saved=await api('state');render();}
async function status(){try{const s=await api('status');$('status').textContent=s.message+' · '+s.model;$('status').classList.toggle('ready',s.ready);$('imageGen').disabled=!s.image;$('videoGen').disabled=!s.video;$('imageGen').title=s.image?'Generate image':'Owner has not enabled image API';$('videoGen').title=s.video?'Generate video':'Owner has not enabled video API';}catch(e){$('status').textContent=e.message;}}
async function mutate(path,data){if(busy){error('Finish the current response first.');return false;}try{error('');await api(path,data);await refresh();return true;}catch(e){error(e.message);return false;}}
async function send(){const q=$('prompt').value.trim();if(!q||busy)return;if(recognition){error('Stop voice input before sending.');return;}const detected=extractName(q);if(detected){const s=readLocal();s.profile=s.profile||{};s.profile.name=detected;writeLocal(s);}stopSpeaking();busy=true;activity();error('');$('send').disabled=true;$('clear').disabled=true;$('prompt').value='';if(!saved.messages.length)$('chat').replaceChildren();message('user',q);message('assistant','',true);let answer=null;try{const r=await api('chat',{message:q});answer=r.answer;await refresh();propose(r.proposal);}catch(e){error(e.message);render();$('prompt').value=q;}finally{busy=false;$('send').disabled=false;$('clear').disabled=false;activity();}if(answer&&$('autoSpeak').checked)speak(answer);}
$('chatForm').onsubmit=e=>{e.preventDefault();send();};
$('prompt').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();send();}};
$('clear').onclick=()=>{if(confirm('Delete all saved chat messages? Notes and tasks will stay.'))mutate('clear',{});};
$('noteForm').onsubmit=async e=>{e.preventDefault();if(await mutate('note',{content:$('note').value}))$('note').value='';};
$('taskForm').onsubmit=async e=>{e.preventDefault();if(await mutate('task',{content:$('task').value}))$('task').value='';};
$('export').onclick=()=>{const blob=new Blob([JSON.stringify(readLocal(),null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=element('a');a.href=url;a.download='mitra-workspace.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
function normalizeImport(raw){const d=Array.isArray(raw)?{messages:raw}:raw;if(!d||typeof d!=='object'||!Array.isArray(d.messages))throw Error('Choose a valid NEXA or MITRA JSON export.');const rows=(arr)=>Array.isArray(arr)?arr:[];return {messages:rows(d.messages).filter(m=>m&&['user','assistant'].includes(m.role)&&typeof m.content==='string').slice(-100).map(m=>({role:m.role,content:m.content.slice(0,16000),created:String(m.created||'')})),notes:rows(d.notes).filter(n=>n&&typeof n.content==='string').slice(-100).map((n,i)=>({id:Date.now()+i,content:n.content.slice(0,1000)})),tasks:rows(d.tasks).filter(n=>n&&typeof n.content==='string').slice(-100).map((n,i)=>({id:Date.now()+i,content:n.content.slice(0,1000),done:n.done?1:0})),projects:rows(d.projects).filter(p=>typeof p==='string').slice(-50).map(p=>p.slice(0,300)),corrections:rows(d.corrections).filter(c=>c&&typeof c.question==='string'&&typeof c.correction==='string').slice(-50).map(c=>({question:c.question.slice(0,4000),correction:c.correction.slice(0,4000)})),focus:false};}
async function importWorkspace(raw){const x=normalizeImport(raw);if(!confirm('Replace this browser’s MITRA workspace with '+x.messages.length+' imported messages and any included notes/tasks? Export current workspace first if needed. Nothing is sent to the owner.'))return;writeLocal(x);await refresh();error('Workspace imported. Older conversations can now be recalled.');}
$('import').onclick=async()=>{if(busy)return error('Finish the current reply first.');try{const old=localStorage.getItem('nexa-web-v1');if(old&&confirm('Import your older NEXA data from this browser and website address?')){await importWorkspace(JSON.parse(old));return;}$('importFile').click();}catch(e){error(e.message);}};
$('importFile').onchange=async()=>{const f=$('importFile').files[0];if(!f)return;try{if(busy)throw Error('Finish the current reply first.');if(f.size>4*1024*1024)throw Error('Workspace file exceeds 4 MB.');await importWorkspace(JSON.parse(await f.text()));}catch(e){error(e.message);}finally{$('importFile').value='';}};
document.querySelectorAll('[data-prompt]').forEach(b=>b.onclick=()=>{$('prompt').value=b.dataset.prompt;$('prompt').focus();});
$('attach').onclick=()=>$('file').click();
$('file').onchange=async()=>{const f=$('file').files[0];if(!f)return;try{if(f.size>100000)throw new Error('Choose a text file under 100 KB.');const txt=await f.text();const addition='\n\nFile: '+f.name+'\n---\n'+txt+'\n---';if($('prompt').value.length+addition.length>16000)throw new Error('Text is too long. Use a smaller excerpt (16,000 character limit).');$('prompt').value+=addition;error('');}catch(e){error(e.message);}finally{$('file').value='';}};
$('mic').onclick=()=>{if(recognition){recognition.stop();return;}if(busy)return error('Finish the current response first.');const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R)return error('Voice recognition unavailable. Try Chrome or Edge.');if(!micConsent){if(!confirm('Voice recognition may send audio to your browser provider and require internet. Continue?'))return;micConsent=true;}stopSpeaking();const r=new R();recognition=r;r.lang=$('language').value;r.interimResults=true;r.continuous=false;const base=$('prompt').value.trim();let final='',failed=false;r.onstart=()=>{error('');$('mic').textContent='■ Stop listening';$('mic').classList.add('active');activity();};r.onresult=e=>{let interim='';for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0].transcript;if(e.results[i].isFinal)final+=t+' ';else interim+=t;} $('prompt').value=[base,(final+interim).trim()].filter(Boolean).join(' ').slice(0,16000);};r.onerror=e=>{failed=true;error('Microphone: '+e.error);};r.onend=()=>{recognition=null;$('mic').textContent='◉ Speak to MITRA';$('mic').classList.remove('active');activity();$('prompt').value=[base,final.trim()].filter(Boolean).join(' ').slice(0,16000);if(!failed&&final.trim()&&$('autoSend').checked)send();};try{r.start();activity();}catch(e){recognition=null;activity();error(e.message);}};
$('stopSpeak').onclick=stopSpeaking;$('testVoice').onclick=()=>speak('Hello. I am MITRA. My adaptive face interface is online, and my voice system is ready to assist you.');$('voiceRate').oninput=()=>{voicePrefs.rate=$('rateLabel').value=$('voiceRate').value;saveVoicePrefs();};$('voicePitch').oninput=()=>{voicePrefs.pitch=$('pitchLabel').value=$('voicePitch').value;saveVoicePrefs();};if('speechSynthesis' in window){loadVoices();speechSynthesis.addEventListener('voiceschanged',loadVoices);}$('showText').onchange=()=>{voicePrefs.showText=$('showText').checked;saveVoicePrefs();if(!busy)render();};$('replay').onclick=()=>{const m=[...saved.messages].reverse().find(m=>m.role==='assistant');if(m)speak(m.content);else error('No previous response to replay yet.');};$('autoSpeak').onchange=()=>{voicePrefs.autoSpeak=$('autoSpeak').checked;saveVoicePrefs();if(!$('autoSpeak').checked){stopSpeaking();$('showText').checked=true;if(!busy)render();}};$('pdfUpload').onclick=()=>$('pdfFile').click();$('pdfFile').onchange=async()=>{const f=$('pdfFile').files[0];if(!f)return;try{if(f.size>5*1024*1024)throw Error('PDF must be under 5 MB.');if(!confirm('Extract PDF text on the server? Relevant extracts may be sent to the AI provider.'))return;const b64=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(f);});await remote('pdf',{name:f.name,pdf:b64});await docs();error('PDF indexed. Ask MITRA about it.');}catch(e){error(e.message);}finally{$('pdfFile').value='';}};
$('forget').onclick=async()=>{if(busy||!confirm('Delete your server records, uploaded PDF extracts, and this browser’s chat, notes, tasks and projects?'))return;try{await remote('forget',{});localStorage.removeItem(STORE);localStorage.removeItem(VOICE_STORE);location.reload();}catch(e){error(e.message);}};
async function media(kind){const promptText=prompt('Describe the '+kind+' you want to create:');if(!promptText)return;if(!confirm('Send this prompt to an external media provider? Generation may incur charges for the site owner.'))return;const b=$ (kind+'Gen');b.disabled=true;const out=$('mediaResult');out.textContent='Generating '+kind+'…';try{const r=await remote(kind,{prompt:promptText,consent:true});if(kind==='image'){const img=element('img');img.alt='Generated image';img.src='data:image/png;base64,'+r.image;out.replaceChildren(img);}else{out.replaceChildren(element('p','Video queued. Check when ready.'),action('Check video',async()=>{try{const s=await remote('video/status',{job:r.job});if(s.video){const v=element('video');v.src=s.video;v.controls=true;out.replaceChildren(v);}else error('Video status: '+s.status);}catch(e){error(e.message);}}));}}catch(e){out.textContent=e.message;}finally{b.disabled=false;}};
$('imageGen').onclick=()=>media('image');$('videoGen').onclick=()=>media('video');
refresh().catch(e=>error(e.message));docs().catch(e=>error(e.message));status();setInterval(status,15000);activity();


// Animated robot face: idle, listening, thinking, speaking.
(function robotFace(){
 const canvas=$('neuralCore'),ctx=canvas.getContext('2d'); if(!ctx) return;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let size=0, phase=0, mouth=0, blink=0, last=0;
 function resize(){const dpr=Math.min(devicePixelRatio||1,2), w=Math.max(1,Math.round(canvas.getBoundingClientRect().width*dpr)); if(w!==size){size=w; canvas.width=w; canvas.height=w;}}
 function lerp(a,b,t){return a+(b-a)*t;}
 function draw(now){requestAnimationFrame(draw); if(now-last<33)return; last=now; resize(); if(!size)return; const mode=document.body.dataset.mode||'idle'; if(!reduced.matches) phase += mode==='thinking'?0.055:0.03; const t=phase; const c=size/2; const W=size*0.64, H=size*0.74; const x=c-W/2, y=c-H/2; const eyeGlow=mode==='thinking'?'#ff8f5c':mode==='listening'?'#8ff7ce':'#9bdcff'; const mouthGlow=mode==='thinking'?'#ff9e6d':'#8fd6ff'; const target=mode==='speaking'?(0.02+0.20*coreEnergy):mode==='listening'?(0.08+0.08*Math.abs(Math.sin(t*3.2))):mode==='thinking'?0.04:0.02; mouth=lerp(mouth,target,0.28); if(blink<=0 && Math.random()<0.02) blink=1; blink=Math.max(0, blink-0.16);
 ctx.clearRect(0,0,size,size);
 const bg=ctx.createRadialGradient(c,c,size*0.08,c,c,size*0.58); bg.addColorStop(0, mode==='thinking'?'rgba(255,134,84,.18)':'rgba(112,190,255,.18)'); bg.addColorStop(0.55,'rgba(22,40,62,.12)'); bg.addColorStop(1,'rgba(0,0,0,0)'); ctx.fillStyle=bg; ctx.fillRect(0,0,size,size);
 ctx.save();
 ctx.translate(0, Math.sin(t*0.9)*size*0.005);
 // head shell
 const shell=ctx.createLinearGradient(x,y,x+W,y+H); shell.addColorStop(0,'#dbe8f6'); shell.addColorStop(0.14,'#788494'); shell.addColorStop(0.52,'#1e2530'); shell.addColorStop(0.84,'#687686'); shell.addColorStop(1,'#d4dfeb');
 ctx.shadowColor='rgba(111,194,255,.18)'; ctx.shadowBlur=size*0.03;
 ctx.beginPath();
 ctx.moveTo(c, y+size*0.015); ctx.lineTo(x+W*0.86, y+H*0.09); ctx.quadraticCurveTo(x+W*0.98,y+H*0.18,x+W*0.94,y+H*0.38); ctx.lineTo(x+W*0.87,y+H*0.82); ctx.quadraticCurveTo(c,y+H*1.03,x+W*0.13,y+H*0.82); ctx.lineTo(x+W*0.06,y+H*0.38); ctx.quadraticCurveTo(x+W*0.02,y+H*0.18,x+W*0.14,y+H*0.09); ctx.closePath();
 ctx.fillStyle=shell; ctx.fill();
 // inner plate
 ctx.shadowBlur=0; const inner=ctx.createLinearGradient(x+W*0.2,y+H*0.14,x+W*0.8,y+H*0.88); inner.addColorStop(0,'#111924'); inner.addColorStop(0.6,'#0a0f16'); inner.addColorStop(1,'#1d2530'); ctx.beginPath(); ctx.moveTo(c,y+H*0.1); ctx.lineTo(x+W*0.77,y+H*0.16); ctx.lineTo(x+W*0.82,y+H*0.44); ctx.lineTo(x+W*0.72,y+H*0.78); ctx.quadraticCurveTo(c,y+H*0.9,x+W*0.28,y+H*0.78); ctx.lineTo(x+W*0.18,y+H*0.44); ctx.lineTo(x+W*0.23,y+H*0.16); ctx.closePath(); ctx.fillStyle=inner; ctx.fill();
 // forehead lines
 ctx.strokeStyle='rgba(164,220,255,.26)'; ctx.lineWidth=size*0.004; ctx.beginPath(); ctx.moveTo(c,y+H*0.115); ctx.lineTo(c,y+H*0.27); ctx.moveTo(x+W*0.33,y+H*0.2); ctx.lineTo(c,y+H*0.27); ctx.lineTo(x+W*0.67,y+H*0.2); ctx.stroke();
 // eyes
 function drawEye(cx,cy,flip){ const open=1-blink; const eyeW=W*0.17, eyeH=H*0.056*open + H*0.007; ctx.save(); ctx.translate(cx,cy); ctx.scale(flip? -1:1,1); const g=ctx.createLinearGradient(-eyeW,0,eyeW,0); g.addColorStop(0,'rgba(255,255,255,.05)'); g.addColorStop(0.5,eyeGlow); g.addColorStop(1,'rgba(255,255,255,.05)'); ctx.shadowColor=eyeGlow; ctx.shadowBlur=size*0.03; ctx.beginPath(); ctx.moveTo(-eyeW*0.95,0); ctx.lineTo(-eyeW*0.18,-eyeH); ctx.lineTo(eyeW, -eyeH*0.12); ctx.lineTo(eyeW*0.1, eyeH); ctx.closePath(); ctx.fillStyle=g; ctx.fill(); ctx.restore(); }
 drawEye(x+W*0.34,y+H*0.39,false); drawEye(x+W*0.66,y+H*0.39,true);
 // cheeks / side panels
 ctx.strokeStyle='rgba(142,173,205,.16)'; ctx.lineWidth=size*0.004; ctx.beginPath(); ctx.moveTo(x+W*0.18,y+H*0.46); ctx.lineTo(x+W*0.3,y+H*0.61); ctx.lineTo(x+W*0.24,y+H*0.74); ctx.moveTo(x+W*0.82,y+H*0.46); ctx.lineTo(x+W*0.7,y+H*0.61); ctx.lineTo(x+W*0.76,y+H*0.74); ctx.stroke();
 // mouth / jaw core
 const mouthY=y+H*0.67, mouthW=W*0.28, mouthH=H*(0.025+mouth); ctx.shadowColor=mouthGlow; ctx.shadowBlur=size*0.025; const mg=ctx.createLinearGradient(c-mouthW,mouthY,c+mouthW,mouthY); mg.addColorStop(0,'rgba(255,255,255,.04)'); mg.addColorStop(0.5,mouthGlow); mg.addColorStop(1,'rgba(255,255,255,.04)'); ctx.fillStyle=mg; ctx.beginPath(); ctx.moveTo(c-mouthW,mouthY); ctx.quadraticCurveTo(c,mouthY-mouthH,c+mouthW,mouthY); ctx.quadraticCurveTo(c,mouthY+mouthH,c-mouthW,mouthY); ctx.closePath(); ctx.fill();
 // jaw outline
 ctx.shadowBlur=0; ctx.strokeStyle='rgba(178,207,235,.22)'; ctx.lineWidth=size*0.004; ctx.beginPath(); ctx.moveTo(x+W*0.34,y+H*0.55); ctx.lineTo(x+W*0.3,y+H*0.78); ctx.lineTo(c,y+H*0.88); ctx.lineTo(x+W*0.7,y+H*0.78); ctx.lineTo(x+W*0.66,y+H*0.55); ctx.stroke();
 // thinking sparks
 if(mode==='thinking'){ for(let i=0;i<9;i++){const a=t*1.8+i*Math.PI*2/9, rr=size*0.36; const px=c+Math.cos(a)*rr, py=c+Math.sin(a)*rr; ctx.fillStyle=`rgba(255,${140+i*8},104,${0.25+0.2*Math.sin(t*2+i)})`; ctx.beginPath(); ctx.arc(px,py,size*0.006,0,Math.PI*2); ctx.fill(); }}
 ctx.restore();
 }
 requestAnimationFrame(draw);
})();
;(() => {
    const url = new URL(window.location.href);

    if (url.searchParams.has("utm_source")) {
        url.searchParams.delete("utm_source");
        window.history.replaceState(
            window.history.state, "", url.toString()
        );
    }
})();

