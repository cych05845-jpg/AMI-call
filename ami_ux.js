/* 急重症啟動平台 v2.7.1 操作穩定性修正（ami_ux.js）
 * 1. 急救紀錄連點兩種藥：改為排隊依序送出，不再丟掉第二筆（1.5 秒內同一顆重複點才忽略）
 * 2. 不在「任務」頁也會有新案件提醒；導管室工作站有新啟動案件會嗶聲＋震動
 * 3. 登出（或換人登入）時清除本機的病歷號、Barcode、姓名
 * 4. 每 5 秒自動更新不再清掉尚未送出的輸入（預計到院、床號、自由紀錄、ICU 床位、導管結果…）
 * 5. EMT 畫面自動更新不再跳回最上面
 * 6. 送出通報超過 15 秒提示改打電話；所有連線 60 秒逾時
 * 7. 修改時間跨午夜：自動取最接近原紀錄的日期（23:58 → 00:05 會存成隔天）
 * 8. ECPR 0/4 送出前要再確認
 * 9. 結案轉歸改為必選（不再預設「送心導管室」）
 * v2.7.1：保留輸入只限同一案件（換病人不帶入前一位資料）；慢回應不會蓋掉目前案件；
 *         送出失敗不誤顯示已記錄；不關掉正在填的視窗；清除殘留提示；登入過快時提醒仍生效
 * 移除 index.html 中載入本檔的那一行即回到 v2.6
 */
(function () {
  try {
    const $ = id => document.getElementById(id);
    const css = s => (window.CSS && CSS.escape) ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&');

    // ── 6. API 逾時（60 秒），其餘同 v2.5（全 POST、登入逾時處理）
    window.api = async function (action, data) {
      const body = JSON.stringify(Object.assign({ action: action, token: TOKEN }, data || {}));
      const ctl = window.AbortController ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), 60000) : null;
      try {
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body, signal: ctl ? ctl.signal : undefined });
        const j = await r.json();
        if (j && j.relogin && TOKEN) { toast('登入逾時，請重新登入', 'err'); logout(); }
        return j || { success: false, message: '沒有回應' };
      } catch (e) {
        return { success: false, message: (e && e.name === 'AbortError') ? '連線逾時（超過 60 秒）' : '連線失敗：' + e.message };
      } finally { if (timer) clearTimeout(timer); }
    };

    // ── 4. 自動更新保留使用者尚未送出的輸入
    function snap(root) {
      const out = [];
      if (!root) return out;
      root.querySelectorAll('input,select,textarea').forEach(el => {
        if (el.type === 'radio' || el.type === 'checkbox') {
          if (el.checked !== el.defaultChecked) {
            const sel = el.id ? '#' + css(el.id) : (el.name ? 'input[name="' + css(el.name) + '"][value="' + css(el.value) + '"]' : null);
            if (sel) out.push({ sel: sel, checked: el.checked });
          }
          return;
        }
        if (!el.id || el.readOnly) return;
        if (el.tagName === 'SELECT') {
          let d = [...el.options].findIndex(o => o.defaultSelected); if (d < 0) d = 0;
          if (el.selectedIndex !== d) out.push({ sel: '#' + css(el.id), value: el.value });
          return;
        }
        if (el.value !== el.defaultValue) out.push({ sel: '#' + css(el.id), value: el.value });
      });
      return out;
    }
    function restore(root, list) {
      if (!root) return;
      list.forEach(x => {
        const el = root.querySelector(x.sel); if (!el || el.disabled) return;
        if ('checked' in x && (el.type === 'radio' || el.type === 'checkbox')) el.checked = x.checked;
        else if ('value' in x) el.value = x.value;
      });
    }
    // 只在「同一個案件」重畫時保留；換案件一律用新案件的資料
    function keep(fnName, rootIds, keyFn) {
      const o = window[fnName]; if (typeof o !== 'function') return;
      window[fnName] = function () {
        const k = String(keyFn() || ''), roots = rootIds.map($), y = window.scrollY;
        const saved = roots.map(r => (r && r.dataset.uxk === k) ? snap(r) : []);
        const ret = o.apply(this, arguments);
        const k2 = String(keyFn() || '');
        roots.forEach((r, i) => { if (!r) return; if (k2 === k) restore(r, saved[i]); r.dataset.uxk = k2; });
        if (k2 === k && Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y);
        return ret;
      };
    }
    keep('renderPanel', ['panelBody'], () => pc && pc.CaseID);
    keep('renderTask', ['taskDetail', 'taskList'], () => selId || 'list');
    keep('renderCath', ['cathBody'], () => 'cath');
    keep('renderEMT', ['emtSent'], () => emt.caseId);

    // 慢回應不蓋掉目前案件：回來的資料不是現在開著的案件就丟掉
    window.loadPanel = async function () {
      const want = selId; if (!want) return;
      const r = await api('getCase', { caseId: want, withRecords: true });
      if (want !== selId || page !== 'pagePanel') return;
      if (!r.success) { toast(r.message, 'err'); return; }
      if (!r.case || r.case.CaseID !== want) return;
      pc = r.case; renderPanel();
    };

    // 視窗代號：只關掉送出當下那個視窗，不關掉之後才打開、正在填的視窗
    let mgen = 0; const modal0 = window.modal;
    if (typeof modal0 === 'function') window.modal = function () { mgen++; return modal0.apply(this, arguments); };

    // ── 5. EMT 畫面：只有切換類型時才捲到最上面
    const emtMod0 = window.emtMod; let lastMod;
    if (typeof emtMod0 === 'function') window.emtMod = function (m) {
      const y = window.scrollY, same = (m === lastMod); lastMod = m;
      emtMod0(m);
      if (same) window.scrollTo(0, y);
    };

    // ── 1. 急救紀錄：排隊依序送出
    let q = Promise.resolve(); const recent = {}, inflight = {};
    window.pAct = function (action, data, msg) {
      const id = pc && pc.CaseID; if (!id) return Promise.resolve(false);
      if (selId && id !== selId) { toast('案件切換中，請稍候再點', 'err'); return Promise.resolve(false); }
      const key = action + '|' + id + '|' + JSON.stringify(data || {}), gen = mgen;
      if (action === 'recAdd') {
        if (inflight[key]) { toast('送出中，請稍候', 'ok'); return Promise.resolve(false); }
        if (recent[key] && Date.now() - recent[key] < 1500) { toast('剛剛已記錄，避免重複點擊', 'ok'); return Promise.resolve(false); }
      }
      inflight[key] = true;
      const run = async () => {
        try {
          const r = await api(action, Object.assign({ caseId: id }, data));
          if (!r.success) { toast((r.message || '送出失敗') + '（未記錄，請再點一次）', 'err'); return false; }
          recent[key] = Date.now();
          if (!pc || pc.CaseID !== id) { if (msg) toast(msg + '（' + id + '）', 'ok'); return true; }
          if (r.case && !r.case.records) { r.case.records = pc.records; r.case.calls = r.case.calls || pc.calls; }
          if (r.case && r.case.CaseID === id) pc = r.case;
          if (gen === mgen) closeModal();
          if (msg) toast(msg, 'ok'); renderPanel(); return true;
        } catch (e) { toast('送出失敗：' + e.message + '（未記錄）', 'err'); return false; }
        finally { delete inflight[key]; }
      };
      const p = q.then(run, run); q = p.catch(() => {}); return p;
    };

    // ── 3. 登出／換人：清除本機病歷號等
    function wipePhi() {
      try { Object.keys(PHI).forEach(k => delete PHI[k]); } catch (e) {}
      try { pc = null; selId = null; cases = []; } catch (e) {}
      ['panelBody', 'taskDetail', 'cathBody'].forEach(i => { const el = $(i); if (el) el.innerHTML = ''; });
    }
    const clearMsgs = () => { try { ssoMsg(''); } catch (e) {} document.querySelectorAll('.ux-box').forEach(b => b.remove()); };
    const logout0 = window.logout;
    if (typeof logout0 === 'function') window.logout = function () { wipePhi(); clearMsgs(); return logout0.apply(this, arguments); };
    const start0 = window.startApp; let lastUser = null;
    if (typeof start0 === 'function') window.startApp = function () {
      if (CU && lastUser && lastUser !== CU.username) wipePhi();
      if (CU) lastUser = CU.username;
      clearMsgs();
      const ret = start0.apply(this, arguments);
      if (CU && CU.role === 'cath') toast('請點一下畫面，啟用新案件提示音', 'ok');
      return ret;
    };

    // ── 2. 新案件提醒：任何頁面都會檢查
    document.addEventListener('pointerdown', () => {
      try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) {}
    }, { passive: true });
    const alarm = (msg) => { beep(); setTimeout(beep, 900); toast(msg, 'err'); try { navigator.vibrate && navigator.vibrate([300, 150, 300, 150, 300]); } catch (e) {} };
    let cathSeen = null;
    function cathCheck(list) {
      const now = new Set(list.filter(c => (c.module || 'AMI') === 'AMI' && c.cvDecision === 'activate' && c.status === 'activated').map(c => c.CaseID));
      if (cathSeen) { const fresh = [...now].filter(k => !cathSeen.has(k)); if (fresh.length) alarm('🫀 導管室啟動：' + fresh[0]); }
      cathSeen = now;
    }
    const loadCath0 = window.loadCath;
    if (typeof loadCath0 === 'function') window.loadCath = async function () {
      const ret = await loadCath0.apply(this, arguments);
      try { cathCheck(cathCases); } catch (e) {}
      return ret;
    };
    const poll0 = window.poll;
    if (typeof poll0 === 'function') window.poll = async function () {
      await poll0.apply(this, arguments);
      if (!TOKEN || !CU || document.hidden) return;
      const watch = ['np', 'cv', 'dr', 'ern', 'tech', 'tech2', 'nurse'];
      if (watch.includes(CU.role) && page !== 'pageTask') {
        const r = await api('getCases', { scope: 'active' });
        if (r.success) { cases = r.cases; checkNew(); }
      }
      if (CU.role === 'cath' && page !== 'pageCath') {
        const r = await api('getCases', { scope: 'recent', days: 2 });
        if (r.success) cathCheck(r.cases);
      }
    };

    // ── 6. 送出通報逾時提示
    function slowBox(btnId) {
      const b = $(btnId); let box = null, shown = false;
      const make = (cls, html) => {
        if (!b) return;
        document.querySelectorAll('.ux-box').forEach(x => { if (x !== box) x.remove(); });
        if (!box) { box = document.createElement('div'); b.insertAdjacentElement('afterend', box); }
        box.className = 'alert ux-box ' + cls; box.style.marginTop = '12px'; box.innerHTML = html;
      };
      return {
        show() { shown = true; make('al-yellow', '<span>⏳</span><div><b>網路較慢，超過 15 秒還沒送出</b><br>請<b>直接打電話通知急診</b>，不要重複按送出；若稍後送達，畫面會自動顯示案件碼。</div>'); if (b) b.innerHTML = '<span class="spin"></span> 仍在送出…'; },
        done(ok) {
          if (ok) { if (box) box.remove(); return; }
          make('al-red', '<span>📞</span><div><b>送出失敗</b><br>請<b>直接打電話通知急診</b>；網路恢復後可再按一次送出。</div>');
        }
      };
    }
    function guard(fnName, btnId) {
      const o = window[fnName]; if (typeof o !== 'function') return;
      window[fnName] = async function () {
        const before = emt.caseId, box = slowBox(btnId), t = setTimeout(() => box.show(), 15000);
        try { return await o.apply(this, arguments); }
        finally { clearTimeout(t); box.done(!!emt.caseId && emt.caseId !== before); }
      };
    }
    guard('emtSubmit', 'emtSubmit');
    guard('emtSubmitEcpr', 'emtSubmit2');
    const reset0 = window.emtReset;
    if (typeof reset0 === 'function') window.emtReset = function () { document.querySelectorAll('.ux-box').forEach(b => b.remove()); return reset0.apply(this, arguments); };

    // ── 8. ECPR 0/4
    const ecprCheck0 = window.ecprCheck;
    if (typeof ecprCheck0 === 'function') window.ecprCheck = function () {
      const ret = ecprCheck0.apply(this, arguments);
      const el = $('ecprVerdict');
      if (el && emt.crit.size === 0 && emt.excl.size === 0)
        el.innerHTML = '<div class="alert al-red" style="margin-top:14px"><span>⚠️</span><div><b>尚未勾選任何符合條件（0/4）</b><br>請確認條件；仍要通報時，送出前會再確認一次</div></div>';
      return ret;
    };
    const ecprSend0 = window.emtSubmitEcpr;
    window.emtSubmitEcpr = function () {
      if (emt.crit.size === 0) {
        confirmBox('0/4：沒有符合任何 ECPR 條件', '確定仍要通報 ECPR？若不確定，建議改走一般 OHCA 流程，或直接打電話給急診。', () => { closeModal(); ecprSend0(); });
        return;
      }
      return ecprSend0.apply(this, arguments);
    };

    // ── 7. 修改時間跨午夜
    function nearest(base, H, M) {
      const b = new Date(base || Date.now()); let best = null;
      [-1, 0, 1].forEach(d => {
        const t = new Date(b); t.setDate(t.getDate() + d); t.setHours(H, M, 0, 0);
        if (t.getTime() > Date.now() + 60000) return;
        if (!best || Math.abs(t - b) < Math.abs(best - b)) best = t;
      });
      if (!best) { best = new Date(b); best.setHours(H, M, 0, 0); }
      return best;
    }
    window.recTimeOk = function (id) {
      const r = (pc.records || []).find(x => x.id === id), v = val('rtT'); if (!v || !r) return;
      const [H, M] = v.split(':').map(Number), t = nearest(r.t, H, M);
      pAct('recTime', { id: id, t: t.toISOString() }, '已修改時間：' + dt(t));
    };
    window.cathEditOk = function (id, k) {
      const v = val('ceT'); if (!v) return;
      const c = cathCases.find(x => x.CaseID === id), base = c ? cm(c)[k] : null;
      const [H, M] = v.split(':').map(Number), t = nearest(base, H, M);
      cathMark(id, k, t.toISOString());
    };

    // ── 9. 結案轉歸必選
    const closeAsk0 = window.closeAsk;
    if (typeof closeAsk0 === 'function') window.closeAsk = function () {
      const ret = closeAsk0.apply(this, arguments);
      const s = $('ocK');
      if (s) { const o = document.createElement('option'); o.value = ''; o.textContent = '— 請選擇轉歸（必選）—'; s.insertBefore(o, s.firstChild); s.value = ''; }
      return ret;
    };
    const closeOk0 = window.closeOk;
    if (typeof closeOk0 === 'function') window.closeOk = function () {
      if (!val('ocK')) { toast('請選擇轉歸', 'err'); const s = $('ocK'); if (s) s.focus(); return; }
      return closeOk0.apply(this, arguments);
    };

    // 登入回應比本檔載入還快時：計時器仍綁著舊的 poll，改綁新的
    try {
      if (TOKEN && CU) {
        lastUser = CU.username; clearMsgs();
        clearInterval(pollTimer); pollTimer = setInterval(window.poll, POLL_MS);
      }
    } catch (e) {}

    // ── v2.7.2 字體與對比：整體放大、深色模式淡灰字加亮、右上「字」可切換 標準／大／特大
    try {
      const st = document.createElement('style'); st.id = 'uxView';
      st.textContent = [
        'html{font-size:17px}', '@media(min-width:900px){html{font-size:18px}}',
        'html.fs-l{font-size:19px}', 'html.fs-xl{font-size:21px}',
        'html:not([data-theme=light]){--text2:#C9CFD9;--text3:#A9B2C1;--border:rgba(255,255,255,.12);--border2:rgba(255,255,255,.24)}',
        'html[data-theme=light]{--text2:#374151;--text3:#4B5563}',
        '.nav-sub,.card-sub,.fg label,.tag,.ni .l,.logo p,.btn-sm,.chip,.sec-t small,.case-li .r2,.calls th,.tl-t,.tl-w,.metric .l,.legend,.aip-disc,.ai-n,.ai-h,.pl,.muted,.aip-sub{font-size:.86rem}',
        '.pt,.gauge .gv span{font-size:.75rem}',
        '.acsp{font-size:1rem}', '.ap-time label,.ap-id label,.ap-dels,.ab .cnt,.cnt,.exd .exfoot{font-size:.86rem}',
        '.acsp [style*="color:#66717c"],.cs-b span{color:#4b5563!important}'
      ].join('\n');
      document.head.appendChild(st);
      const FS = [['', '標準'], ['fs-l', '大'], ['fs-xl', '特大']];
      const fsApply = () => {
        const v = lsGet('ami_fs') || ''; const h = document.documentElement;
        h.classList.remove('fs-l', 'fs-xl'); if (v) h.classList.add(v);
        const it = FS.find(x => x[0] === v) || FS[0];
        document.querySelectorAll('.fsBtn').forEach(b => b.title = '字體：' + it[1] + '（點一下切換）');
      };
      window.fsCycle = function () {
        const v = lsGet('ami_fs') || ''; const i = FS.findIndex(x => x[0] === v);
        const nx = FS[(i + 1) % FS.length]; lsSet('ami_fs', nx[0] || null); fsApply(); toast('字體：' + nx[1], 'ok');
      };
      document.querySelectorAll('.theme-btn:not(#loginTheme)').forEach(p => {
        if (p.nextElementSibling && p.nextElementSibling.classList.contains('fsBtn')) return;
        const b = document.createElement('div'); b.className = 'chip fsBtn'; b.style.fontWeight = '800';
        b.textContent = '字'; b.setAttribute('aria-label', '切換字體大小'); b.onclick = window.fsCycle;
        p.insertAdjacentElement('afterend', b);
      });
      fsApply();
    } catch (e) {}

    window.AMI_UX = 'v2.7.2';
  } catch (e) { console.log('[AMI v2.7] 操作修正載入失敗', e); }
})();
