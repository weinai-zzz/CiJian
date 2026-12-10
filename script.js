/* 詞間：創作工作室，沿用 v1 儲存鍵。 */
'use strict';
const $=id=>document.getElementById(id), $$=s=>[...document.querySelectorAll(s)];
const STORAGE_KEY='cijian_lyrics_v1', kinds=['自創歌詞','韓文歌填詞','靈感放置區'], names={ko:'韓文原文',zh:'中文翻譯',ly:'中文填詞'};
const fields={title:$('title-input'),tags:$('tags-input'),status:$('status-select'),lyrics:$('lyrics-input'),ko:$('ko-input'),zh:$('zh-input'),notes:$('notes-input')};
const areas={ko:fields.ko,zh:fields.zh,ly:fields.lyrics};
const defaults=()=>({visible:['ko','zh','ly'],layout:'tabs',active:'ly',pair:['ko','ly'],font:16,line:2,numbers:true,counts:true,sync:false});
function validRecord(r){return r&&typeof r.id==='string'&&typeof r.title==='string'&&typeof r.lyrics==='string';}
function normalize(r){return {...r,kind:kinds.includes(r.kind)?r.kind:kinds.find(k=>String(r.tags||'').split(/[,，]/).map(x=>x.trim()).includes(k))||kinds[0],status:r.status==='已完成'?'已完成':'草稿'};}
let loadError=false;
function loadRecords(){try{const a=JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]');if(!Array.isArray(a)||!a.every(validRecord))throw Error();return a.map(normalize);}catch{loadError=true;return [];}}
let records=loadRecords(),selectedId=null,dirty=false,filter='all',pendingSwitch=null,kind=kinds[0],prefs=defaults(),firstWrittenAt=null;
let persistenceBusy=false;
async function persist(previous){
 if(loadError)throw Error('原資料無法讀取');
 if(persistenceBusy)throw Error('正在儲存，請稍後再試。');
 persistenceBusy=true;document.body.classList.add('persisting');document.querySelector('.editor-shell').inert=true;
 try{
  if(window.TzuChienCloud)records=await window.TzuChienCloud.commit(records,previous);
  else localStorage.setItem(STORAGE_KEY,JSON.stringify(records));
 }finally{persistenceBusy=false;document.body.classList.remove('persisting');document.querySelector('.editor-shell').inert=false;}
}
function localSaved(){window.TzuChienCloud?.saved();}

function message(t,type=''){$('status-text').textContent=t;$('status-line').className='status-line '+type;}
function currentRecord(){return records.find(r=>r.id===selectedId);}
function changed(){markFirstWritten();dirty=true;updateCounts();updateHeading();message('有尚未儲存的修改。');renderHistory();}
function updateHeading(){$('breadcrumb-title').textContent=fields.title.value.trim()||'新作品';}
function renderList(){const q=$('search-input').value.toLowerCase(),k=$('kind-filter').value; $('work-count').textContent=records.length+' 個';
const list=$('work-list');list.replaceChildren();
const items=records.filter(r=>(filter==='all'||r.status===filter)&&(k==='all'||r.kind===k)&&[r.title,r.tags,r.lyrics,r.ko,r.zh,r.notes,r.song,r.artist,r.album,r.topic,r.source].some(v=>String(v||'').toLowerCase().includes(q))).sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||'')));for(const r of items){const b=document.createElement('button');b.className='work-item'+(r.id===selectedId?' active':'');b.type='button';
for(const [cls,t] of [['work-title',r.title],['work-preview',r.kind+' · '+r.status],['work-preview',r.lyrics||r.ko||'尚未填寫'],['work-history','最近修改：'+formatWorkTime(r.updated_at)+' · '+revisionCount(r)+' 次'+(r.revision_history_complete===true?'':'（自本版起）')]]){const d=document.createElement('div');d.className=cls;d.textContent=t;b.append(d);}
b.onclick = () => requestSwitch(() => {
  const latest = records.find(x => x.id === r.id);

  if (!latest) {
    message('此作品已不存在。', 'error');
    return;
  }

  fill(latest);
  goEditor();
});
const row=document.createElement('div');row.className='work-row';
const remove=document.createElement('button');remove.type='button';remove.className='work-delete';remove.textContent='刪除';remove.setAttribute('aria-label','刪除作品：'+r.title);remove.onclick=()=>deleteRecord(r.id);
row.append(b,remove);setupWorkSwipe(row,b,remove);list.append(row);}if(!items.length){const p=document.createElement('p');p.className='empty-list';p.textContent='沒有符合條件的作品。';list.append(p);}}
// 手機手指與電腦滑鼠共用左滑；滑動只顯示操作，不直接刪除。
function closeWorkSwipes(except=null){
  $$('.work-row').forEach(row=>{if(row!==except)row.closeSwipe?.();});
}
function setupWorkSwipe(row,card,remove){
  const distance=76;let gesture=null,suppressUntil=0;
  function settle(open){
    row.classList.toggle('swipe-open',open);row.classList.remove('swipe-dragging');
    row.style.setProperty('--swipe-offset',open?-distance+'px':'0px');
    card.setAttribute('aria-expanded',String(open));remove.tabIndex=open?0:-1;
    remove.setAttribute('aria-hidden',String(!open));
  }
  row.closeSwipe=()=>settle(false);
  card.setAttribute('aria-describedby','swipe-help');
  card.setAttribute('aria-expanded','false');settle(false);
  row.addEventListener('pointerdown',e=>{
    if(e.isPrimary===false||e.button!==0||e.target.closest('.work-delete'))return;
    closeWorkSwipes(row);
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,open:row.classList.contains('swipe-open'),locked:false};
    // Capture on the card so mouse drags finish even outside the row.
    try{card.setPointerCapture(e.pointerId);}catch{}
  });
  row.addEventListener('pointermove',e=>{
    if(!gesture||e.pointerId!==gesture.id)return;
    const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
    if(!gesture.locked){
      if(Math.max(Math.abs(dx),Math.abs(dy))<8)return;
      if(Math.abs(dy)>Math.abs(dx)){gesture=null;return;}
      gesture.locked=true;row.classList.add('swipe-dragging');
    }
    if(e.cancelable)e.preventDefault();
    suppressUntil=Date.now()+500;
    const offset=Math.max(-distance,Math.min(0,(gesture.open?-distance:0)+dx));
    row.style.setProperty('--swipe-offset',offset+'px');
  });
  function finish(e,cancelled=false){
    if(!gesture||e.pointerId!==gesture.id)return;
    const g=gesture;gesture=null;
    if(g.locked){
      suppressUntil=Date.now()+500;
      const offset=Number.parseFloat(row.style.getPropertyValue('--swipe-offset'))||0;
      settle(cancelled?g.open:offset<-distance*.45);
    }
    try{if(card.hasPointerCapture(e.pointerId))card.releasePointerCapture(e.pointerId);}catch{}
  }
  row.addEventListener('pointerup',e=>finish(e));
  row.addEventListener('pointercancel',e=>finish(e,true));
  row.addEventListener('lostpointercapture',e=>finish(e,true));
  card.addEventListener('click',e=>{
    if(Date.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation();return;}
    if(row.classList.contains('swipe-open')){settle(false);e.preventDefault();e.stopImmediatePropagation();}
  },true);
  card.addEventListener('keydown',e=>{
    if(e.key==='ArrowLeft'){e.preventDefault();closeWorkSwipes(row);settle(true);remove.focus();}
    if(e.key==='ArrowRight'||e.key==='Escape'){e.preventDefault();settle(false);}
  });
  remove.addEventListener('keydown',e=>{if(e.key==='Escape'||e.key==='ArrowRight'){e.preventDefault();settle(false);card.focus();}});
  card.addEventListener('dragstart',e=>e.preventDefault());
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.work-row'))closeWorkSwipes();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeWorkSwipes();});
const metaNames={song:'原曲名稱',artist:'原唱歌手',album:'專輯名稱',topic:'創作主題',source:'靈感來源'};
function metaKeys(){return kind===kinds[1]?['song','artist','album']:kind===kinds[2]?['topic','source']:['topic'];}
function buildMeta(r){$('extra-meta').replaceChildren();for(const k of metaKeys()){const l=document.createElement('label');l.textContent=metaNames[k];const i=document.createElement('input');i.id='meta-'+k;i.className='field-input';i.value=typeof r?.[k]==='string'?r[k]:'';i.oninput=changed;l.append(i);$('extra-meta').append(l);}}
function cleanPrefs(p){const d=defaults();if(!p||typeof p!=='object')return d;const v=Array.isArray(p.visible)?d.visible.filter(k=>p.visible.includes(k)):d.visible;return {...d,visible:v.length?v:d.visible,layout:['tabs','stack','split'].includes(p.layout)?p.layout:d.layout,active:d.visible.includes(p.active)?p.active:d.active,pair:Array.isArray(p.pair)?p.pair.filter(k=>d.visible.includes(k)).slice(0,2):d.pair,font:Math.max(14,Math.min(26,Number(p.font)||16)),line:Math.max(1.4,Math.min(2.6,Number(p.line)||2)),numbers:p.numbers!==false,counts:p.counts!==false,sync:p.sync===true};}
function fill(r,newKind=kinds[0]){firstWrittenAt=validTime(r?.first_written_at)||validTime(r?.created_at);selectedId=r?.id||null;kind=r?.kind||newKind;prefs=cleanPrefs(r?.prefs);for(const [k,e] of Object.entries(fields))e.value=typeof r?.[k]==='string'?r[k]:k==='status'?'草稿':'';buildMeta(r);$('kind-heading').textContent=kind;$('lyrics-heading').textContent=kind===kinds[1]?'中文填詞':kind===kinds[2]?'靈感內容':'歌詞內容';fields.lyrics.placeholder=kind===kinds[2]?'自由記下靈感…':'寫下你的歌詞…';$('korean-tools').classList.toggle('hidden',kind!==kinds[1]);$('section-tools').classList.toggle('hidden',kind===kinds[2]);$('convert-idea').classList.toggle('hidden',kind!==kinds[2]);$('delete-button').disabled=!selectedId;$('delete-label').textContent='刪除';dirty=false;applyPrefs();updateHeading();renderList();renderHistory();message(r?'作品已開啟。':'準備好開始創作了嗎？');if(loadError)message('原本的本機資料無法讀取，已停止覆寫以保護資料。','error');}
// 收合僅影響窄螢幕的顯示，不重設欄位或未儲存修改。
function setEditorExpanded(expanded){
  document.querySelector('.workspace').classList.toggle('editor-collapsed',!expanded);
  $('editor-toggle').setAttribute('aria-expanded',String(expanded));
  $('editor-toggle').textContent=expanded?'收合編輯':'展開編輯';
}
$('editor-toggle').onclick=()=>setEditorExpanded($('editor-toggle').getAttribute('aria-expanded')!=='true');
const mobileNavigation = matchMedia('(max-width:800px)');
let mobilePage = 'home', editorReturn = 'home';
function showMobilePage(detail, focus = false){
  const active = mobileNavigation.matches;
  const next = active ? (detail === true ? 'editor' : detail === 'works' ? 'works' : 'home') : 'home';
  const sidebar = $('sidebar'), workspace = document.querySelector('.workspace'), works = $('mobile-works-page');
  if(next === 'editor' && mobilePage !== 'editor') editorReturn = mobilePage;
  if(next !== 'editor'){
    document.body.classList.remove('focus-mode');
    $('focus-toggle').textContent='專注編輯';
    $('focus-toggle').setAttribute('aria-pressed','false');
  }
  if(active && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  mobilePage = next;
  document.body.classList.toggle('mobile-detail-open',active && next==='editor');
  document.body.classList.toggle('mobile-works-open',active && next==='works');
  document.body.classList.toggle('mobile-editor-from-works',active && next==='editor' && editorReturn==='works');
  // CSS controls hit testing; do not lock whole panels with inert on mobile.
  sidebar.removeAttribute('inert');
  workspace.removeAttribute('inert');
  works.removeAttribute('inert');
  $('sidebar-toggle').setAttribute('aria-expanded',String(active && next==='home'));
  if(active && focus) (next==='editor' ? $('sidebar-toggle') : next==='works' ? $('works-back') : $('mobile-works-toggle')).focus({preventScroll:true});
}
function initMobileNavigation(){
  const section=$('works-section'), anchor=$('mobile-works-toggle');
  function layout(){
    if(mobileNavigation.matches) $('mobile-works-slot').append(section);
    else anchor.after(section);
    showMobilePage(false);
  }
  anchor.onclick=()=>{showMobilePage('works',true);$('mobile-works-page').scrollTop=0;};
  $('works-back').onclick=()=>showMobilePage(false,true);
  $('works-filter-toggle').onclick=()=>{const b=$('works-filter-toggle');b.setAttribute('aria-expanded',String(b.getAttribute('aria-expanded')!=='true'));};
  $('sidebar-toggle').onclick=()=>showMobilePage(editorReturn==='works'?'works':false,true);
  $('sidebar-close').onclick=null;
  if(mobileNavigation.addEventListener) mobileNavigation.addEventListener('change',layout);
  else mobileNavigation.addListener(layout);
  layout();
}
function goEditor(){
  setEditorExpanded(true);

  if(mobileNavigation.matches){
    showMobilePage(true);

    const scrollArea =
      document.querySelector('.workspace-scroll');

    if(scrollArea){
      scrollArea.scrollTop = 0;
    }
  }else{
    document.querySelector('.workspace')
      .scrollIntoView({block:'start'});
  }
}
function requestSwitch(fn){if(persistenceBusy||window.TzuChienCloud?.busy){message('正在處理資料，請稍後再切換。');return;}if(dirty){setEditorExpanded(true);pendingSwitch=fn;showMobilePage(true);$('switch-notice').classList.remove('hidden');$('switch-notice').scrollIntoView({block:'nearest'});}else fn();}
$('cancel-switch').onclick=()=>{pendingSwitch=null;$('switch-notice').classList.add('hidden');};$('confirm-switch').onclick=()=>{const fn=pendingSwitch;pendingSwitch=null;$('switch-notice').classList.add('hidden');fn?.();};
$$('.creation-option').forEach(b => {
  b.onclick = () => requestSwitch(() => {
    fill(null, b.dataset.kind);
    goEditor();

    if (!mobileNavigation.matches) {
      fields.title.focus();
    }
  });
});
Object.values(fields).forEach(e=>
  e.addEventListener(
    e.tagName === 'SELECT' ? 'change' : 'input',
    () => changed()
  )
);
$('search-input').oninput=renderList;$('kind-filter').onchange=renderList;$$('.filter').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;$$('.filter').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b));});renderList();});
const narrow=matchMedia('(max-width:1199px)');
function applyPrefs(){const korean=kind===kinds[1],v=korean?prefs.visible:['ly'];if(!v.includes(prefs.active))prefs.active=v[0];prefs.pair=[...new Set([...prefs.pair.filter(k=>v.includes(k)),...v])].slice(0,2);const mode=korean&&narrow.matches?prefs.layout:'wide';const shown=mode==='tabs'?[prefs.active]:mode==='split'?prefs.pair:v;const p=$('panes');p.style.setProperty('--columns',mode==='stack'?1:shown.length);p.style.setProperty('--lyric-size',prefs.font+'px');p.style.setProperty('--lyric-line',prefs.line);p.classList.toggle('no-gutter',!prefs.numbers&&!prefs.counts);$$('.lyric-pane').forEach(el=>{el.classList.toggle('hidden',!shown.includes(el.dataset.key));el.style.order=shown.indexOf(el.dataset.key);});$$('[data-pane]').forEach(e=>{e.checked=v.includes(e.dataset.pane);e.disabled=e.checked&&v.length===1;});$('mobile-layout').value=prefs.layout;$('sync-scroll').checked=prefs.sync;$('font-size').value=prefs.font;$('font-value').textContent=prefs.font;$('line-height').value=prefs.line;$('line-value').textContent=prefs.line;$('show-lines').checked=prefs.numbers;$('show-counts').checked=prefs.counts;const tabs=$('pane-tabs');tabs.replaceChildren();if(mode==='tabs')for(const k of v){const b=document.createElement('button');b.type='button';b.textContent=names[k];b.className='section-btn'+(k===prefs.active?' selected':'');b.onclick=()=>{prefs.active=k;prefChanged();};tabs.append(b);} $('pair-tools').classList.toggle('hidden',mode!=='split'||v.length<2);for(const [i,id] of ['pair-left','pair-right'].entries()){const e=$(id);e.replaceChildren();for(const k of v){const o=new Option(names[k],k);o.disabled=k===prefs.pair[1-i];e.add(o);}e.value=prefs.pair[i]||v[0];}updateCounts();}
function prefChanged(){applyPrefs();dirty=true;message('顯示設定已變更，儲存作品後記憶。');}
$$('[data-pane]').forEach(e=>e.onchange=()=>{prefs.visible=$$('[data-pane]:checked').map(x=>x.dataset.pane);if(!prefs.visible.length)prefs.visible=[e.dataset.pane];prefChanged();});for(const [id,key,prop] of [['mobile-layout','layout','value'],['sync-scroll','sync','checked'],['font-size','font','value'],['line-height','line','value'],['show-lines','numbers','checked'],['show-counts','counts','checked']])$(id).addEventListener('input',()=>{prefs[key]=['font','line'].includes(key)?Number($(id)[prop]):$(id)[prop];prefChanged();});['pair-left','pair-right'].forEach((id,i)=>$(id).onchange=()=>{prefs.pair[i]=$(id).value;prefChanged();});
if(narrow.addEventListener){
  narrow.addEventListener('change',applyPrefs);
}else{
  narrow.addListener(applyPrefs);
}
function count(s){return [...s.normalize('NFC')].filter(c=>/[\p{L}\p{N}]/u.test(c)).length;}
function updateCounts(){for(const [k,a] of Object.entries(areas)){const g=a.previousElementSibling;g.replaceChildren();a.value.split('\n').forEach((line,i)=>{const d=document.createElement('div');d.textContent=[prefs.numbers?String(i+1):'',prefs.counts?String(count(line)): ''].filter(Boolean).join(' · ');g.append(d);});g.scrollTop=a.scrollTop;}const s=fields.lyrics.value;$('char-count').textContent=count(s);$('line-count').textContent=s?s.split('\n').length:0;}
let syncing=false;for(const a of Object.values(areas))a.addEventListener('scroll',()=>{a.previousElementSibling.scrollTop=a.scrollTop;if(syncing||!prefs.sync||kind!==kinds[1])return;syncing=true;for(const b of Object.values(areas))if(b!==a&&!b.closest('.lyric-pane').classList.contains('hidden')&&Math.abs(b.scrollTop-a.scrollTop)>1){b.scrollTop=a.scrollTop;b.previousElementSibling.scrollTop=b.scrollTop;}requestAnimationFrame(()=>syncing=false);});
$$('.section-btn[data-section]').forEach(b=>b.onclick=()=>{if(kind===kinds[1]){prefs.visible=[...new Set([...prefs.visible,'ly'])];prefs.active='ly';if(prefs.layout==='split'&&!prefs.pair.includes('ly'))prefs.pair[1]='ly';applyPrefs();}const a=fields.lyrics;a.setRangeText((a.selectionStart?'\n':'')+'['+b.dataset.section+']\n',a.selectionStart,a.selectionEnd,'end');a.focus();changed();});
$('focus-toggle').onclick=()=>{setEditorExpanded(true);const on=document.body.classList.toggle('focus-mode');$('focus-toggle').textContent=on?'離開專注':'專注編輯';$('focus-toggle').setAttribute('aria-pressed',String(on));};
function draft(){const r={kind,prefs:cleanPrefs(prefs),first_written_at:firstWrittenAt};for(const [k,e] of Object.entries(fields))r[k]=e.value;for(const k of metaKeys())r[k]=$('meta-'+k).value;return r;}
// 寫作時間獨立於第一次儲存；修改次數只計算內容變更後成功儲存。
function validTime(value){return typeof value==='string'&&Number.isFinite(Date.parse(value))?value:null;}
function markFirstWritten(){
  if(firstWrittenAt||currentRecord())return;
  const hasText=Object.entries(fields).some(([k,e])=>k!=='status'&&e.value.trim())||metaKeys().some(k=>$('meta-'+k)?.value.trim());
  if(hasText)firstWrittenAt=new Date().toISOString();
}
function revisionCount(r){return Number.isSafeInteger(r?.revision_count)&&r.revision_count>=0?r.revision_count:0;}
function formatWorkTime(value){return validTime(value)?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(value)):'無舊紀錄';}
function renderHistory(){
  const r=currentRecord(),first=firstWrittenAt||validTime(r?.first_written_at)||validTime(r?.created_at);
  $('first-written-time').textContent=first?formatWorkTime(first):r?'無舊紀錄':'尚未開始';
  $('last-modified-time').textContent=r?formatWorkTime(r.updated_at):'尚未儲存';
  $('revision-count').textContent=revisionCount(r)+' 次'+(r&&r.revision_history_complete!==true?'（自本版起計）':'');
  $('history-note').textContent=(r&&r.revision_history_complete!==true?'舊作品以已留存的建立時間顯示首次時間；過往修改次數無法回推。':'')+(dirty?' 尚未儲存的修改不列入次數。':'')+' 時間以台北時間顯示。';
}
function contentSnapshot(r){
  const result={kind:kinds.includes(r.kind)?r.kind:kinds[0],status:r.status==='已完成'?'已完成':'草稿'};
  for(const key of ['title','tags','lyrics','ko','zh','notes',...metaKeys()])result[key]=typeof r[key]==='string'?r[key]:'';
  return JSON.stringify(result);
}
$('save-button').onclick=async()=>{
  if(persistenceBusy||window.TzuChienCloud?.busy)return;
  const r=draft();r.title=r.title.trim();
  if(!r.title){fields.title.focus();message('請填寫作品名稱。','error');return;}
  const old=currentRecord(),now=new Date().toISOString();
  const contentChanged=!old||contentSnapshot(old)!==contentSnapshot(r);
  const preferencesChanged=old&&JSON.stringify(cleanPrefs(old.prefs))!==JSON.stringify(cleanPrefs(r.prefs));
if(old&&!contentChanged&&!preferencesChanged){
  dirty=false;
  renderHistory();

  message(
    '內容沒有變更，未增加修改次數。',
    'success'
  );

  localSaved();
  return;
}  
const record={...old,...r,
    id:old?.id||(globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2)),
    created_at:old?(validTime(old.created_at)||null):now,
    first_written_at:old?(validTime(old.first_written_at)||validTime(old.created_at)):firstWrittenAt||now,
    updated_at:contentChanged?now:(old?.updated_at||null),
    revision_count:old?revisionCount(old)+(contentChanged?1:0):0,
    revision_history_complete:old?old.revision_history_complete===true:true
  };
  const prev=records;
  records=old?records.map(x=>x.id===old.id?record:x):[record,...records];
  try{
    await persist(prev);selectedId=record.id;firstWrittenAt=record.first_written_at;dirty=false;
    $('delete-button').disabled=false;$('delete-label').textContent='刪除';renderList();renderHistory();
    message(contentChanged?'作品已儲存至本機，雲端登入時會自動補傳。':'顯示設定已儲存，未增加修改次數。','success');autoBackup();localSaved();
  }catch(e){records=prev;renderHistory();message('儲存失敗：'+e.message,'error');}
};
// 列表與編輯區共用刪除流程；寫入失敗保留作品及編輯中的文字。
async function deleteRecord(id){
  if(persistenceBusy||window.TzuChienCloud?.busy)return;
  const target=records.find(r=>r.id===id);if(!target)return;
  const deletingSelected=id===selectedId;
  const warning=deletingSelected&&dirty?'目前尚未儲存的修改也會一併捨棄。\n':'';
  if(!confirm('確定刪除「'+target.title+'」？\n'+warning+'刪除後可透過先前匯出的 JSON 備份還原。'))return;
  const previous=records;records=records.filter(r=>r.id!==id);
  try{await persist(previous);}catch(e){records=previous;message('刪除失敗，作品已保留：'+e.message,'error');return;}
  window.dispatchEvent(new CustomEvent('cijian-work-deleted',{detail:{id}}));
  pendingSwitch=null;$('switch-notice').classList.add('hidden');
  if(deletingSelected)fill(null);
  else renderList();
  message('已刪除「'+target.title+'」。'+(!deletingSelected&&dirty?'目前作品尚有未儲存的修改。':''),'success');autoBackup();localSaved();
}
$('delete-button').onclick=()=>{if(selectedId)deleteRecord(selectedId);};
$('convert-idea').onclick=()=>{if(!confirm('將目前靈感複製成新的自創歌詞？原本已儲存的靈感會保留。'))return;const r=draft();fill(null,kinds[0]);fields.title.value=r.title+'（歌詞）';fields.lyrics.value=r.lyrics;fields.tags.value=r.tags;fields.notes.value=[r.notes,r.source?'靈感來源：'+r.source:''].filter(Boolean).join('\n');$('meta-topic').value=r.topic||'';changed();};
// 備份設定與時間紀錄：沿用原本作品儲存鍵，不影響既有作品。
let BACKUP_KEY='cijian_backup_settings_v1';
let backupSettings={enabled:false,last:null,mode:'download'};
try{Object.assign(backupSettings,JSON.parse(localStorage.getItem(BACKUP_KEY)||'{}'));}catch{}
let backupFolder=null, backupQueue=Promise.resolve();
function saveBackupSettings(){try{localStorage.setItem(BACKUP_KEY,JSON.stringify(backupSettings));}catch{message('無法保存備份設定。','error');}}
function renderBackup(){
  $('auto-backup').checked=backupSettings.enabled;
  $('choose-folder').disabled=typeof window.showDirectoryPicker!=='function';
  $('backup-mode').textContent=backupFolder?'模式：指定資料夾（本次開啟已授權）':backupSettings.mode==='folder'?'模式：資料夾尚未授權，請重新選擇':'模式：下載 JSON 檔案';
  $('last-backup').textContent='上次備份：'+(backupSettings.last?new Date(backupSettings.last).toLocaleString('zh-TW'):'尚未備份');
  const overdue=records.length>0&&(!backupSettings.last||Date.now()-new Date(backupSettings.last).getTime()>=7*86400000);
  $('backup-warning').classList.toggle('hidden',!overdue);
  $('backup-warning').textContent=backupSettings.last?'已達七天未備份，請匯出 JSON。':'尚未備份作品，請匯出 JSON。';
}
function downloadFile(content,name,type){
  const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function backupJSON(){return JSON.stringify({version:1,exported_at:new Date().toISOString(),records},null,2);}
function markBackup(){backupSettings.last=new Date().toISOString();saveBackupSettings();renderBackup();}
function downloadBackup(){downloadFile(backupJSON(),'詞間_歌詞備份_'+new Date().toISOString().replace(/[:.]/g,'-')+'.json','application/json;charset=utf-8');message('已提出備份下載，請確認檔案已存妥。');}
// 瀏覽器無法確認下載是否成功，因此由使用者確認後才更新備份時間。
function confirmDownload(){if(confirm('請確認 JSON 檔案已成功下載。是否記錄為已備份？'))markBackup();}
$('export-button').onclick=()=>{downloadBackup();setTimeout(confirmDownload,300);};
$('auto-backup').onchange=()=>{backupSettings.enabled=$('auto-backup').checked;saveBackupSettings();renderBackup();};
$('choose-folder').onclick=async()=>{
  try{backupFolder=await window.showDirectoryPicker({mode:'readwrite'});backupSettings.mode='folder';backupSettings.enabled=true;saveBackupSettings();renderBackup();message('資料夾已授權，下次儲存將自動備份。','success');}
  catch(e){if(e.name!=='AbortError')message('無法授權資料夾，可使用下載模式。','error');}
};
function autoBackup(){
  renderBackup();if(!backupSettings.enabled)return;
  if(backupSettings.mode==='folder'&&!backupFolder){message('作品已儲存，但備份資料夾尚未授權。請重新選擇資料夾。','error');return;}
  if(!backupFolder){downloadBackup();setTimeout(confirmDownload,300);return;}
  const snapshot=backupJSON(),folder=backupFolder;
  backupQueue=backupQueue.then(async()=>{
    try{const handle=await folder.getFileHandle('詞間_自動備份.json',{create:true});const writer=await handle.createWritable();await writer.write(snapshot);await writer.close();markBackup();message('作品已儲存，JSON 自動備份完成。','success');}
    catch{message('作品已儲存，但自動備份失敗。請重新授權或手動匯出。','error');}
  });
}

$('txt-export').onclick=()=>{const r=draft(),opts=$('export-options');opts.replaceChildren();const choices=[['title','作品名稱'],...metaKeys().map(k=>[k,metaNames[k]]),...(kind===kinds[1]?[['ko','韓文原文'],['zh','中文翻譯']]:[]),['lyrics',kind===kinds[1]?'中文填詞':kind===kinds[2]?'靈感內容':'歌詞內容'],['notes','創作備註']];for(const [k,n] of choices){const l=document.createElement('label'),i=document.createElement('input');i.type='checkbox';i.value=k;i.checked=k==='title'||k==='lyrics'||(kind===kinds[1]&&prefs.visible.includes(k));l.append(i,document.createTextNode(' '+n));opts.append(l);}$('export-dialog').returnValue='';$('export-dialog').showModal();$('export-dialog').onclose=()=>{if($('export-dialog').returnValue!=='export')return;const selected=[...opts.querySelectorAll('input:checked')].map(e=>e.value);if(!selected.length){message('未選擇匯出內容。','error');return;}const text=choices.filter(([k])=>selected.includes(k)).map(([k,n])=>k==='title'?r.title:'【'+n+'】\n'+(r[k]||'')).join('\n\n');const name=(r.title||'未命名作品').replace(/[\\/:*?"<>|]/g,'_');downloadFile('\uFEFF'+text,name+'.txt','text/plain;charset=utf-8');message('已提出 TXT 下載。');};};
$('download-mode').onclick=()=>{backupFolder=null;backupSettings.mode='download';saveBackupSettings();renderBackup();};
$('import-button').onclick=()=>$('import-file').click();
$('import-file').onchange=async e=>{
  if(persistenceBusy||window.TzuChienCloud?.busy){e.target.value='';return;}
  const file=e.target.files?.[0];if(!file)return;
  try{
    const importScope=window.TzuChienCloud?.context.epoch;
    const data=JSON.parse(await file.text()),incoming=Array.isArray(data)?data:data.records;
    if(importScope!==window.TzuChienCloud?.context.epoch)throw Error('匯入期間帳號已變更');
    if(!Array.isArray(incoming)||!incoming.every(validRecord))throw new Error('格式不正確');
    if(dirty&&!confirm('目前有未儲存修改，確定捨棄？'))return;
    if(!confirm('將匯入 '+incoming.length+' 首作品，與現有作品合併（相同 ID 的作品將以匯入版本覆蓋）。確定嗎？'))return;
    const map=new Map(records.map(r=>[r.id,r]));incoming.forEach(r=>map.set(r.id,normalize(r)));
    const previous=records;records=[...map.values()];try{await persist(previous);fill(null);message('已匯入 '+incoming.length+' 首作品。','success');autoBackup();localSaved();}catch(e){records=previous;message('匯入失敗：'+e.message,'error');}
  }catch{message('無法匯入：請選擇詞間 JSON 備份檔。','error');}
  finally{e.target.value='';}
};
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
fill(null);
initMobileNavigation();

renderBackup();setInterval(renderBackup,60000);window.addEventListener('focus',renderBackup);

// 深色模式：只儲存外觀偏好，不修改歌詞資料。
(function initTheme(){
  const root=document.documentElement;
  const button=document.getElementById('theme-toggle');
  function applyTheme(theme){
    root.dataset.theme=theme;
    const dark=theme==='dark';
    button.textContent=dark?'☀ 淺色模式':'☾ 深色模式';
    button.setAttribute('aria-pressed',String(dark));
  }
  applyTheme(root.dataset.theme==='dark'?'dark':'light');
  button.addEventListener('click',()=>{
    const next=root.dataset.theme==='dark'?'light':'dark';
    applyTheme(next);
    try{localStorage.setItem('cijian_theme',next);}catch(e){/* 外觀仍可切換 */}
  });
})();
