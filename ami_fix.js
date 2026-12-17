/* 急重症啟動平台 v2.6 顯示修正（ami_fix.js）
 * 1. AMI 時間記錄單：7-4、9-8 負值改為「到院前完成／遠端啟動」；新增 Door→啟動、通報→啟動
 * 2. 已結案案件：急救紀錄面板的 D2B、計時器停止並顯示實際值；q15 循環提醒不再閃紅
 * 3. 案件頁「經過」：結案後改顯示「已結束（通報至結案 N 分）」
 * 4. 本案指標：CV 先到急診評估時，顯示「CV 來電 → 回覆」
 */
(function () {
  try {
    const ended = c => !!(c && (c.exportedAt || ['closed', 'not_activated', 'done', 'in_cath'].includes(c.status)));
    const mm = (a, b) => (a && b) ? Math.round((new Date(b) - new Date(a)) / 60000) : null;

    // 1. 時間記錄單
    const form0 = window.amiFormHtml;
    if (typeof form0 === 'function') window.amiFormHtml = function (c) {
      let h = form0(c);
      h = h.replace(/(7-4：[^<]*<\/td><td><b>)-(\d+) 分/, '$1到院前完成<br><small>（院前 EKG 已照會 CV，提前 $2 分）</small>')
           .replace(/(9-8：[^<]*<\/td><td><b>)-(\d+) 分/, '$1遠端啟動<br><small>（CV 到急診前 $2 分已啟動）</small>')
           .replace(/<td><b>-(\d+) 分<\/b><\/td>/g, '<td><b style="color:#b45309">⚠ 時間順序待確認（-$1 分）</b></td>');
      const act = c.cvDecision === 'activate' ? c.cvTime : null;
      const dA = mm(c.arrivalTime, act), rA = mm(c.reportTime, act);
      const extra = '<tr><td>★ Door → 啟動 PPCI</td><td><b>' + (dA === null ? '—' : (dA < 0 ? '到院前 ' + (-dA) + ' 分已啟動' : dA + ' 分')) + '</b></td></tr>' +
                    '<tr><td>★ 通報 → 啟動 PPCI</td><td><b>' + (rA === null ? '—' : rA + ' 分') + '</b></td></tr>';
      const p = h.split('</table>');
      if (p.length >= 3) { p[1] = p[1] + extra; h = p.join('</table>'); }
      return h;
    };

    // 2. 急救紀錄面板：結案後停止計時
    const panel0 = window.renderPanel;
    if (typeof panel0 === 'function') window.renderPanel = function () {
      panel0();
      try {
        if (!pc || !pc.exportedAt) return;
        const el = document.getElementById('panelBody'); if (!el) return;
        const cm = (pc.cath && typeof pc.cath === 'object' && !Array.isArray(pc.cath)) ? pc.cath : {};
        const chip = el.querySelector('.ap-chip');
        if (chip && pc.arrivalTime) {
          const d2b = mm(pc.arrivalTime, cm.balloon), out = mm(pc.arrivalTime, pc.cathIn);
          chip.innerHTML = '到院 ' + hm(pc.arrivalTime) + '｜' + (d2b !== null ? 'D2B <b>' + d2b + ' 分</b>' : (out !== null ? '到院→離開急診 <b>' + out + ' 分</b>' : '<b>已結案</b>'));
        }
        const t = el.querySelector('.tmr[data-since]');
        if (t) { t.removeAttribute('data-since'); const tot = mm(pc.panelStart, pc.exportedAt); t.textContent = tot === null ? '—' : tot + ' 分'; }
        const sb = el.querySelector('.ap-time .start'); if (sb) sb.textContent = '已結案';
        el.querySelectorAll('.ab.cyc').forEach(x => x.remove());
      } catch (e) { /* 顯示修正失敗不影響原功能 */ }
    };

    // 3. 案件頁「經過」
    const det0 = window.detailHtml;
    if (typeof det0 === 'function') window.detailHtml = function (c, w) {
      let h = det0(c, w);
      if (ended(c)) {
        const m = mm(c.reportTime, c.exportedAt || c.cathIn || c.updatedAt);
        h = h.replace(/經過 <span class="mono" data-since="[^"]*">[^<]*<\/span>/, '已結束' + (m !== null && m >= 0 ? '（通報至結案 ' + m + ' 分）' : ''));
      }
      return h;
    };

    // 4. 本案指標：CV 回覆
    const met0 = window.metricsHtml;
    if (typeof met0 === 'function') window.metricsHtml = function (c) {
      let h = met0(c);
      if (c.cvEval && c.cvCallAt) {
        const s = Math.round((new Date(c.cvEval) - new Date(c.cvCallAt)) / 1000);
        h = h.replace(/CV 來電 → 判讀<\/div><div class="v mono">[^<]*</, 'CV 來電 → 回覆（先評估）</div><div class="v mono">' + fmtSec(s) + '<');
      }
      return h;
    };
    window.AMI_FIX = 'v2.6';
  } catch (e) { console.log('[AMI v2.6] 顯示修正載入失敗', e); }
})();
