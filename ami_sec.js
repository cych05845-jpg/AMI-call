/* 急重症啟動平台 v2.5 前端資安強化（ami_sec.js）
 * 1. 所有 API 呼叫改用 POST（登入憑證不出現在網址）
 * 2. 匯出 CSV 防止 Excel 公式注入
 * 3. 自行申請帳號只顯示 EMT、導管室工作站
 * 4. 個人選單新增「登出所有裝置」
 * 移除 index.html 中載入本檔的那一行即回到 v2.4
 */
(function () {
  try {
    // 1. 全部 POST
    window.api = async function (action, data) {
      const body = JSON.stringify(Object.assign({ action: action, token: TOKEN }, data || {}));
      try {
        const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body });
        const j = await r.json();
        if (j && j.relogin && TOKEN) { toast('登入逾時，請重新登入', 'err'); logout(); }
        return j || { success: false, message: '沒有回應' };
      } catch (e) { return { success: false, message: '連線失敗：' + e.message }; }
    };

    // 2. CSV 防公式注入
    const cell = v => {
      let s = String(v === null || v === undefined ? '' : v);
      if (/^[=+@\t\r]/.test(s) || /^-[^\d.]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const dl = (prefix, r) => {
      const csv = '\ufeff' + [r.head].concat(r.rows).map(row => row.map(cell).join(',')).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = prefix + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
    };
    window.exportCsv = async function () {
      toast('匯出中…'); const r = await api('exportData', { days: Math.max(trackDays, 31) });
      if (!r.success) { toast(r.message, 'err'); return; } dl('AMI查檢表_', r);
    };
    window.exportFormCsv = async function () {
      toast('匯出中…'); const r = await api('exportForm', { days: Math.max(trackDays, 31) });
      if (!r.success) { toast(r.message, 'err'); return; } dl('AMI時間記錄_', r);
    };

    // 3. 自行申請只留 EMT、導管室工作站
    const sel = document.getElementById('rgRole');
    if (sel) [...sel.options].forEach(o => { if (['emt', 'cath'].indexOf(o.value) < 0) o.remove(); });

    // 4. 登出所有裝置
    const openMe0 = window.openMe;
    if (typeof openMe0 === 'function') window.openMe = function () {
      openMe0();
      const act = document.querySelector('#mbox .act');
      if (act && !act.querySelector('.logoutAll')) {
        const b = document.createElement('button');
        b.className = 'btn bgh logoutAll'; b.textContent = '登出所有裝置';
        b.onclick = async () => { await api('logoutAll'); toast('已登出所有裝置', 'ok'); logout(); };
        act.prepend(b);
      }
    };
    window.AMI_SEC = 'v2.5';
  } catch (e) { console.log('[AMI v2.5] 資安擴充載入失敗', e); }
})();
