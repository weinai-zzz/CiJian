/* 詞間同步核心：IndexedDB 原子交易、版本條件更新、可重試補傳與衝突副本。
 * 獨立於畫面；transport 僅依賴 get/list/insert/update 四個介面。 */
(function(root){
 'use strict';
 const clone=value=>JSON.parse(JSON.stringify(value));
 function canonical(v){if(Array.isArray(v))return v.map(canonical);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));return v;}
 const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
 const uid=()=>root.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2);
 const blank=()=>({entries:[],lastSynced:null});
 const contentKeys=['title','kind','lyrics','ko','zh','tags','status','notes','song','artist','album','topic','source','prefs'];
 function content(record){const result={};for(const k of contentKeys){if(k==='prefs'){if(record[k]!==undefined)result[k]=record[k];}else result[k]=typeof record[k]==='string'?record[k]:k==='kind'?'自創歌詞':k==='status'?'草稿':'';}return result;}
 function toRow(record,user,id){return {user_id:user,id:id||record.id,content:content(record),first_written_at:record.first_written_at||null,created_at:record.created_at||null,updated_at:record.updated_at||null,revision_count:Number.isSafeInteger(record.revision_count)?record.revision_count:0,revision_history_complete:record.revision_history_complete===true,deleted_at:null};}
 function fromRow(row){if(!row||row.deleted_at)return null;const c=row.content;if(!c||typeof c.title!=='string'||typeof c.lyrics!=='string')throw Error('雲端作品格式不正確，已停止覆寫本機。');return {...c,id:row.id,first_written_at:row.first_written_at,created_at:row.created_at,updated_at:row.updated_at,revision_count:Number(row.revision_count)||0,revision_history_complete:row.revision_history_complete===true};}
 function matches(row,target){return target===null?(!row||!!row.deleted_at):!!row&&!row.deleted_at&&equal(row.content,content(target));}
 function visible(state){return state.entries.filter(e=>e.local).map(e=>clone(e.local));}
 class IDBStore{
  constructor(indexedDB){this.indexedDB=indexedDB;this.db=null;}
  async open(){if(this.db)return this.db;if(!this.opening)this.opening=new Promise((resolve,reject)=>{const request=this.indexedDB.open('cijian-sync-v1',1);request.onupgradeneeded=()=>request.result.createObjectStore('accounts');request.onsuccess=()=>{this.db=request.result;resolve(this.db)};request.onerror=()=>reject(request.error);request.onblocked=()=>reject(Error('請關閉其他舊版詞間分頁後重試。'));});return this.opening;}
  async change(key,fn){const db=await this.open();return new Promise((resolve,reject)=>{const tx=db.transaction('accounts','readwrite'),store=tx.objectStore('accounts');let result,state;const request=store.get(key);request.onsuccess=()=>{try{state=request.result||blank();result=fn(state);store.put(state,key);}catch(e){result=e;tx.abort();}};tx.oncomplete=()=>resolve({state:clone(state),result});tx.onabort=()=>reject(result instanceof Error?result:tx.error||Error('本機資料寫入失敗'));tx.onerror=()=>{};});}
  async read(key){const db=await this.open();return new Promise((resolve,reject)=>{const tx=db.transaction('accounts','readonly'),request=tx.objectStore('accounts').get(key);request.onsuccess=()=>resolve(clone(request.result||blank()));request.onerror=()=>reject(request.error);});}
 }
 class Engine{
  constructor({store,key,user,transport,notify=()=>{}}){Object.assign(this,{store,key,user,transport,notify});this.stopped=false;this.running=null;}
  async state(){return this.store.read(this.key);}
  async emit(){if(!this.stopped)this.notify(await this.state());}
  stop(){this.stopped=true;}
  async local(next,previous){
   if(this.stopped)throw Error('登入帳號已變更，請重新開啟作品。');
   const oldMap=new Map(previous.map(r=>[r.id,r])),nextMap=new Map(next.map(r=>[r.id,r]));
   const changes=[...new Set([...oldMap.keys(),...nextMap.keys()])].filter(id=>!equal(oldMap.get(id)||null,nextMap.get(id)||null));
   const {state}=await this.store.change(this.key,s=>{
    for(const id of changes){
     let e=s.entries.find(e=>e.id===id);const old=oldMap.get(id)||null,target=nextMap.get(id)||null;
     if(Boolean(e?.local)!==Boolean(old)||(old&&e?.local&&!equal(content(e.local),content(old))))throw Error('作品已在另一分頁或雲端更新，請先將目前草稿另存副本。');
     if(!e){e={id,local:null,base:null,pending:null,flight:null,conflict:null};s.entries.push(e);}
     e.local=clone(target);e.pending={opId:uid(),target:clone(target)};
    }
   });
   return visible(state);
  }
  async reconcile(rows){
   await this.store.change(this.key,s=>{
    for(const row of rows){
     if(row.user_id!==this.user)throw Error('雲端資料擁有者不符');
     let e=s.entries.find(e=>e.id===row.id);
     if(!e){s.entries.push({id:row.id,local:fromRow(row),base:row,pending:null,flight:null,conflict:null});continue;}
     if(e.pending||e.flight||e.conflict)continue;
     if(!e.base||Number(row.version)>=Number(e.base.version)){e.base=clone(row);e.local=fromRow(row);}
    }
    // Absence may indicate revoked read access or a moving pagination window.
    // Only explicit tombstones remove cached works; never erase from an empty SELECT.
   });
  }
  async acknowledge(id,flight,row){
   await this.store.change(this.key,s=>{const e=s.entries.find(e=>e.id===id);if(!e||e.flight?.opId!==flight.opId)return;e.base=clone(row);e.flight=null;if(e.pending?.opId===flight.opId){e.pending=null;e.local=fromRow(row);}if(!e.local&&!e.pending&&!e.base)s.entries=s.entries.filter(x=>x!==e);});
  }
  async conflict(id,flight,remote){
   await this.store.change(this.key,s=>{const e=s.entries.find(e=>e.id===id);if(e?.flight?.opId===flight.opId){e.conflict={remote:clone(remote),time:new Date().toISOString()};e.flight=null;}});
  }
  async sendOne(){
   const {result:claimed}=await this.store.change(this.key,s=>{
    const e=s.entries.find(e=>(e.flight||e.pending)&&!e.conflict);if(!e)return null;
    if(!e.flight)e.flight={...clone(e.pending),base:clone(e.base)};
    return {id:e.id,flight:clone(e.flight)};
   });
   if(!claimed)return false;
   if(this.stopped)return false;
   const {id,flight}=claimed;
   const remote=await this.transport.get(id);
   if(this.stopped)return false;
   if(matches(remote,flight.target)){await this.acknowledge(id,flight,remote);return true;}
   const compatible=flight.base?remote&&Number(remote.version)===Number(flight.base.version):!remote;
   if(!compatible){await this.conflict(id,flight,remote);return true;}
   let saved;
   try{
    if(!remote){saved=await this.transport.insert(toRow(flight.target,this.user,id));}
    else {
     const patch=flight.target?{content:content(flight.target),deleted_at:null}:{deleted_at:new Date().toISOString()};
     saved=await this.transport.update(id,remote.version,patch);
    }
   }catch(error){
    // A unique violation may be another tab's successful insert, or a lost response.
    if(error.code!=='23505')throw error;
    const latest=await this.transport.get(id);
    if(matches(latest,flight.target))await this.acknowledge(id,flight,latest);else await this.conflict(id,flight,latest);
    return true;
   }
   if(this.stopped)return false;
   if(saved)await this.acknowledge(id,flight,saved);
   else {const latest=await this.transport.get(id);if(matches(latest,flight.target))await this.acknowledge(id,flight,latest);else await this.conflict(id,flight,latest);}
   return true;
  }
  async sync(){
   if(this.stopped)return;if(this.running)return this.running;
   this.running=(async()=>{
    const run=async()=>{
     if(this.stopped)return;
     const rows=await this.transport.list();if(this.stopped)return;await this.reconcile(rows);await this.emit();
     let rounds=0;while(!this.stopped&&await this.sendOne()){await this.emit();if(++rounds>500)break;}
     if(!this.stopped){await this.store.change(this.key,s=>{s.lastSynced=new Date().toISOString()});await this.emit();}
    };
    if(root.navigator?.locks)await root.navigator.locks.request('cijian-sync:'+this.key,run);else await run();
   })();
   try{await this.running;}finally{this.running=null;}
  }
  async resolve(id,keepBoth){
   await this.store.change(this.key,s=>{
    const e=s.entries.find(e=>e.id===id);if(!e?.conflict)return;
    if(keepBoth&&e.local){const record={...clone(e.local),id:uid(),title:e.local.title+'（衝突副本）'};s.entries.push({id:record.id,local:record,base:null,pending:{opId:uid(),target:record},flight:null,conflict:null});}
    e.base=clone(e.conflict.remote);e.local=fromRow(e.base);e.pending=null;e.flight=null;e.conflict=null;
   });await this.emit();
  }
 }
 root.TzuChienSync={IDBStore,Engine,visible,fromRow,toRow,content,equal,uid};
 if(typeof module!=='undefined')module.exports=root.TzuChienSync;
})(typeof window!=='undefined'?window:globalThis);
