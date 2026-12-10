/* Supabase 帳號、離線資料、Realtime 與畫面銜接。沒有設定時維持本機模式。 */
'use strict';
(() => {
 const S=window.TzuChienSync||window.CijianSync,configKey='cijian_cloud_config_v1';
 const store=new S.IDBStore(window.indexedDB);
 let client=null,engine=null,user=null,scope='guest',epoch=0,transition=false,savePromise=null;
 let timer=null,retry=1000,syncing=false,lastError='',channel=null,subscription=null,switchChain=Promise.resolve(),realtimeReady=false;
 let config=null,offlineSession=false,authIntent=0;
 const memoryDrafts=new Map();
 const $c=id=>document.getElementById(id);
 const online=()=>navigator.onLine;
 const recordError=e=>e?.message||String(e);
function setStatus(text, type = '') {
  $c('cloud-status').textContent = text;
  $c('cloud-status').className = type;

  const badge = $c('cloud-badge');

  badge.textContent =
    !user ? '本機' :
    type === 'error' ? '雲端需處理' :
    text.includes('離線') ? '離線待同步' :
    text.includes('正在同步') ? '同步中' :
    text.includes('待補傳') ? '待同步' :
    text.startsWith('已與雲端') ? '已同步' : '雲端';

  badge.title = text;

  const compact = $c('cloud-compact-status');

  compact.textContent =
    type === 'error' ? '⚠ 需處理' :
    !user ? '○ 本機模式' :
    offlineSession || !online() ? '○ 離線待同步' :
    syncing ? '↻ 同步中' :
    text.includes('待補傳') ? '● 待同步' :
    '● 已連線';

  compact.className =
    type === 'error' ? 'error' :
    user && online() && !offlineSession ? 'success' : '';

  compact.title = text;

  // 錯誤詳情與密碼重設直接顯示
const accountFold = compact
  .closest('.cloud-panel')
  ?.querySelector('.account-fold');

if(
  accountFold &&
  (
    type === 'error' ||
    !$c('cloud-password-reset').hidden
  )
){
  accountFold.open = true;
}
}
 function rememberedUser(){try{return config?JSON.parse(localStorage.getItem('cijian-last-user:'+config.url)||'null'):null}catch{return null}}
 function keyFor(project,id){return project+'|'+id;}
 function current(){return {scope,user,epoch};}
 function same(ctx){return ctx.epoch===epoch&&ctx.scope===scope;}
 function notifyTabs(){try{bus?.postMessage({scope});}catch{}}
 let bus=null;try{if(window.BroadcastChannel)bus=new BroadcastChannel('cijian-sync');}catch{}
 function scopedKey(base){return scope==='guest'?base:base+':'+scope;}
 function readGuest(){const value=JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]');if(!Array.isArray(value)||!value.every(validRecord))throw Error('未登入的本機作品格式不正確，請先備份處理。');return value.map(normalize);}
 function authView(){
  $c('cloud-account').textContent=user?'登入帳號：'+(user.email||user.id):'未登入：目前作品只保存在此瀏覽器。';
  $c('cloud-auth-form').hidden=!!user&&!offlineSession;$c('cloud-signed-in').hidden=!user;
  $c('cloud-sync').hidden = !user;
  $c('cloud-connect').disabled=!!user||transition;
  $c('cloud-offline-open').hidden=online()||!!user||!rememberedUser();
 }
 function renderConflicts(state){
  const panel=$c('cloud-conflicts');panel.replaceChildren();
  for(const e of state.entries.filter(e=>e.conflict)){
   const box=document.createElement('section');box.className='cloud-conflict';
   const title=document.createElement('strong');title.textContent='版本衝突：'+(e.local?.title||e.conflict.remote?.content?.title||e.id);
   const info=document.createElement('p');info.textContent=e.local?'本機與雲端均已保留。可保留雲端原作，將本機版本另存一首副本。':'本機曾要求刪除，但雲端已有更新。請確認後保留雲端版本。';
   box.append(title,info);
   for(const [label,value] of [['本機',e.local?.lyrics||'（本機刪除）'],['雲端',e.conflict.remote?.deleted_at?'（雲端已刪除）':e.conflict.remote?.content?.lyrics||'（雲端不存在）']]){const pre=document.createElement('pre');pre.textContent=label+'：\n'+value;box.append(pre);}
   const both=document.createElement('button');both.type='button';both.textContent=e.local?'保留兩份（本機另存副本）':'保留雲端，取消本機刪除';
   both.onclick=()=>resolve(e.id,true);
   const remote=document.createElement('button');remote.type='button';remote.textContent='使用雲端版本';remote.onclick=()=>{if(confirm('確定使用雲端版本？此筆已儲存的本機衝突版本將被捨棄，建議先匯出 JSON。'))resolve(e.id,false);};
   box.append(both,remote);panel.append(box);
  }
 }
 async function resolve(id,both){try{const active=engine;if(!active||transition||persistenceBusy)return;await active.resolve(id,both);notifyTabs();schedule(0);}catch(e){setStatus(recordError(e),'error');}}
 async function renderState(state,ctx=current()){
  if(!same(ctx)||!engine)return;
  if(persistenceBusy)return;
  const incoming=S.visible(state),old=currentRecord(),fresh=incoming.find(r=>r.id===selectedId);
  const stale=!!(dirty&&selectedId&&(!fresh||!S.equal(S.content(old||{}),S.content(fresh))));
  if(stale&&old){records=incoming.filter(r=>r.id!==selectedId);records.push(old);$c('cloud-editor-notice').hidden=false;}
  else {
   records=incoming;$c('cloud-editor-notice').hidden=true;
   if(selectedId&&!dirty){if(fresh)fill(fresh);else fill(null);}
  }
  renderList();renderHistory();renderConflicts(state);
  const pending=state.entries.filter(e=>e.pending||e.flight).length,conflicts=state.entries.filter(e=>e.conflict).length;
  if(lastError)setStatus('同步暫停：'+lastError+'；待補傳 '+pending+' 首。','error');
  else if(conflicts)setStatus('有 '+conflicts+' 首版本衝突，待補傳 '+pending+' 首。','error');
  else if(offlineSession)setStatus((online()?'請重新登入後補傳':'離線帳號：已存本機')+'，待補傳 '+pending+' 首。');
  else if(!online())setStatus('離線：已存本機，待補傳 '+pending+' 首。');
  else if(syncing)setStatus('正在同步，待補傳 '+pending+' 首…');
  else if(pending)setStatus('已存本機，待補傳 '+pending+' 首。');
  else setStatus((state.lastSynced?'已與雲端核對。':'等待第一次同步。')+(realtimeReady?' 即時監聽已連線。':' 即時監聽連線中，仍可手動同步。'),state.lastSynced?'success':'');
 }
 async function refresh(){const active=engine,ctx=current();if(active)try{await renderState(await active.state(),ctx);}catch(e){if(same(ctx))setStatus('讀取離線資料失敗：'+recordError(e),'error');}}
 function schedule(delay=350){clearTimeout(timer);if(engine&&!transition)timer=setTimeout(runSync,delay);}
 async function runSync(){
  const active=engine,ctx=current();if(!active||transition)return;
  if(!online()||offlineSession){await refresh();return;}
  if(syncing){schedule(700);return;}
  syncing=true;lastError='';await refresh();
  try{await active.sync();if(same(ctx)){retry=1000;lastError='';notifyTabs();}}
  catch(e){if(same(ctx)){lastError=recordError(e);retry=Math.min(retry*2,60000);schedule(retry);}}
  finally{
  if(same(ctx)){
    syncing = false;

    try{
      await refresh();

      const s = await active.state();

      if(
        same(ctx) &&
        !lastError &&
        s.entries.some(
          e=>(e.pending||e.flight)&&!e.conflict
        )
      ){
        schedule(250);
      }

    }catch(e){
      if(same(ctx)){
        lastError = recordError(e);
        setStatus(
          '讀取同步狀態失敗：'+lastError,
          'error'
        );
      }
    }
  }
}
}
 function transportFor(api,account){return {
  async get(id){const {data,error}=await api.from('lyrics').select('*').eq('user_id',account).eq('id',id).maybeSingle();if(error)throw error;return data;},
  async list(){let all=[];for(let page=0;;page++){const {data,error}=await api.from('lyrics').select('*').eq('user_id',account).order('id').range(page*500,page*500+499);if(error)throw error;all.push(...data);if(data.length<500)return all;if(page>10000)throw Error('雲端作品過多，已停止同步。');}},
  async insert(row){const {data,error}=await api.from('lyrics').insert(row).select().single();if(error)throw error;return data;},
  async update(id,version,patch){const {data,error}=await api.from('lyrics').update(patch).eq('user_id',account).eq('id',id).eq('version',version).select().maybeSingle();if(error)throw error;return data;}
 };}
 function listen(nextUser,myEpoch){
  if(channel)return;
  channel=client.channel('TzuChien-'+nextUser.id+'-'+S.uid()).on('postgres_changes',{event:'*',schema:'public',table:'lyrics',filter:'user_id=eq.'+nextUser.id},()=>{if(epoch===myEpoch)schedule(200)}).subscribe(status=>{
     if(epoch!==myEpoch)return;realtimeReady=status==='SUBSCRIBED';
     if(status==='SUBSCRIBED'){lastError='';schedule(0);}else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)){setStatus('即時連線中斷，已儲存作品仍保留；稍後會重新核對。');schedule(1500);}
    });
 }
 async function switchUser(nextUser,offline=false){
  const nextScope=nextUser?keyFor(config.url,nextUser.id):'guest';
  if(scope===nextScope){
	  user=nextUser;offlineSession=offline;
  authView();if(engine){if(!offline)listen(nextUser,epoch);schedule(0);}return;}
  transition=true;authView();clearTimeout(timer);engine?.stop();
  if(savePromise)try{await savePromise;}catch{}
  while(persistenceBusy)await new Promise(resolve=>setTimeout(resolve,0));
  window.dispatchEvent(new Event('cijian-before-scope-change'));
  if(dirty)memoryDrafts.set(scope,{record:draft(),id:selectedId,base:currentRecord()});
  const oldChannel=channel;channel=null;if(oldChannel)client.removeChannel(oldChannel).catch(()=>{});
  const myEpoch=++epoch;scope=nextScope;user=nextUser;offlineSession=offline;syncing=false;lastError='';realtimeReady=false;engine=null;
  pendingSwitch=null;$('switch-notice').classList.add('hidden');$c('cloud-editor-notice').hidden=true;
  window.dispatchEvent(new CustomEvent('cijian-scope-changed',{detail:{scope}}));
  try{
   if(nextUser){
    if(!offline)try{localStorage.setItem('cijian-last-user:'+config.url,JSON.stringify({id:nextUser.id,email:nextUser.email}));}catch{}
    const active=new S.Engine({store,key:scope,user:nextUser.id,transport:transportFor(client,nextUser.id),notify:s=>renderState(s,{scope:nextScope,epoch:myEpoch})});engine=active;
    const state=await active.state();if(epoch!==myEpoch)return;records=S.visible(state);loadError=false;fill(null);renderConflicts(state);
    const pending=memoryDrafts.get(scope);if(pending){const known=records.find(r=>r.id===pending.id);const stale=known&&pending.base&&!S.equal(S.content(known),S.content(pending.base));fill({...pending.record,id:stale?null:known?.id||null,title:pending.record.title+(stale?'（復原副本）':'')});dirty=true;memoryDrafts.delete(scope);window.dispatchEvent(new Event('cijian-before-scope-change'));}
    if(!offline)listen(nextUser,myEpoch);
   }else{
    records=readGuest();loadError=false;fill(null);$c('cloud-conflicts').replaceChildren();setStatus('已登出，目前為本機模式。');
    const pending=memoryDrafts.get('guest');if(pending){fill({...pending.record,id:records.some(r=>r.id===pending.id)?pending.id:null});dirty=true;memoryDrafts.delete('guest');window.dispatchEvent(new Event('cijian-before-scope-change'));}
   }
  }catch(e){records=[];loadError=true;fill(null);setStatus('離線資料無法讀取，已停用寫入：'+recordError(e),'error');}
  finally{transition=false;authView();if(engine){await refresh();schedule(0);}}
 }
 function queueUser(next,offline=false){switchChain=switchChain.then(()=>switchUser(next,offline)).catch(e=>{transition=false;setStatus(recordError(e),'error');});return switchChain;}
 const api=window.TzuChienCloud={
  scopedKey,
  get context(){return current()},
  async commit(next,previous){
   if(transition)throw Error('正在切換帳號，請稍後再儲存。');
   const ctx=current(),active=engine;
   if(user&&!active)throw Error('離線資料庫尚未就緒，未覆寫任何作品。');
   const task=(async()=>{
    if(!active){localStorage.setItem(STORAGE_KEY,JSON.stringify(next));return next;}
    const saved=await active.local(next,previous);if(!same(ctx))throw Error('登入帳號已變更。');notifyTabs();schedule(50);return saved;
   })();savePromise=task;
   try{return await task;}finally{if(savePromise===task)savePromise=null;}
  },
  saved(){window.dispatchEvent(new Event('cijian-work-saved'));refresh();},
  get busy(){return transition;}
 };
 // 舊版程式也能使用此修正；相容識別碼不影響 TzuChien 對外名稱。
 window.CijianCloud=api;
 $c('cloud-copy-draft').onclick=()=>{
  const record=draft();record.title=(record.title||'未命名作品')+'（草稿副本）';fill({...record,id:null});dirty=true;goEditor();$('save-button').click();
 };
 $c('cloud-load-remote').onclick=async()=>{if(!confirm('確定捨棄目前尚未儲存的修改，載入最新雲端版本？'))return;dirty=false;await refresh();};
 function readConfig(){
  let stored=null;try{stored=JSON.parse(localStorage.getItem(configKey)||'null')}catch{}
  // 相容既有公開連線設定；保持 return 獨立一行，避免被註解遮蔽。
  const preset=window.TZUCHIEN_CLOUD_CONFIG||window.CIJIAN_CLOUD_CONFIG;
  if(stored?.url&&stored?.publishableKey)return stored;
  return preset?.url&&preset?.publishableKey?preset:null;
 }
 function validateConfig(value){
  const url=new URL(value.url);if(url.protocol!=='https:'||url.pathname!=='/'||url.search||url.hash)throw Error('Project URL 請填 https://專案.supabase.co，不要附加路徑。');
  if(!value.publishableKey.startsWith('sb_publishable_'))throw Error('請填 sb_publishable_ 開頭的公開金鑰，不可使用 Secret 或 service_role。');
  return {url:url.origin,publishableKey:value.publishableKey.trim()};
 }
 async function connect(value){
  const connectIntent=++authIntent;config=validateConfig(value);authView();
  const SDK=window.TzuChienSupabase||window.CijianSupabase;
  if(!SDK?.createClient)throw Error('缺少 Supabase SDK，請重新上傳 vendor 資料夾。');
  if(client){subscription?.unsubscribe();await client.removeAllChannels();client.auth.stopAutoRefresh();}
  client=SDK.createClient(config.url,config.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'cijian-auth-'+new URL(config.url).host}});
  $c('cloud-url').value=config.url;$c('cloud-key').value=config.publishableKey;
  const activeClient=client;
  const {data}=activeClient.auth.onAuthStateChange((event,session)=>{
   // Don't await Supabase requests inside this callback: auth lock may still be held.
   const intent=authIntent;
   setTimeout(()=>{if(intent!==authIntent||activeClient!==client)return;if(event==='INITIAL_SESSION'&&offlineSession&&!online()&&!session)return;if(event==='PASSWORD_RECOVERY')$c('cloud-password-reset').hidden=false;queueUser(session?.user||null);},0);
  });subscription=data.subscription;
  const {data:sessionData,error}=await activeClient.auth.getSession();if(activeClient!==client||connectIntent!==authIntent)return;if(error)throw error;await queueUser(sessionData.session?.user||null);
  if(!user)setStatus('雲端已設定，請登入；未登入作品維持本機模式。');
 }
 $c('cloud-connect').onclick=async()=>{
  try{if(user||transition)throw Error('請先登出再變更專案。');const value=validateConfig({url:$c('cloud-url').value.trim(),publishableKey:$c('cloud-key').value.trim()});localStorage.setItem(configKey,JSON.stringify(value));await connect(value);$c('cloud-settings').open=false;}
  catch(e){setStatus(recordError(e),'error');}
 };
 async function authAction(kind){
  const actionIntent=++authIntent,activeClient=client;
  const buttons=[$c('cloud-login'),$c('cloud-register'),$c('cloud-reset')];buttons.forEach(b=>b.disabled=true);
  try{
   if(!client)throw Error('請先填寫雲端連線設定。');if(!online())throw Error('首次登入、註冊及重設密碼需要網路。');
   const email=$c('cloud-email').value.trim(),password=$c('cloud-password').value;
   if(!email||!$c('cloud-email').checkValidity())throw Error('請填有效的電子郵件。');
   if(kind!=='reset'&&password.length<8)throw Error('密碼至少 8 個字元。');
   let result;
   const redirect=new URL('./',location.href).href;
   if(kind==='login')result=await client.auth.signInWithPassword({email,password});
   if(kind==='register')result=await client.auth.signUp({email,password,options:{emailRedirectTo:redirect}});
   if(kind==='reset')result=await client.auth.resetPasswordForEmail(email,{redirectTo:redirect});
   if(activeClient!==client||actionIntent!==authIntent)return;
   if(result.error)throw result.error;
   if(kind==='register')setStatus('註冊申請已送出，請檢查驗證信；驗證後回詞間登入。');
   if(kind==='reset')setStatus('若此帳號可重設密碼，將收到重設信。');
   if(kind==='login')await queueUser(result.data.user);
  }catch(e){setStatus(recordError(e),'error');}
  finally{$c('cloud-password').value='';buttons.forEach(b=>b.disabled=false);}
 }
 $c('cloud-auth-form').onsubmit=e=>{e.preventDefault();authAction('login')};$c('cloud-register').onclick=()=>authAction('register');$c('cloud-reset').onclick=()=>authAction('reset');
 $c('cloud-update-password').onclick=async()=>{try{const password=$c('cloud-new-password').value;if(password.length<8)throw Error('新密碼至少 8 個字元。');const {error}=await client.auth.updateUser({password});if(error)throw error;$c('cloud-password-reset').hidden=true;$c('cloud-new-password').value='';setStatus('密碼已更新。','success');}catch(e){setStatus(recordError(e),'error');}};
 $c('cloud-logout').onclick=async()=>{
  try{if(!client||transition)return;authIntent++;window.dispatchEvent(new Event('cijian-before-scope-change'));const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;$c('cloud-password-reset').hidden=true;await queueUser(null);}
  catch(e){setStatus('登出失敗：'+recordError(e),'error');}
 };
 $c('cloud-offline-open').onclick=()=>{const previous=rememberedUser();if(previous&&!online()){authIntent++;queueUser(previous,true);};};
 $c('cloud-sync').onclick=()=>{retry=1000;schedule(0)};
 $c('cloud-migrate').onclick=async()=>{
  const ctx=current(),active=engine;
  try{
   if(!active||transition||persistenceBusy)return;
   const guest=readGuest();if(!guest.length){setStatus('未登入的本機作品是空的。');return;}
   if(!confirm('將 '+guest.length+' 首未登入的本機作品複製到目前帳號並上傳雲端？相同 ID 會另存副本。原本的本機作品會保留。'))return;
   const state=await active.state(),previous=S.visible(state),ids=new Set(state.entries.map(e=>e.id));
   const copies=guest.map(r=>{const copy={...r};if(ids.has(copy.id)){copy.id=S.uid();copy.title+='（本機匯入副本）'}ids.add(copy.id);return copy});
   if(!same(ctx))return;await active.local([...previous,...copies],previous);if(!same(ctx))return;notifyTabs();await refresh();schedule(0);
  }catch(e){setStatus(recordError(e),'error');}
 };
 window.addEventListener('online',()=>{lastError='';authView();if(offlineSession){client?.auth.getSession().then(({data})=>{if(data.session?.user)queueUser(data.session.user);else refresh();}).catch(()=>refresh());}else schedule(0)});window.addEventListener('offline',()=>{authView();refresh();});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule(0)});
 window.addEventListener('focus',()=>schedule(0));
 // Reconcile missed events and transient channel errors while the app remains open.
 setInterval(()=>{if(!document.hidden&&online()&&engine)schedule(0)},60000);
 if(bus)bus.onmessage=e=>{if(e.data?.scope===scope){refresh();schedule(250)}};
 authView();
 try{const value=readConfig();if(value){$c('cloud-url').value=value.url;$c('cloud-key').value=value.publishableKey;connect(value).catch(e=>{setStatus(recordError(e),'error');authView();});}}
 catch(e){setStatus(recordError(e),'error');}
})();
