/* 急重症啟動平台 v2.4 前端擴充（ami_v24.js）
 * 放在 GitHub AMI-call，和 index.html 同一層；index.html 的 </body> 前加一行：
 *   <script src="ami_v24.js"></script>
 * 新增：CV「我先到急診評估（暫不叫導管室）」、導管結果「無阻塞／未介入」
 * 本檔只新增，不修改 index.html 原有程式；移除這一行即回到 v2.3
 */
(function () {
  try {
    // 導管結果：加在「失敗」後面
    if (typeof CRES !== 'undefined' && !CRES.some(x => x[0] === 'none')) CRES.splice(2, 0, ['none', '無阻塞／未介入']);

    const orig = window.actionsHtml;
    if (typeof orig !== 'function') return;
    window.actionsHtml = function (c) {
      let h = orig(c);
      if (!c || c.module === 'ECPR' || c.status !== 'cv_reading') return h;
      const r = CU && CU.role;
      if (['cv', 'dr', 'admin'].includes(r)) {
        h += c.cvEval
          ? `<div class="alert al-blue" style="margin-top:12px"><span>🚶</span><div><b>你已選擇先到急診評估</b>（${hm(c.cvEval)}）<br>導管室尚未通知。看過病人後，請按上方「啟動導管室」或「不啟動」。</div></div>`
          : `<div class="act"><button class="btn bb btn-lg" onclick="cvEvalAsk()">🚶 我先到急診評估（暫不叫導管室）</button></div>`;
      } else if (c.cvEval && ['np', 'ern', 'nurse', 'tech'].includes(r)) {
        h += `<div class="alert al-blue" style="margin-top:12px"><span>🚶</span><div>CV 已回覆：先到急診評估（${hm(c.cvEval)}），導管室尚未通知</div></div>`;
      }
      return h;
    };
    window.cvEvalAsk = function () {
      confirmBox('先到急診評估？',
        '系統會停止重撥你的電話，<b>不會</b>通知導管室。看過病人後，再回來按「啟動導管室」或「不啟動」。',
        () => doAct('cvEvaluate', {}, '已記錄：CV 先到急診評估'));
    };
    // 版本標示（連線診斷用）
    window.AMI_EXT = 'v2.4';
  } catch (e) { console.log('[AMI v2.4] 擴充載入失敗', e); }
})();
