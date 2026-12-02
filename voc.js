(() => {
  'use strict';
  const D = window.VOC_DATA || {}, DX = D.dicts || {}, R = D.rows || [];
  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dec = (d, i) => (i >= 0 && DX[d] && DX[d][i]) || '';
  const usd = v => '$' + (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  const usd2 = v => '$' + (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = v => (Number(v) || 0).toLocaleString('en-US');
  const pc = (a, b) => (b > 0 ? (a / b * 100).toFixed(1) + '%' : '—');

  const DOMS = ['供应商', '物流商', '客服', '客户', '平台运营'];
  const DOMC = { '供应商': '#dc2626', '物流商': '#f59e0b', '客服': '#7c3aed', '客户': '#2563eb', '平台运营': '#059669' };
  const NONC = { '咨询': '#94a3b8', '服务请求': '#cbd5e1', '噪音': '#e2e8f0' };
  const DOMDESC = {
    '供应商': '商品本身的错：面料、工艺、版型、图案、描述与实物不符、缺货',
    '物流商': '运输环节的错：丢件、破损、延误、虚假妥投、无法派送',
    '客服': '服务处理的错：承诺了没做、长时间不回、态度推诿',
    '客户': '客户自身原因：买错尺码、改主意、地址填错、以差评施压',
    '平台运营': '页面与规则的错：尺码表、图片、优惠券、支付、税费',
  };

  const S = { mode: 'month', from: '2026-11-01', to: '2026-11-30', shop: 'all', dom: '', l2: '', l3: '', scope: 'all' };

  /* ---------- 筛选 ---------- */
  function pick() {
    const o = [];
    for (const r of R) {
      if (r[1]) { if (r[1] < S.from || r[1] > S.to) continue; }
      else if (S.mode !== 'month') continue;
      if (S.shop !== 'all' && dec('shop', r[11]) !== S.shop) continue;
      o.push(r);
    }
    return o;
  }

  /* ---------- 聚合 ---------- */
  function calc(rows) {
    const A = {
      total: 0, byType: {}, byDom: {}, byDomComplaint: {},
      tree: {}, amt: {}, amtSub: {}, stage: {}, scene: {},
      mail: 0, refundN: 0, late: 0, dup: 0, mis: 0, concede: 0, concedeN: 0
    };
    DOMS.forEach(d => {
      A.byDom[d] = 0; A.byDomComplaint[d] = 0;
      A.tree[d] = { n: 0, l2: {} };
      A.amt[d] = 0; A.amtSub[d] = {};
    });
    ['咨询', '服务请求', '噪音'].forEach(k => A.byDom[k] = 0);
    A.byDom['不可归因'] = 0;

    for (const r of rows) {
      const ty = dec('type', r[4]);
      if (ty) {
        A.byType[ty] = (A.byType[ty] || 0) + 1;
        A.total++;
      }

      const dom = dec('dom', r[5]);
      if (ty === 'complaint' && dom && dom !== '噪音') {
        A.byDomComplaint[dom] = (A.byDomComplaint[dom] || 0) + 1;
        const t = A.tree[dom] || (A.tree[dom] = { n: 0, l2: {} });
        t.n++;
        const l2 = dec('l2', r[6]), l3 = dec('l3', r[7]), l4 = dec('l4', r[8]), sc = dec('scene', r[9]);
        const b = t.l2[l2] || (t.l2[l2] = { n: 0, l3: {} });
        b.n++;
        const c = b.l3[l3] || (b.l3[l3] = { n: 0, l4: {}, scene: {} });
        c.n++;
        c.l4[l4] = (c.l4[l4] || 0) + 1;
        if (sc && sc !== '未知') c.scene[sc] = (c.scene[sc] || 0) + 1;
      } else if (ty === 'inquiry') {
        A.byDom['咨询']++;
      } else if (ty === 'request') {
        A.byDom['服务请求']++;
      } else if (ty === 'noise') {
        A.byDom['噪音']++;
      }

      for (const a of r[13]) {
        const ad = dec('dom', a[0]), st = dec('stage', a[1]), v = a[2], rs = dec('rsub', a[3]);
        A.amt[ad] = (A.amt[ad] || 0) + v;
        (A.amtSub[ad] || (A.amtSub[ad] = {}))[rs] = ((A.amtSub[ad] || {})[rs] || 0) + v;
        A.stage[st] = (A.stage[st] || 0) + v;
        if (ad === '客服') { A.concede += v; A.concedeN++; }
      }
      if (r[2] > 0) A.refundN++;
      if (r[15] > 9) A.late++;
      if (r[16] > 1) A.dup++;
    }
    for (const r of rows) {
      if (dec('type', r[4]) === 'complaint' && dec('l2', r[6]) === '处理质量' && dec('l3', r[7]) === '模板错配') A.mis++;
    }
    return A;
  }

  /* ---------- 通用条形 ---------- */
  function bars(items, total, color, opts) {
    opts = opts || {};
    if (!items.length) return '<div class="empty">无数据</div>';
    const max = Math.max(...items.map(i => i[1])) || 1;
    return '<div class="bl">' + items.map(it => {
      const [nm, v, n, key] = it;
      const on = opts.hl && opts.hl === key ? ' on' : '';
      return `<div class="r${on}"${opts.attr ? ` ${opts.attr}="${esc(key)}"` : ''}>
        <div class="nm" title="${esc(nm)}">${esc(nm || '—')}</div>
        <div class="tk"><div class="fl" style="width:${Math.max(1.5, v / max * 100)}%;background:${typeof color === 'function' ? color(nm) : color}"></div></div>
        <div class="mt"><b>${opts.money ? usd(v) : num(v)}</b>${n != null ? ' · ' + num(n) + (opts.unit || '单') : ''}${total ? ' · ' + pc(v, total) : ''}</div>
      </div>`;
    }).join('') + '</div>';
  }

  /* ---------- 第0块：数据说明 + 漏斗 ---------- */
  function funnel(A) {
    const k = D.kpi;
    const steps = [
      ['全部来信工单', k.ticket_total, '客户发到客服系统的所有邮件归并后'],
      ['已完成归因', k.attributed, '覆盖率 ' + k.coverage + '%，其余为无正文/系统通知/待补标'],
      ['其中客诉', A.byType['complaint'] || 0, '客户表达不满、索赔或要求退款补发'],
      ['其中咨询', A.byType['inquiry'] || 0, '只问进度或政策，没有表达不满'],
      ['其中服务请求', A.byType['request'] || 0, '要求改地址、取消、改单'],
      ['其中噪音', A.byType['noise'] || 0, '广告、退信、系统通知'],
    ];
    const maxN = k.ticket_total || 1;
    return `<div class="pn"><h2><span class="bar" style="background:#2563eb"></span>数据是怎么算出来的
      <span class="n">先分清总量，再看客诉</span></h2><div class="bd">
      <div class="note" style="margin:0 0 14px">
        <b>MECE</b> 是「相互独立、完全穷尽」：每个工单<b>只能落进一个格子</b>（不重叠），
        所有工单<b>都必须有格子可落</b>（不遗漏）。下面的分类就是按这个规则做的——
        所以不会出现「物流问题里混进未发货取消」这种情况。</div>
      <div class="fnl">${steps.map(([t, v, d], i) => `
        <div class="fs${i === 0 ? ' root' : ''}${i === 2 ? ' hi' : ''}">
          <div class="ft">${t}</div>
          <div class="fv">${num(v)}<span>单</span></div>
          <div class="ftk"><div class="ff" style="width:${Math.max(2, v / maxN * 100)}%"></div></div>
          <div class="fd">${d}</div>
        </div>`).join('')}</div>
      <div class="note" style="margin-top:14px;background:#eff6ff;border-color:#bfdbfe;color:#1e3a8a">
        <b>重点看「其中客诉」这一行。</b>全部来信的分类只说明客户来找我们说什么，
        只有客诉部分才是 VOC 要解决的问题。下面的分析都只针对客诉。</div>
      </div></div>`;
  }

  /* ---------- KPI ---------- */
  function kpis(A) {
    const k = D.kpi;
    const c = A.byType['complaint'] || 0;
    const amt = Object.values(A.amt).reduce((a, b) => a + b, 0);
    const cards = [
      ['本月客诉', num(c) + '<small>单</small>', `占已归因工单 ${pc(c, k.attributed)}`, 'a'],
      ['客诉退款金额', usd(amt), `平均每单 ${usd2(A.refundN ? amt / A.refundN : 0)}`, 'b'],
      ['供应商侧退款', usd(A.amt['供应商'] || 0), '可直接向供应商索赔的部分', 'b'],
      ['客诉主力问题', topName(A), '件数最多的二级问题', 'c'],
    ];
    return '<div class="kpis">' + cards.map(([a, b, s, cls]) =>
      `<div class="kp ${cls}"><div class="k">${a}</div><div class="v">${b}</div><div class="s">${esc(s)}</div></div>`).join('') + '</div>';
  }

  function topName(A) {
    let best = ['—', 0];
    for (const d of DOMS) {
      const t = A.tree[d];
      if (!t) continue;
      for (const [k2, v] of Object.entries(t.l2)) if (v.n > best[1]) best = [k2, v.n];
    }
    return `<span style="font-size:17px">${esc(best[0])}</span>`;
  }

  /* ---------- 第1块：全部来信的分类 ---------- */
  function blockAll(A) {
    const items = [];
    DOMS.forEach(d => { if (A.byDomComplaint[d]) items.push([d, A.byDomComplaint[d], null, d]); });
    ['咨询', '服务请求', '噪音'].forEach(d => { if (A.byDom[d]) items.push([d, A.byDom[d], null, d]); });
    items.sort((a, b) => b[1] - a[1]);
    return `<div class="pn"><h2><span class="bar" style="background:#94a3b8"></span>一、全部来信的分类
      <span class="unit">口径：件数</span><span class="n">这是全部工单的去向，<b>不代表都是客诉</b></span></h2>
      <div class="bd">${bars(items, A.total, n => DOMC[n] || NONC[n] || '#cbd5e1')}
      <div class="note">前五项是客诉的责任方；后三项不是客诉——客户只是在问、在改单、或者是垃圾邮件。
      把它们和客诉混在一起统计，就会得出「客户一直在抱怨」的错误结论。</div></div></div>`;
  }

  /* ---------- 第2块：客诉部分 ---------- */
  function blockComplaint(A) {
    const items = DOMS.filter(d => A.byDomComplaint[d]).map(d => [d, A.byDomComplaint[d], null, d]).sort((a, b) => b[1] - a[1]);
    const tot = Object.values(A.byDomComplaint).reduce((a, b) => a + b, 0);
    return `<div class="pn b"><h2><span class="bar"></span>二、客诉都在怪谁
      <span class="unit">口径：件数</span><span class="n">共 ${num(tot)} 单客诉 · 点条形或上方标签可下钻</span></h2>
      <div class="bd">${bars(items, tot, n => DOMC[n], { attr: 'data-dom', hl: S.dom })}
      <div class="note">${S.dom && DOMDESC[S.dom] ? '当前选中 <b>' + esc(S.dom) + '</b>：' + esc(DOMDESC[S.dom]) : '五个责任方互不重叠、合计等于客诉总量，这就是 MECE。'}</div></div></div>`;
  }

  /* ---------- 第3块：五级穿透 ---------- */
  function blockDrill(A, rows) {
    const dom = S.dom || DOMS.slice().sort((a, b) => A.byDomComplaint[b] - A.byDomComplaint[a])[0];
    const t = A.tree[dom];
    if (!t || !t.n) return '';
    const l2items = Object.entries(t.l2).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => [k, v.n, null, k]);
    const curL2 = S.l2 && t.l2[S.l2] ? S.l2 : l2items[0][0];
    const node2 = t.l2[curL2];
    const l3items = Object.entries(node2.l3).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => [k, v.n, null, k]);
    const curL3 = S.l3 && node2.l3[S.l3] ? S.l3 : l3items[0][0];
    const node3 = node2.l3[curL3];
    const l4items = Object.entries(node3.l4).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, null, k]);
    const scenes = Object.entries(node3.scene).sort((a, b) => b[1] - a[1]).slice(0, 12);

    return `<div class="pn b"><h2><span class="bar"></span>三、${esc(dom)}的问题穿透
      <span class="unit">口径：件数</span><span class="n">点每一级继续往下钻 · 共 ${num(t.n)} 单</span></h2>
      <div class="bd">
      <div class="crumb"><span class="c0">${esc(dom)}</span><span class="sep">›</span>
        <span class="c1">${esc(curL2)}</span><span class="sep">›</span>
        <span class="c2">${esc(curL3)}</span></div>
      <div class="casc">
        <div class="col"><div class="ch">二级 · 问题大类</div>${bars(l2items, t.n, DOMC[dom], { attr: 'data-l2', hl: curL2 })}</div>
        <div class="col"><div class="ch">三级 · 具体问题</div>${bars(l3items, node2.n, '#60a5fa', { attr: 'data-l3', hl: curL3 })}</div>
        <div class="col"><div class="ch">四级 · 具体表现</div>${bars(l4items, node3.n, '#93c5fd')}
          ${scenes.length ? `<div class="ch" style="margin-top:14px">五级 · 场景（品类·国家·渠道·尺码）</div>
          <div class="chips">${scenes.map(([k, v]) => `<span class="chip">${esc(k)} <b>${v}</b></span>`).join('')}</div>` : ''}
        </div>
      </div></div></div>`;
  }

  /* ---------- 第4块：钱 ---------- */
  function blockMoney(A) {
    const tot = Object.values(A.amt).reduce((a, b) => a + b, 0);
    const items = DOMS.filter(d => A.amt[d] > 0).map(d => [d, A.amt[d], null, d]).sort((a, b) => b[1] - a[1]);
    const anyUnknown = A.amt['不可归因'] > 0;
    if (anyUnknown) items.push(['不可归因', A.amt['不可归因'], null, '不可归因']);
    const cur = S.dom && A.amt[S.dom] > 0 ? S.dom : (items[0] ? items[0][0] : '');
    const subs = Object.entries(A.amtSub[cur] || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, null, k]);
    return `<div class="pn b"><h2><span class="bar"></span>四、钱是从哪流出去的
      <span class="unit">口径：美元</span><span class="n">退款合计 ${usd(tot)} · 按责任方拆</span></h2>
      <div class="bd"><div class="g3">
        <div><div class="sub-h">按责任方（美元）</div>${bars(items, tot, n => DOMC[n] || '#94a3b8', { money: true })}
          <div class="note">${S.dom && DOMDESC[S.dom] ? esc(DOMDESC[S.dom]) : '责任方与客诉件数一致，但金额和件数不成比例——有的问题单量少、单价高。'}</div></div>
        <div><div class="sub-h">「${esc(cur)}」退款的具体原因（美元）</div>
          ${bars(subs, A.amt[cur], () => DOMC[cur] || '#94a3b8', { money: true })}
          ${cur === '客服' ? `<div class="note">客服责任的算法：客户自身原因（买错尺码／改主意／威胁差评）却给了 100% 全额退款，
            按政策只应安抚 ${D.meta.policy_max}%，<b>超出的部分记在客服头上</b>。发货前取消给全额属于正常流程，不计入。</div>` : ''}
          ${cur === '客户' ? `<div class="note">含两部分：发货前取消的全额退款（正常流程），和已发货但属客户原因的政策内安抚。超出安抚上限的部分已转记客服，两边不重复。</div>` : ''}
        </div></div></div></div>`;
  }

  /* ---------- 第5块：客服专项 ---------- */
  function blockCS(A) {
    const cs = D.cs_special;
    const cards = [
      ['让利超标金额', usd(cs.concede_usd), `客户原因却全额退，超出 ${D.meta.policy_max}% 上限的部分`, cs.concede_tickets + ' 单'],
      ['模板错配', num(cs.mismatch), '商品/质量问题却用了物流话术', '次'],
      ['同一工单多次退款', num(cs.dup), '退款登记里出现两笔及以上', '单'],
      ['首次响应超时', num(cs.late), '按每日 10:00–19:00 计 9 营业小时', '单'],
    ];
    return `<div class="pn c"><h2><span class="bar"></span>五、客服专项：不在主责任域里的服务问题
      <span class="unit">混合口径</span><span class="n">这些问题可能发生在任何责任域的工单上</span></h2>
      <div class="bd"><div class="csg">${cards.map(([t, v, d, u]) => `
        <div class="csc"><div class="t">${t}</div><div class="v">${v}<span>${u}</span></div><div class="d">${esc(d)}</div></div>`).join('')}</div>
      <div class="note">为什么要单列：一件丢件工单的主责任是物流商，但如果客服答应补发却没执行、或者拖了三天才回，
      客户的不满会叠加到服务上。<b>主责任域只能有一个（MECE），但服务问题可以叠加发生</b>，所以单独统计，
      不重复计入五域金额。首次响应超时只 ${num(cs.late)} 单，说明跟进速度不是瓶颈，<b>让利尺度和话术才是</b>。</div></div></div>`;
  }

  /* ---------- 原话 ---------- */
  function blockQuotes() {
    const ev = D.evidence || {};
    const keys = Object.keys(ev).filter(k => ev[k].length).slice(0, 8);
    if (!keys.length) return '';
    return `<div class="pn"><h2><span class="bar" style="background:#2563eb"></span>六、客户原话
      <span class="unit">证据</span><span class="n">按三级问题抽取正文支撑句</span></h2>
      <div class="bd"><div class="qgrid">${keys.map(k => ev[k].slice(0, 1).map(x =>
        `<div class="q"><div class="h">${esc(k)} · 工单 ${esc(x.t)}</div><div class="t">${esc(x.e)}</div></div>`).join('')).join('')}</div></div></div>`;
  }

  /* ---------- 主渲染 ---------- */
  function render() {
    const rows = pick();
    const A = calc(rows);
    let h = funnel(A) + kpis(A) + blockAll(A) + blockComplaint(A) + blockDrill(A, rows) + blockMoney(A) + blockCS(A) + blockQuotes();
    h += `<div class="note" style="margin:0 0 26px">数据周期 ${S.from} ~ ${S.to}｜汇率 1 USD = ${D.meta.usd_rate} CNY｜
      归因覆盖 ${D.meta.coverage}%（${num(D.meta.attributed)} / ${num(D.meta.ticket_total)} 工单）｜生成于 ${D.meta.generated}</div>`;
    $('content').innerHTML = h;

    document.querySelectorAll('[data-dom]').forEach(el => el.onclick = () => {
      S.dom = el.dataset.dom; S.l2 = ''; S.l3 = ''; render();
    });
    document.querySelectorAll('.filters .fl [data-dom]').forEach(el =>
      el.classList.toggle('on', (el.dataset.dom || '') === (S.dom || '')));
    document.querySelectorAll('[data-l2]').forEach(el => el.onclick = () => { S.l2 = el.dataset.l2; S.l3 = ''; render(); });
    document.querySelectorAll('[data-l3]').forEach(el => el.onclick = () => { S.l3 = el.dataset.l3; render(); });
  }

  /* ---------- 初始化 ---------- */
  function init() {
    const weeks = [['W1', '2026-11-01', '2026-11-07'], ['W2', '2026-11-08', '2026-11-14'],
      ['W3', '2026-11-15', '2026-11-21'], ['W4', '2026-11-22', '2026-11-30']];
    function fill() {
      if (S.mode === 'month') $('period').innerHTML = '<option value="m">2026-11 全月</option>';
      else if (S.mode === 'week') {
        $('period').innerHTML = weeks.map(w => `<option value="${w[1]}_${w[2]}">${w[0]} ${w[1].slice(5)}–${w[2].slice(5)}</option>`).join('');
        S.from = weeks[0][1]; S.to = weeks[0][2];
      } else $('period').innerHTML = '<option value="c">自定义</option>';
      $('periodLabel').hidden = S.mode === 'custom';
      $('customWrap').hidden = S.mode !== 'custom';
      $('start').value = S.from; $('end').value = S.to;
    }
    document.querySelectorAll('.fl [data-mode]').forEach(b => b.onclick = () => {
      document.querySelectorAll('.fl [data-mode]').forEach(x => x.classList.remove('on'));
      b.classList.add('on'); S.mode = b.dataset.mode;
      if (S.mode === 'month') { S.from = '2026-11-01'; S.to = '2026-11-30'; }
      else if (S.mode === 'week') { S.from = '2026-11-01'; S.to = '2026-11-07'; }
      fill(); render();
    });
    $('period').onchange = () => {
      const v = $('period').value;
      if (S.mode === 'month') { S.from = '2026-11-01'; S.to = '2026-11-30'; }
      else if (S.mode === 'week') { const p = v.split('_'); S.from = p[0]; S.to = p[1]; }
      render();
    };
    $('start').onchange = $('end').onchange = () => { S.from = $('start').value; S.to = $('end').value; render(); };

    const cnt = {};
    R.forEach(r => { const s = dec('shop', r[11]); if (s) cnt[s] = (cnt[s] || 0) + 1; });
    $('shop').innerHTML = '<option value="all">全部店铺</option>'
      + Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 80).map(([s]) => `<option>${esc(s)}</option>`).join('');
    $('shop').onchange = e => { S.shop = e.target.value; render(); };

    $('reset').onclick = () => {
      S.mode = 'month'; S.from = '2026-11-01'; S.to = '2026-11-30';
      S.shop = 'all'; S.dom = ''; S.l2 = ''; S.l3 = '';
      document.querySelectorAll('.fl [data-mode]').forEach(x => x.classList.toggle('on', x.dataset.mode === 'month'));
      $('shop').value = 'all'; fill(); render();
    };
    $('badge').textContent = `${D.meta.period} · 生成 ${D.meta.generated}`;
    fill(); render();
  }

  try { init(); } catch (e) { console.error(e); $('content').innerHTML = `<div class="empty">渲染失败：${esc(e.message)}</div>`; }
})();