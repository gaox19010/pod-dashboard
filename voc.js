(() => {
  'use strict';
  const D = window.VOC_DATA || {}, DX = D.dicts || {}, R = D.rows || [];
  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dec = (d, i) => (i >= 0 && DX[d] && DX[d][i]) || '';
  const money = v => '¥' + Math.round(Number(v) || 0).toLocaleString('zh-CN');
  const money2 = v => '¥' + (Number(v) || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = v => (Number(v) || 0).toLocaleString('zh-CN');
  const pc = (a, b) => (b > 0 ? (a / b * 100).toFixed(1) + '%' : '-');

  const DOMS = ['商品体验', '履约体验', '交易体验', '咨询', '客户自身', '噪音'];
  const DOMC = { '商品体验': '#2563eb', '履约体验': '#0ea5e9', '交易体验': '#8b5cf6', '咨询': '#94a3b8', '客户自身': '#64748b', '噪音': '#cbd5e1' };
  const RESPS = ['供应商', '物流商', '客服', '客户', '平台运营', '不可归因'];
  const RESPC = { '供应商': '#dc2626', '物流商': '#f59e0b', '客服': '#7c3aed', '客户': '#2563eb', '平台运营': '#059669', '不可归因': '#94a3b8' };
  const RESPT = { '供应商': 'sup', '物流商': 'log', '客服': 'cs', '客户': 'cus', '平台运营': 'ops', '不可归因': 'oth' };
  const STAGES = ['未发货取消', '在途异常', '妥投后售后'];

  const S = { mode: 'month', from: '2026-11-01', to: '2026-11-30', shop: 'all', dom: '', resp: '供应商', skuQ: '', skuSort: 'amt', skuDesc: true, cmp: false };

  /* ============= 筛选 ============= */
  function pick() {
    const o = [];
    for (let i = 0; i < R.length; i++) {
      const r = R[i];
      if (r[1]) { if (r[1] < S.from || r[1] > S.to) continue; }
      else if (S.mode !== 'month') continue;
      if (S.shop !== 'all' && dec('shop', r[7]) !== S.shop) continue;
      o.push(r);
    }
    return o;
  }

  /* ============= 聚合 ============= */
  function calc(rows) {
    const A = {
      comp: 0, mail: 0, amt: 0, amtN: 0, ship: 0, shipN: 0,
      tree: {}, resp: {}, stage: {}, mx: {}, carrier: {}, carrierN: {},
      agent: {}, sku: {}, daily: {}, ev: {},
      cs: { concede: 0, late: 0, mis: 0, dup: 0, n: 0 }
    };
    DOMS.forEach(d => A.tree[d] = { n: 0, subs: {} });
    RESPS.forEach(d => A.resp[d] = { amt: 0, n: 0, subs: {} });
    STAGES.forEach(d => A.stage[d] = { amt: 0, n: 0 });

    for (const r of rows) {
      const amt = r[2], shipped = r[3] === 1;
      const dom = dec('dom', r[4]);
      if (dom) {
        if (dom !== '噪音' && dom !== '咨询') A.comp++;
        const t = A.tree[dom];
        t.n++;
        const s2 = dec('sub2', r[5]), s3 = dec('sub3', r[6]);
        const b = t.subs[s2] || (t.subs[s2] = { n: 0, leafs: {} });
        b.n++; b.leafs[s3] = (b.leafs[s3] || 0) + 1;
      }
      A.amt += amt;
      if (amt > 0) A.amtN++;
      if (shipped && amt > 0) { A.ship += amt; A.shipN++; }

      if (r[1]) {
        const dd = A.daily[r[1]] || (A.daily[r[1]] = { amt: 0, n: 0 });
        dd.amt += amt; if (amt > 0) dd.n++;
      }

      for (const a of r[11]) {
        const resp = dec('resp', a[0]), rs = dec('rsub', a[1]), st = dec('stage', a[2]), v = a[3];
        const o = A.resp[resp];
        if (!o) continue;
        o.amt += v; o.n++;
        o.subs[rs] = (o.subs[rs] || 0) + v;
        A.stage[st].amt += v; A.stage[st].n++;
        (A.mx[resp] || (A.mx[resp] = {}))[st] = (A.mx[resp][st] || 0) + v;
        if (resp === '供应商' || resp === '物流商') {
          const ks = (r[10] || '').split(',').filter(Boolean);
          if (ks.length) {
            const per = v / ks.length;
            for (const k of ks) {
              const so = A.sku[k] || (A.sku[k] = { amt: 0, n: 0, sup: 0, log: 0, shop: '', dom: {}, rsub: {} });
              so.amt += per; so.n++;
              if (resp === '供应商') { so.sup += per; so.rsub[rs] = (so.rsub[rs] || 0) + 1; }
              else so.log += per;
              if (!so.shop) so.shop = dec('shop', r[7]);
              if (dom) so.dom[dom] = (so.dom[dom] || 0) + 1;
            }
          }
        }
      }

      if (amt > 0) {
        const car = dec('carrier', r[8]);
        if (car) { A.carrier[car] = (A.carrier[car] || 0) + amt; A.carrierN[car] = (A.carrierN[car] || 0) + 1; }
      }

      const ag = dec('agent', r[9]);
      if (ag) {
        const o = A.agent[ag] || (A.agent[ag] = { t: 0, n: 0, amt: 0, concede: 0, late: 0, mis: 0, dup: 0 });
        o.t++;
        if (amt > 0) { o.n++; o.amt += amt; }
        for (const a of r[11]) if (dec('resp', a[0]) === '客服') o.concede += a[3];
        if (r[13] > 9) o.late++;
        if (r[15] === 1) o.mis++;
        if (r[14] > 1) o.dup++;
        A.cs.n++;
        if (r[15] === 1) A.cs.mis++;
        if (r[14] > 1) A.cs.dup++;
        if (r[13] > 9) A.cs.late++;
      }
    }
    A.cs.concede = A.resp['客服'] ? A.resp['客服'].amt : 0;
    return A;
  }

  /* ============= 组件 ============= */
  function bars(items, total, colorFn, opts) {
    opts = opts || {};
    if (!items.length) return '<div class="empty">该筛选条件下无数据</div>';
    const max = Math.max(...items.map(i => i[1])) || 1;
    return '<div class="bl">' + items.map(it => {
      const [nm, v, n, key] = it;
      const on = opts.sel && S[opts.sel] === key ? ' on' : '';
      return `<div class="r${on}"${opts.attr ? ` ${opts.attr}="${esc(key)}"` : ''}>
        <div class="nm" title="${esc(nm)}">${esc(nm)}</div>
        <div class="tk"><div class="fl" style="width:${Math.max(1.5, v / max * 100)}%;background:${colorFn(nm)}"></div></div>
        <div class="mt"><b>${opts.asMoney ? money(v) : num(v)}</b>${n != null ? ' · ' + num(n) + (opts.unit || '件') : ''}${total ? ' · ' + pc(v, total) : ''}</div>
      </div>`;
    }).join('') + '</div>';
  }

  function trendChart(daily) {
    const ks = Object.keys(daily).sort();
    if (!ks.length) return '<div class="empty">无数据</div>';
    const W = 1000, H = 180, PL = 44, PR = 16, PT = 12, PB = 24;
    const iw = W - PL - PR, ih = H - PT - PB;
    const mA = Math.max(...ks.map(k => daily[k].amt), 1);
    const mN = Math.max(...ks.map(k => daily[k].n), 1);
    const step = ks.length > 1 ? iw / (ks.length - 1) : iw;
    let g = '', br = '', ln = '', dt = '', xl = '';
    for (let i = 0; i <= 4; i++) {
      const y = PT + ih - ih * i / 4;
      g += `<line class="gr" x1="${PL}" y1="${y}" x2="${W - PR}" y2="${y}"/>`;
      g += `<text class="ax" x="${PL - 7}" y="${y + 3}" text-anchor="end">${Math.round(mA * i / 4 / 1000)}k</text>`;
    }
    const bw = Math.max(3, Math.min(16, iw / ks.length * 0.5));
    ks.forEach((k, i) => {
      const x = PL + (ks.length > 1 ? step * i : iw / 2);
      const h = daily[k].n / mN * ih * 0.45;
      br += `<rect class="br" x="${(x - bw / 2).toFixed(1)}" y="${(PT + ih - h).toFixed(1)}" width="${bw}" height="${h.toFixed(1)}" rx="1.5"><title>${k} ${daily[k].n}单 ${money2(daily[k].amt)}</title></rect>`;
      ln += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + (PT + ih - daily[k].amt / mA * ih).toFixed(1) + ' ';
      dt += `<circle class="dt" cx="${x.toFixed(1)}" cy="${(PT + ih - daily[k].amt / mA * ih).toFixed(1)}" r="2.5"><title>${k} ${money2(daily[k].amt)}</title></circle>`;
      if (i % Math.ceil(ks.length / 8) === 0) xl += `<text class="ax" x="${x}" y="${H - 5}" text-anchor="middle">${k.slice(5)}</text>`;
    });
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${g}${br}<path class="ln" d="${ln}"/>${dt}${xl}</svg>`
      + `<div class="note">柱＝每日退款单量（独立缩放）；线＝每日退款金额。<b>金额受单笔大额影响波动更大</b>，看趋势以柱为主。</div>`;
  }

  /* ============= 执行摘要 ============= */
  function summary(A, k) {
    const domItems = DOMS.filter(d => A.tree[d].n > 0).map(d => [d, A.tree[d].n]).sort((a, b) => b[1] - a[1]);
    const respItems = RESPS.filter(r => A.resp[r].amt > 0).map(r => [r, A.resp[r].amt]).sort((a, b) => b[1] - a[1]);
    const dTop = domItems[0] || ['-', 0];
    const rTop = respItems[0] || ['-', 0];
    const claim = A.resp['供应商'].amt + A.resp['物流商'].amt;
    const supTop = Object.entries(A.resp['供应商'].subs).sort((a, b) => b[1] - a[1])[0] || ['-', 0];
    const logTop = Object.entries(A.resp['物流商'].subs).sort((a, b) => b[1] - a[1])[0] || ['-', 0];
    const preship = A.stage['未发货取消'].amt;

    const li = [
      `全月客服系统收到 <b>${num(k.ticket_total)}</b> 个来信工单（${num(k.mails)} 条来信），已归因 <b>${num(k.attributed)}</b> 个，覆盖率 ${k.coverage}%；剔除广告与纯咨询后，<b>有效客诉 ${num(A.comp)} 单</b>，投诉率 <b>${k.complaint_rate}%</b>（客诉单 ÷ 同期订单量，近似口径）。`,
      `客户抱怨最多的是 <b>${dTop[0]}</b>（${num(dTop[1])} 单，占有效客诉 ${pc(dTop[1], A.comp)}）；退款总额 <b>${money(A.amt)}</b>，其中<b>已交运的真实货损 ${money(A.ship)}</b>（${pc(A.ship, A.amt)}），另外 ${money(preship)} 是发货前取消，属订单流失。`,
      `按责任归属，占比最高的是 <span class="hi">${rTop[0]}（${money(rTop[1])}，${pc(rTop[1], A.amt)}）</span>。其中<b>可对外索赔 ${money(claim)}</b>：供应商 ${money(A.resp['供应商'].amt)}（主因「${supTop[0]}」${money(supTop[1])}），物流商 ${money(A.resp['物流商'].amt)}（主因「${logTop[0]}」${money(logTop[1])}）。`,
      `内部管理损耗 <b>${money(A.resp['客服'].amt)}</b>：客户自身原因（买错尺码、改主意、施压差评）却给了 100% 全额退款，超出 ${(D.meta.policy_max)}% 政策安抚上限的部分。响应超时仅 <b>${num(A.cs.late)}</b> 单、模板错配 <b>${num(A.cs.mis)}</b> 单——<b>跟进时效不是主要问题，让利尺度才是</b>。`,
    ];
    return `<div class="sum"><h3>本月结论</h3><ol>${li.map(x => `<li>${x}</li>`).join('')}</ol></div>`;
  }

  /* ============= 区块 ============= */
  function kpis(A, k) {
    const claim = A.resp['供应商'].amt + A.resp['物流商'].amt;
    const cards = [
      ['有效客诉', num(A.comp), `投诉率 ${k.complaint_rate}% · 来信 ${num(k.ticket_total)} 工单／${num(k.mails)} 条`, 'a'],
      ['退款总额', money(A.amt), `登记 ${num(k.refund_records)} 笔 · 单均 ${money2(k.avg_loss)}`, 'b'],
      ['真实货损', money(A.ship), `已交运后 ${num(A.shipN)} 单，货值与运费沉没`, 'b'],
      ['可对外索赔', money(claim), `供应商 ${money(A.resp['供应商'].amt)} + 物流商 ${money(A.resp['物流商'].amt)}`, 'c'],
      ['客服让利超标', money(A.resp['客服'].amt), `客户原因却全退，超出 ${D.meta.policy_max}% 上限`, 'c'],
      ['SKU 可归因率', k.sku_rate + '%', `退款单可定位到具体 SKU · 归因覆盖 ${k.coverage}%`, 'd'],
    ];
    return '<div class="kpis">' + cards.map(([a, b, c, cls]) =>
      `<div class="kp ${cls}"><div class="k">${a}</div><div class="v">${b}</div><div class="s">${c}</div></div>`).join('') + '</div>';
  }

  function panelA(A) {
    const items = DOMS.filter(d => A.tree[d].n > 0).map(d => [d, A.tree[d].n, null, d]).sort((a, b) => b[1] - a[1]);
    const cur = S.dom || items[0][0];
    const node = A.tree[cur] || { n: 0, subs: {} };
    const subs = Object.entries(node.subs).sort((a, b) => b[1].n - a[1].n);
    const leafs = subs.map(([s2, v]) => [s2, v.n, null, s2]);
    let detail = '';
    if (cur) {
      detail = '<div class="sub-h">「' + esc(cur) + '」的二级问题（件）</div>'
        + bars(leafs, node.n, () => DOMC[cur], { unit: '件' });
      const first = subs[0];
      if (first) {
        const lf = Object.entries(first[1].leafs).sort((a, b) => b[1] - a[1]).slice(0, 8)
          .map(([k2, v2]) => [k2, v2, null, k2]);
        detail += '<div class="sub-h" style="margin-top:16px">其中「' + esc(first[0]) + '」的三级表现</div>'
          + bars(lf, first[1].n, () => '#60a5fa', { unit: '件' });
      }
    }
    return `<div class="pn"><h2><span class="bar" style="background:#2563eb"></span>一、客户在说什么
      <span class="unit">口径：件数</span><span class="n">归因工单 ${num(DOM_Total(A))} · 点击左侧域查看细分</span></h2>
      <div class="bd"><div class="g3 vrow" style="grid-template-columns:1fr 1.25fr">
        <div>${bars(items, DOM_Total(A), n => DOMC[n], { attr: 'data-dom', sel: 'dom' })}
          <div class="note">${esc((D.problem.find(p => p.name === cur) || {}).desc || '')}</div></div>
        <div>${detail}</div></div></div></div>`;
  }

  function DOM_Total(A) { return DOMS.reduce((s, d) => s + A.tree[d].n, 0); }

  function panelB(A) {
    const items = RESPS.filter(r => A.resp[r].amt > 0).map(r => [r, A.resp[r].amt, A.resp[r].n, r]).sort((a, b) => b[1] - a[1]);
    const cur = S.resp && A.resp[S.resp] && A.resp[S.resp].amt > 0 ? S.resp : (items[0] ? items[0][0] : '');
    const node = A.resp[cur] || { amt: 0, n: 0, subs: {} };
    const subs = Object.entries(node.subs).sort((a, b) => b[1] - a[1]).map(([k2, v2]) => [k2, v2, null, k2]);
    return `<div class="pn b"><h2><span class="bar"></span>二、谁该承担
      <span class="unit">口径：金额</span><span class="n">退款总额 ${money(A.amt)} · 点击左侧责任方查看细分</span></h2>
      <div class="bd"><div class="g3 vrow" style="grid-template-columns:1fr 1.25fr">
        <div>${bars(items, A.amt, n => RESPC[n], { attr: 'data-resp', sel: 'resp', asMoney: true, unit: '笔' })}
          <div class="note">${esc((RESPS.includes(cur) ? (D.resp.find(x => x.name === cur) || {}).desc : '') || '')}</div></div>
        <div><div class="sub-h">${cur === '客服' ? '「客服」让利超标按客户原因的分布（金额）' : '「' + esc(cur) + '」责任的构成（金额）'}</div>
          ${bars(subs, node.amt, () => RESPC[cur], { asMoney: true, unit: '笔' })}
          ${cur === '客服' ? `<div class="note">算法：客户原因（买错尺码／改主意／主观不喜欢／威胁差评）+ 已交运 + 给 100% 全额退款 → 政策只允许安抚 ${D.meta.policy_max}%，<b>超出部分计入客服让利</b>。未发货取消给全额属正常流程，不计入。</div>` : ''}
          ${cur === '客户' ? `<div class="note">含两部分：①<b>未发货取消</b>的全额退款（正常流程，非损失）；②已发货但属客户原因的<b>政策内安抚</b>（≤${D.meta.policy_max}%）。超出部分已转入「客服」责任，两方不重复计算。</div>` : ''}
        </div></div></div></div>`;
  }

  function panelDetail(A, rows) {
    const cur = S.resp;
    if (!RESPS.includes(cur)) return '';
    const node = A.resp[cur];
    if (!node || node.amt <= 0) return '';

    if (cur === '供应商') return skuPanel(A, rows, '供应商');
    if (cur === '物流商') {
      const car = Object.entries(A.carrier).sort((a, b) => b[1] - a[1]).slice(0, 12)
        .map(([k2, v2]) => [k2, v2, A.carrierN[k2], k2]);
      return `<div class="pn b"><h2><span class="bar"></span>三、物流商追责清单
        <span class="unit">口径：金额</span><span class="n">仅统计已交运订单</span></h2>
        <div class="bd"><div class="sub-h">按承运商（该订单全部退款金额，不限于物流责任）</div>
        ${bars(car, A.amt, () => '#f59e0b', { asMoney: true, unit: '单' })}
        <div class="note">物流责任的 ${money(node.amt)} 分布在上述承运商上。<b>丢件理赔与虚假妥投可直接向承运商索赔</b>；延误补偿属时效赔付。承运商表按该订单退款全额统计，故合计大于物流责任金额。</div></div></div>`;
    }
    if (cur === '客服') {
      const ags = Object.entries(A.agent).filter(([, v]) => v.n > 0)
        .sort((a, b) => b[1].concede - a[1].concede).slice(0, 20);
      if (!ags.length) return '';
      return `<div class="pn b"><h2><span class="bar"></span>三、客服个人明细
        <span class="unit">口径：金额</span><span class="n">按让利超标金额排序</span></h2>
        <div class="bd"><div class="sc"><table class="tb"><thead><tr>
          <th>客服</th><th class="num">承接工单</th><th class="num">退款单</th><th class="num">退款率</th>
          <th class="num">退款金额</th><th class="num">让利超标</th><th class="num">均单让利</th>
          <th class="num">首响超时</th><th class="num">模板错配</th><th class="num">重复退款</th></tr></thead><tbody>`
        + ags.map(([k2, v]) => `<tr><td><b>${esc(k2)}</b></td>
          <td class="num">${num(v.t)}</td><td class="num">${num(v.n)}</td><td class="num">${pc(v.n, v.t)}</td>
          <td class="num">${money(v.amt)}</td>
          <td class="num" style="color:#b45309;font-weight:700">${money(v.concede)}</td>
          <td class="num">${money(v.n ? v.concede / v.n : 0)}</td>
          <td class="num">${num(v.late)}</td><td class="num">${num(v.mis)}</td><td class="num">${num(v.dup)}</td></tr>`).join('')
        + `</tbody></table></div>
        <div class="note">首响超时按每日 10:00–19:00 计 9 营业小时，超 9 小时即跨到下一工作日。本月超时仅 ${num(A.cs.late)} 单，<b>说明跟进不是瓶颈</b>；差异集中在让利尺度。</div></div></div>`;
    }
    if (cur === '客户') return '';
    const subs = Object.entries(node.subs).sort((a, b) => b[1] - a[1]).map(([k2, v2]) => [k2, v2, null, k2]);
    return `<div class="pn b"><h2><span class="bar"></span>三、${esc(cur)}责任明细
      <span class="unit">口径：金额</span></h2><div class="bd">
      ${bars(subs, node.amt, () => RESPC[cur], { asMoney: true, unit: '笔' })}
      <div class="note">${esc((D.resp.find(x => x.name === cur) || {}).desc || '')}</div></div></div>`;
  }

  function skuPanel(A, rows, kind) {
    const META = D.skuMeta || {};
    const list = Object.entries(A.sku).filter(([, v]) => v.sup > 0)
      .map(([k2, v]) => {
        const m = META[k2] || [];
        const rs = Object.entries(v.rsub).sort((a, b) => b[1] - a[1])[0];
        return { sku: k2, amt: v.sup, n: v.n, sup: v.sup, log: v.log, shop: v.shop || m[1] || '', name: m[0] || '', rsub: rs ? rs[0] : '' };
      })
      .filter(o => !S.skuQ || (o.sku + ' ' + o.name + ' ' + o.shop).toLowerCase().includes(S.skuQ.toLowerCase()));
    list.sort((a, b) => S.skuDesc ? b[S.skuSort] - a[S.skuSort] : a[S.skuSort] - b[S.skuSort]);
    const th = (k2, t) => `<th class="s num" data-sk="${k2}">${t}${S.skuSort === k2 ? (S.skuDesc ? ' ↓' : ' ↑') : ''}</th>`;
    const top = list.slice(0, 60);
    return `<div class="pn b"><h2><span class="bar"></span>三、SKU 追责清单
      <span class="unit">口径：金额</span><span class="n">${num(list.length)} 个 SKU 有供应商责任 · 合计 ${money(A.resp['供应商'].amt)}</span></h2>
      <div class="bd">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:11px;flex-wrap:wrap">
        <input id="skuQ" placeholder="搜索 SKU / 商品名 / 店铺" value="${esc(S.skuQ)}"
          style="background:#f8fafc;border:1px solid var(--line);border-radius:7px;padding:6px 11px;font-size:12.5px;width:240px;outline:none">
        <span class="dm">金额按单据件数均分；点表头可排序 · 显示前 60</span></div>
      <div class="sc"><table class="tb"><thead><tr>
        <th>SKU</th><th>商品名</th><th>店铺</th><th>供应商责任原因</th><th class="num">笔数</th>
        ${th('sup', '供应商责任')}</tr></thead><tbody>`
      + top.map(o => `<tr><td class="mo">${esc(o.sku)}</td>
        <td>${esc((o.name || '-').slice(0, 30))}</td>
        <td class="dm">${esc((o.shop || '-').replace(' -pod', ''))}</td>
        <td>${o.rsub ? `<span class="tag t-sup">${esc(o.rsub)}</span>` : '-'}</td>
        <td class="num">${num(o.n)}</td>
        <td class="num"><b>${money(o.sup)}</b></td></tr>`).join('')
      + `</tbody></table></div>
      <div class="note">这 ${num(list.length)} 个 SKU 的供应商责任合计 <b>${money(A.resp['供应商'].amt)}</b>，可直接作为对账索赔清单。
      供应商映射表尚未接入——提供后本表可增加供应商名称与合同索赔条款列。</div></div></div>`;
  }

  function panelC(A) {
    const cards = STAGES.map(s => {
      const v = A.stage[s];
      const respBreak = Object.entries(A.mx).map(([r, m]) => [r, m[s] || 0]).filter(([, v2]) => v2 > 0)
        .sort((a, b) => b[1] - a[1]).map(([r, v2]) => `${esc(r)} ${money(v2)}`).join(' · ');
      return `<div class="s"><div class="t">${s}</div><div class="d">${esc((D.stage.find(x => x.name === s) || {}).desc || '')}</div>
        <div class="a">${money(v.amt)}</div><div class="p">${pc(v.amt, A.amt)} · ${num(v.n)} 笔</div>
        <div class="in">${respBreak || '—'}</div></div>`;
    }).join('');
    return `<div class="pn c"><h2><span class="bar"></span>四、履约阶段
      <span class="unit">口径：金额</span><span class="n">同一笔退款只落在一个阶段</span></h2>
      <div class="bd"><div class="stg">${cards}</div>
      <div class="note"><b>未发货取消不产生货值损失</b>，是订单流失；真正需要追责的是「在途异常」和「妥投后售后」两段，合计 ${money(A.stage['在途异常'].amt + A.stage['妥投后售后'].amt)}。</div></div></div>`;
  }

  function matrix(A) {
    const rs = RESPS.filter(r => A.mx[r]);
    if (!rs.length) return '';
    const head = STAGES.map(s => `<th>${s}</th>`).join('');
    const body = rs.map(r => {
      const cells = STAGES.map(s => {
        const v = (A.mx[r] || {})[s] || 0;
        const mx = Math.max(...rs.map(r2 => Math.max(...STAGES.map(s2 => (A.mx[r2] || {})[s2] || 0)))) || 1;
        const a = v > 0 ? 0.08 + 0.72 * (v / mx) : 0;
        return `<td style="background:rgba(220,38,38,${a.toFixed(2)})">${v > 0 ? money(v) : '—'}</td>`;
      }).join('');
      const tot = STAGES.reduce((s, x) => s + ((A.mx[r] || {})[x] || 0), 0);
      return `<tr><td><span class="tag t-${RESPT[r]}">${r}</span></td>${cells}<td style="font-weight:700">${money(tot)}</td></tr>`;
    }).join('');
    return `<div class="pn c"><h2><span class="bar"></span>五、责任 × 阶段 交叉
      <span class="unit">口径：金额</span><span class="n">每格为该责任方在该阶段的资损</span></h2>
      <div class="bd"><table class="mx"><thead><tr><th>责任方</th>${head}<th>合计</th></tr></thead><tbody>${body}</tbody></table>
      <div class="note">这张表回答两个问题：<b>谁的责任</b>（看行）、<b>在哪个环节出的</b>（看列）。物流商只会出现在「在途异常」，供应商与客户主要出现在「妥投后售后」。</div></div></div>`;
  }

  function quotes() {
    const ev = D.evidence || {};
    const keys = Object.keys(ev).filter(k => ev[k].length);
    if (!keys.length) return '';
    return `<div class="pn"><h2><span class="bar" style="background:#2563eb"></span>客户原话
      <span class="unit">证据</span><span class="n">按三级问题抽取正文支撑句</span></h2>
      <div class="bd"><div class="qs g2" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">` +
      keys.slice(0, 10).map(k => ev[k].slice(0, 1).map(x =>
        `<div class="q"><div class="h">${esc(k)} · 工单 ${esc(x.t)}${x.sku ? ' · ' + esc(x.sku) : ''}</div>
         <div class="t">${esc(x.e)}</div></div>`).join('')).join('') +
      `</div></div></div>`;
  }

  function detail(rows) {
    const withAmt = rows.filter(r => r[2] > 0).sort((a, b) => b[2] - a[2]).slice(0, 60);
    if (!withAmt.length) return '';
    return `<div class="pn c"><h2><span class="bar"></span>六、退款明细（金额 Top 60）
      <span class="unit">跟随筛选</span><span class="n">共 ${num(rows.filter(r => r[2] > 0).length)} 笔</span></h2>
      <div class="bd"><div class="sc"><table class="tb"><thead><tr>
      <th>工单</th><th>退款日期</th><th>体验域</th><th>三级问题</th><th>责任</th><th class="num">金额</th><th>SKU</th></tr></thead><tbody>`
      + withAmt.map(r => {
        const resp = r[11].length ? dec('resp', r[11][0][0]) : '';
        return `<tr><td class="mo">${esc(r[0])}</td><td class="dm">${esc(r[1] || '-')}</td>
        <td>${dec('dom', r[4]) ? `<span class="tag t-cus">${esc(dec('dom', r[4]))}</span>` : '-'}</td>
        <td>${esc(dec('sub3', r[6]) || '-')}</td>
        <td>${resp ? `<span class="tag t-${RESPT[resp]}">${resp}</span>` : '-'}</td>
        <td class="num"><b>${money2(r[2])}</b></td>
        <td class="mo dm">${esc((r[10] || '').split(',')[0] || '-')}</td></tr>`;
      }).join('') + `</tbody></table></div></div></div>`;
  }

  /* ============= 主渲染 ============= */
  function render() {
    const rows = pick();
    const A = calc(rows);
    const k = D.kpi;
    let h = summary(A, k) + kpis(A, k);
    h += panelA(A);
    h += panelB(A);
    h += panelDetail(A, rows);
    h += panelC(A);
    h += matrix(A);
    h += `<div class="pn c"><h2><span class="bar"></span>退款金额日趋势<span class="unit">口径：金额</span></h2><div class="bd">${trendChart(A.daily)}</div></div>`;
    h += quotes();
    h += detail(rows);
    h += `<div class="note" style="margin:0 0 24px">数据周期 ${S.from} ~ ${S.to}｜来信 ${num(k.mails)} 封 / 归因 ${num(k.attributed)} 单｜退款 ${num(k.refund_records)} 笔 / ${num(k.refund_tickets)} 工单｜生成于 ${D.meta.generated}｜${D.meta.notes[1]}</div>`;
    $('content').innerHTML = h;

    document.querySelectorAll('[data-dom]').forEach(el => el.onclick = () => { S.dom = el.dataset.dom; render(); });
    document.querySelectorAll('[data-resp]').forEach(el => el.onclick = () => { S.resp = el.dataset.resp; render(); });
    document.querySelectorAll('[data-sk]').forEach(el => el.onclick = () => {
      const k2 = el.dataset.sk;
      if (S.skuSort === k2) S.skuDesc = !S.skuDesc; else { S.skuSort = k2; S.skuDesc = true; }
      render();
    });
    const q = $('skuQ');
    if (q) q.oninput = e => { S.skuQ = e.target.value; const v = e.target.value; render(); const n = $('skuQ'); if (n) { n.focus(); n.value = v; } };
  }

  /* ============= 初始化 ============= */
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
    R.forEach(r => { const s = dec('shop', r[7]); if (s) cnt[s] = (cnt[s] || 0) + 1; });
    $('shop').innerHTML = '<option value="all">全部店铺</option>'
      + Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 80).map(([s]) => `<option>${esc(s)}</option>`).join('');
    $('shop').onchange = e => { S.shop = e.target.value; render(); };

    $('reset').onclick = () => {
      S.mode = 'month'; S.from = '2026-11-01'; S.to = '2026-11-30';
      S.shop = 'all'; S.dom = ''; S.resp = '供应商'; S.skuQ = '';
      document.querySelectorAll('.fl [data-mode]').forEach(x => x.classList.toggle('on', x.dataset.mode === 'month'));
      $('shop').value = 'all';
      fill(); render();
    };
    $('badge').textContent = `${D.meta.period} · 生成 ${D.meta.generated}`;
    fill(); render();
  }

  try { init(); } catch (e) { console.error(e); $('content').innerHTML = `<div class="empty">渲染失败：${esc(e.message)}</div>`; }
})();