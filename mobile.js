/* PWA 安裝、離線狀態、草稿救援與行動版互動。沿用 script.js 的資料模型。 */
'use strict';
(() => {
  const mobile = matchMedia('(max-width:800px)');

const workspace = document.querySelector('.workspace');
const footer = workspace.querySelector('.editor-footer');

const footerHome = document.createComment(
    'desktop editor footer'
);

footer.before(footerHome);

function layoutEditorFooter() {
    if (mobile.matches) {
        workspace.appendChild(footer);
    } else {
        footerHome.after(footer);
    }
}

if (mobile.addEventListener) {
    mobile.addEventListener('change', layoutEditorFooter);
} else {
    mobile.addListener(layoutEditorFooter);
}

layoutEditorFooter();


  // Preserve the editor-collapse feature without hiding the initial writing surface.
  setEditorExpanded(true);
  const originalSetExpanded=setEditorExpanded;
  setEditorExpanded=function(expanded){originalSetExpanded(expanded);document.body.classList.toggle('editor-closed',!expanded);};
  $('editor-toggle').onclick=()=>setEditorExpanded($('editor-toggle').getAttribute('aria-expanded')!=='true');

  // Local recovery snapshot: never overwrite the saved work until the user presses Save.
  let DRAFT_KEY='cijian_recovery_v1';let recovery=null,timer;
  try{recovery=JSON.parse(localStorage.getItem(DRAFT_KEY)||'null');}catch{}
  if(recovery?.record&&validRecord({...recovery.record,id:recovery.id||'draft'}))$('recovery-notice').hidden=false;
  function checkpoint(){
    if(!dirty)return true;
    // Do not replace an older recovery draft until its recovery decision is made.
    if(!$('recovery-notice').hidden){message('請先恢復或捨棄上次的暫存草稿。','error');return false;}
    try{localStorage.setItem(DRAFT_KEY,JSON.stringify({id:selectedId,savedAt:new Date().toISOString(),record:draft(),base:currentRecord()||null}));return true;}
    catch{message('暫存失敗，請儲存作品或匯出備份後再離開。','error');return false;}
  }
  function clearRecovery(){try{localStorage.removeItem(DRAFT_KEY);}catch{}recovery=null;$('recovery-notice').hidden=true;}
  $('recover-draft').onclick=()=>{
    if(dirty&&!confirm('恢復上次暫存將取代目前未儲存的內容，確定嗎？'))return;
    const r=normalize(recovery.record);const old=records.find(x=>x.id===recovery.id);
    const stale=old&&recovery.base&&window.TzuChienSync&&!window.TzuChienSync.equal(window.TzuChienSync.content(old),window.TzuChienSync.content(recovery.base));
    fill({...r,id:stale?null:old?.id||null,title:r.title+(stale?'（復原副本）':'')});dirty=true;$('recovery-notice').hidden=true;goEditor();checkpoint();message('已恢復暫存草稿，請按儲存作品。');
  };
  $('discard-draft').onclick=()=>{if(confirm('確定捨棄上次的暫存草稿？'))clearRecovery();};
  window.addEventListener('cijian-work-deleted',e=>{
    let snapshot;try{snapshot=JSON.parse(localStorage.getItem(DRAFT_KEY)||'null');}catch{}
    if(recovery?.id===e.detail.id||snapshot?.id===e.detail.id)clearRecovery();
  });
  // Hook every dirty-setting path, including programmatic section insertion and preferences.
  const originalChanged=changed,originalPref=prefChanged,originalFill=fill;
  changed=function(){originalChanged();clearTimeout(timer);timer=setTimeout(checkpoint,350);};
  function queueCheckpoint(){if(!dirty)return;clearTimeout(timer);timer=setTimeout(checkpoint,350);}
  document.querySelector('.editor-shell').addEventListener('input',queueCheckpoint);
  document.querySelector('.editor-shell').addEventListener('change',queueCheckpoint);
  prefChanged=function(){originalPref();checkpoint();};
  fill=function(...args){originalFill(...args);if($('recovery-notice').hidden)clearRecovery();};
  function savedRecovery(){if(!dirty&&$('recovery-notice').hidden)clearRecovery();}
  $('save-button').addEventListener('click',savedRecovery);
  window.addEventListener('cijian-work-saved',savedRecovery);
  window.addEventListener('cijian-before-scope-change',()=>{clearTimeout(timer);checkpoint();});
  window.addEventListener('cijian-scope-changed',()=>{
    clearTimeout(timer);DRAFT_KEY=window.TzuChienCloud.scopedKey('cijian_recovery_v1');recovery=null;
    try{recovery=JSON.parse(localStorage.getItem(DRAFT_KEY)||'null');}catch{}
    $('recovery-notice').hidden=!(recovery?.record&&validRecord({...recovery.record,id:recovery.id||'draft'}));
    BACKUP_KEY=window.TzuChienCloud.scopedKey('cijian_backup_settings_v1');
    backupSettings={enabled:false,last:null,mode:'download'};backupFolder=null;
    try{Object.assign(backupSettings,JSON.parse(localStorage.getItem(BACKUP_KEY)||'{}'));}catch{}
    renderBackup();
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint();else checkUpdates();});
  window.addEventListener('pagehide',checkpoint);

  // 手機可視區域與鍵盤高度控制
const viewport = window.visualViewport;
let fullHeight = window.innerHeight;

function adaptViewport() {
    const v = viewport;

    const editable = /^(INPUT|TEXTAREA|SELECT)$/.test(
        document.activeElement?.tagName || ''
    );

    if (!editable) {
        fullHeight = window.innerHeight;
    }

    const reduced = v ? fullHeight - v.height : 0;

    const keyboard =
        editable &&
        reduced > 120 &&
        (v?.scale || 1) < 1.1;

    const inset = keyboard && v
        ? Math.max(0, window.innerHeight - v.height - v.offsetTop)
        : 0;

    document.documentElement.style.setProperty(
        '--keyboard-inset',
        inset + 'px'
    );

    // 只有鍵盤開啟時才縮小可視高度
    document.documentElement.style.setProperty(
        '--visible-height',
        keyboard && v ? v.height + 'px' : '100dvh'
    );

    document.body.classList.toggle(
        'keyboard-open',
        keyboard
    );
}

viewport?.addEventListener('resize', adaptViewport);
viewport?.addEventListener('scroll', adaptViewport);

window.addEventListener('resize', adaptViewport);
document.addEventListener('focusin', adaptViewport);
document.addEventListener('focusout', () =>
    setTimeout(adaptViewport, 150)
);

adaptViewport();

  // 依照目前頁面調整 PWA 主題背景
function themeMeta() {

    const dark =
        document.documentElement.dataset.theme === 'dark';

    const editing =
        mobile.matches &&
        document.body.classList.contains('mobile-detail-open') &&
        !document.body.classList.contains('editor-closed');

    const styles = getComputedStyle(document.documentElement);

    const color = styles.getPropertyValue(
        editing ? '--paper' : '--bg'
    ).trim();

    $('theme-color').content =
        color || (dark ? '#18221e' : '#f6f7f3');
}

// 監聽深淺色模式
new MutationObserver(themeMeta).observe(
    document.documentElement,
    {
        attributes: true,
        attributeFilter: ['data-theme']
    }
);

// 監聽手機頁面切換
new MutationObserver(themeMeta).observe(
    document.body,
    {
        attributes: true,
        attributeFilter: ['class']
    }
);

window.addEventListener('resize', themeMeta);

themeMeta();
  requestAnimationFrame(()=>$('launch-screen').classList.add('ready'));
  function networkState(){$('connection-state').textContent=navigator.onLine?'● 網路已連線（作品仍儲存在本機）':'○ 目前離線，可繼續創作及儲存';$('connection-state').classList.toggle('offline',!navigator.onLine);$('network-badge').textContent=navigator.onLine?'● 連線':'○ 離線';$('network-badge').classList.toggle('offline',!navigator.onLine);}
  window.addEventListener('online',()=>{networkState();checkUpdates();});window.addEventListener('offline',networkState);networkState();

  // Installation uses browser capability detection; iOS provides manual home-screen instructions.
  let installPrompt=null;
  const standalone=()=>matchMedia('(display-mode:standalone)').matches||navigator.standalone===true;
  const apple=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  function installationState(){if(standalone()){$('install-button').textContent='已加入主畫面';$('install-button').disabled=true;}}
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install-button').textContent='安裝詞間 App';});
  window.addEventListener('appinstalled',()=>{installPrompt=null;installationState();});installationState();
  $('install-button').onclick=async()=>{
    if(installPrompt){await installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;return;}
    $('install-help').hidden=false;
    $('install-help').textContent=apple?'請用 Safari 開啟網址 → 分享 → 加入主畫面（若有「作為網頁 App 開啟」，請開啟）。':'請從瀏覽器選單選擇「安裝應用程式」或「加入主畫面」。若尚未出現，請先連線開啟 HTTPS 網址，再稍後重試。';
  };

  // Native file share is invoked directly from a tap; download remains available everywhere.
  $('share-backup').onclick=async()=>{
    const file=new File([backupJSON()],'詞間_備份_'+new Date().toISOString().slice(0,10)+'.json',{type:'application/json'});
    if(navigator.canShare?.({files:[file]})){
      try{await navigator.share({files:[file],title:'詞間 JSON 備份'});message('分享已完成；請確認檔案已存妥後記錄備份時間。');}
      catch(e){if(e.name!=='AbortError'){downloadBackup();message('此環境無法分享檔案，已改用下載。');}}
    }else downloadBackup();
  };
  $('confirm-backup').onclick=confirmDownload;
  if(!window.showDirectoryPicker){$('choose-folder').textContent='此瀏覽器不支援指定資料夾';$('backup-mode').textContent='手機請使用 JSON 下載或分享備份';}

  let registration=null,reloading=false;
  async function checkUpdates(){if(registration&&navigator.onLine)try{await registration.update();}catch{}}
  function announceUpdate(){$('update-notice').hidden=false;}
  $('update-button').onclick=()=>{
    if(!checkpoint())return;
    reloading=true;
    if(registration?.waiting)registration.waiting.postMessage({type:'SKIP_WAITING'});
    else location.reload();
  };
  if('serviceWorker' in navigator&&window.isSecureContext&&location.protocol!=='file:'){
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if(reloading){dirty=false;location.reload();}else if(registration?.active)announceUpdate();
    });
    navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(async reg=>{
      registration=reg;
      if(reg.waiting)announceUpdate();
      reg.addEventListener('updatefound',()=>{const worker=reg.installing;worker?.addEventListener('statechange',()=>{if(worker.state==='installed'&&navigator.serviceWorker.controller)announceUpdate();});});
      await navigator.serviceWorker.ready;
      $('offline-state').textContent='✓ 離線功能已就緒，可在斷網時重新開啟';
    }).catch(()=>{$('offline-state').textContent='離線準備失敗，請連線重新整理；作品仍可本機儲存。';});
    // First activation is not an update; do not show a spurious banner.
    const hadController=!!navigator.serviceWorker.controller;
    if(!hadController)navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!reloading&&!registration?.waiting)$('update-notice').hidden=true;},{once:true});
  }else $('offline-state').textContent='請透過 HTTPS 網址開啟以啟用安裝及離線功能。';
})();

/* BEGIN TEMP VIEWPORT DEBUG */
(() => {
    const mq = matchMedia('(max-width:800px)');

    // 建立偵錯面板
    const panel = document.createElement('details');

    panel.style.cssText = `
        position: fixed;
        top: calc(env(safe-area-inset-top, 0px) + 4px);
        right: 8px;
        z-index: 9999;
        max-width: calc(100vw - 16px);
        background: #101713;
        color: #d9fbe2;
        border: 1px solid #719581;
        border-radius: 8px;
        padding: 6px 10px;
        font: 11px monospace;
    `;

    const summary = document.createElement('summary');
    summary.textContent = '視窗偵錯';

    const output = document.createElement('pre');

    output.style.cssText = `
        margin: 6px 0;
        white-space: pre-wrap;
        max-height: 45vh;
        overflow: auto;
        line-height: 1.35;
    `;

    panel.append(summary, output);
    document.body.append(panel);

    // 測量動態視窗高度與安全區域
    const probe = document.createElement('div');

    probe.style.cssText = `
        position: fixed;
        visibility: hidden;
        pointer-events: none;
        height: 100dvh;
        width: 0;
        padding-top: env(safe-area-inset-top, 0px);
        padding-bottom: env(safe-area-inset-bottom, 0px);
        box-sizing: border-box;
    `;

    document.body.append(probe);

    const n = x =>
        Number.isFinite(x) ? x.toFixed(1) : 'N/A';

    const rect = s =>
        document.querySelector(s)?.getBoundingClientRect();

    // 更新偵錯數值
    function update() {

        panel.hidden =
            !mq.matches ||
            !document.body.classList.contains('mobile-detail-open');

        if (panel.hidden) return;

        const v = window.visualViewport;

        const a = rect('.app');
        const w = rect('.workspace');
        const f = rect('.editor-footer');
        const s = rect('.workspace-scroll');

        const p = getComputedStyle(probe);

        const footer =
            document.querySelector('.editor-footer');

        const fs = footer
            ? getComputedStyle(footer)
            : null;

        const vb = v
            ? v.height + v.offsetTop
            : innerHeight;

        output.textContent = [
            'DEBUG 16 | CSS px',
            'DPR: ' + devicePixelRatio,

            'screen.height: ' + n(screen.height),
            'innerHeight: ' + n(innerHeight),

            'clientHeight: ' +
                n(document.documentElement.clientHeight),

            '100dvh: ' +
                n(probe.getBoundingClientRect().height),

            'visual.height: ' + n(v?.height),
            'visual.offsetTop: ' + n(v?.offsetTop),
            'visual.scale: ' + n(v?.scale),

            'safe top / bottom: ' +
                p.paddingTop + ' / ' + p.paddingBottom,

            '--visible-height: ' +
                getComputedStyle(document.documentElement)
                .getPropertyValue('--visible-height').trim(),

            'app H / bottom: ' +
                n(a?.height) + ' / ' + n(a?.bottom),

            'workspace H / bottom: ' +
                n(w?.height) + ' / ' + n(w?.bottom),

            'scroll H / bottom: ' +
                n(s?.height) + ' / ' + n(s?.bottom),

            'footer H / bottom: ' +
                n(f?.height) + ' / ' + n(f?.bottom),

            'footer padding-bottom: ' +
                (fs?.paddingBottom || 'N/A'),

            'gap inner-footer: ' +
                n(innerHeight - f?.bottom),

            'gap visual-footer: ' +
                n(vb - f?.bottom),

            'gap app-footer: ' +
                n(a?.bottom - f?.bottom),

            'gap workspace-footer: ' +
                n(w?.bottom - f?.bottom),

            'keyboard: ' +
                document.body.classList.contains('keyboard-open'),

            'standalone: ' +
                (
                    matchMedia('(display-mode:standalone)').matches ||
                    navigator.standalone === true
                )

        ].join('\n');
    }

    // 避免短時間內重複更新
    let frame = 0;

    function schedule() {
        if (!frame) {
            frame = requestAnimationFrame(() => {
                frame = 0;
                update();
            });
        }
    }

    // 監聽視窗與鍵盤變化
    window.addEventListener('resize', schedule);

    window.visualViewport?.addEventListener(
        'resize', schedule
    );

    window.visualViewport?.addEventListener(
        'scroll', schedule
    );

    document.addEventListener('focusin', schedule);
    document.addEventListener('focusout', schedule);

    panel.addEventListener('toggle', schedule);

    // 監聽頁面切換
    new MutationObserver(schedule).observe(
        document.body,
        {
            attributes: true,
            attributeFilter: ['class']
        }
    );

    // 監聽各容器的高度變化
    if (window.ResizeObserver) {

        const ro = new ResizeObserver(schedule);

        for (const sel of [
            '.app',
            '.workspace',
            '.workspace-scroll',
            '.editor-footer'
        ]) {
            const el = document.querySelector(sel);

            if (el) ro.observe(el);
        }
    }

    update();

})();
/* END TEMP VIEWPORT DEBUG */
