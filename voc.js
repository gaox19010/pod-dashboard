(() => {
  'use strict';
  const D = window.VOC_DATA || {}, DX = D.dicts || {}, R = D.rows || [], META = D.meta || {}, SM = D.skuMeta || {};
  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dec = (d, i) => (i >= 0 && DX[d] && DX[d][i]) || '';
  const usd = v => '$' + (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  const usd2 = v => '$' + (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = v => (Number(v) || 0).toLocaleString('en-US');
  const pc = (a, b) => (b > 0 ? (a / b * 100).toFixed(1) + '%' : '—');

  const DOMS = ['供应商', '物流商', '客服', '客户', '平台运营'];
  const DC = { '供应商': '#c0392b', '物流商': '#b45309', '客服': '#6d28d9', '客户': '#1e40af', '平台运营': '#0f766e' };
  const TYPES = { complaint: '客诉', inquiry: '咨询', request: '服务请求', noise: '噪音' };
  const TYPE_ORDER = ['complaint', 'inquiry', 'request', 'noise'];
  const TCOL = { '客诉': '#c0392b', '咨询': '#64748b', '服务请求': '#94a3b8', '噪音': '#cbd5e1' };
  const PRE = '发货前';
  const ENT_LABEL = { '物流商': '五级 · 承运商', '供应商': '五级 · SKU', '客服': '五级 · 客服人员', '客户': '五级 · 店铺', '平台运营': '五级 · 店铺' };

  const S = { mode: 'month', from: '2026-11-01', to: '2026-11-30', shop: 'all', dom: '', l2: '', l3: '', tab: 'sup', day: '' };

  /* ---------- 数据 ---------- */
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

  function calc(rows, baseRows) {
    const A = {
      typeN: {}, domN: {}, tree: {}, refund: 0, real: 0, actionable: 0, claimable: 0, preship: 0,
      domReal: {}, domSub: {}, carrier: {}, sku: {}, agent: {}, shopN: {}, countryN: {},
      daily: {}, dailyBase: {}, carTk: 0, carMiss: 0
    };
    DOMS.forEach(d => { A.domN[d] = 0; A.tree[d] = { n: 0, l2: {} }; A.domReal[d] = 0; A.domSub[d] = {}; });

    for (const r of rows) {
      const ty = dec('type', r[4]);
      if (ty) A.typeN[ty] = (A.typeN[ty] || 0) + 1;
      const dom = dec('dom', r[5]);

      if (ty === 'complaint' && dom && dom !== '噪音') {
        A.domN[dom]++;
        const t = A.tree[dom];
        t.n++;
        const l2 = dec('l2', r[6]), l3 = dec('l3', r[7]), l4 = dec('l4', r[8]);
        const b = t.l2[l2] || (t.l2[l2] = { n: 0, l3: {}, ent: {} });
        b.n++;
        const c = b.l3[l3] || (b.l3[l3] = { n: 0, l4: {}, ent: {} });
        c.n++;
        c.l4[l4] = (c.l4[l4] || 0) + 1;
        const en = (r[19] || '') || '未识别';
        c.ent[en] = (c.ent[en] || 0) + 1;
        b.ent[en] = (b.ent[en] || 0) + 1;
      }
      if (r[1]) A.daily[r[1]] = (A.daily[r[1]] || 0) + (ty === 'complaint' ? 1 : 0);
      const sh = dec('shop', r[11]); if (sh) A.shopN[sh] = (A.shopN[sh] || 0) + 1;
      const co = dec('country', r[10]); if (co) A.countryN[co] = (A.countryN[co] || 0) + 1;

      const tTot = r[2] || 0, car = dec('carrier', r[17]), sl = r[20] || [];
      const ks = (r[18] || '').split(',').filter(Boolean);
      let logHit = false;
      for (const a of r[13]) {
        const ad = dec('dom', a[0]), st = dec('stage', a[1]), v = a[2], rs = dec('rsub', a[3]);
        A.refund += v;
        if (st === PRE) { A.preship += v; continue; }
        A.real += v;
        if (ad === '不可归因') continue;
        A.domReal[ad] = (A.domReal[ad] || 0) + v;
        A.domSub[ad][rs] = (A.domSub[ad][rs] || 0) + v;
        if (ad === '供应商' || ad === '物流商' || ad === '客服') A.actionable += v;
        if (ad === '供应商' || ad === '物流商') A.claimable += v;

        if (ad === '物流商') {
          logHit = true;
          if (car) { const o = A.carrier[car] || (A.carrier[car] = { usd: 0, n: 0 }); o.usd += v; o.n++; }
        }
        if (ad === '供应商') {
          if (sl.length) {
            for (const pr of sl) {
              const k = pr[0], sv = pr[1];
              const o = A.sku[k] || (A.sku[k] = { usd: 0, n: 0 });
              o.usd += tTot > 0 ? sv * (v / tTot) : sv / sl.length;
              o.n++;
            }
          } else if (ks.length) {
            for (const k of ks) {
              const o = A.sku[k] || (A.sku[k] = { usd: 0, n: 0 });
              o.usd += v / ks.length; o.n++;
            }
          }
        }
        if (ad === '客服') {
          const ag = dec('agent', r[12]);
          if (ag) { const o = A.agent[ag] || (A.agent[ag] = { usd: 0, n: 0 }); o.usd += v; o.n++; }
        }
      }
      if (logHit) { if (car) A.carTk++; else A.carMiss++; }
    }
    return A;
  }

  /* 日趋势基数：单日筛选时仍展示全月，保证可回溯 */
  function baseDaily() {
    const o = {};
    for (const r of R) {
      if (!r[1] || r[1] < '2026-11-01' || r[1] > '2026-11-30') continue;
      if (S.shop !== 'all' && dec('shop', r[11]) !== S.shop) continue;
      if (dec('type', r[4]) === 'complaint') o[r[1]] = (o[r[1]] || 0) + 1;
    }
    return o;
  }

  /* ---------- 组件 ---------- */
  function bars(items, total, color, o) {
    o = o || {};
    if (!items.length) return '<div class="empty">无数据</div>';
    const max = Math.max(...items.map(i => i[1])) || 1;
    return '<div class="bl">' + items.map(it => {
      const [nm, v, n, key, sub] = it;
      const on = o.hl && o.hl === key ? ' on' : '';
      return `<div class="r${on}"${o.attr ? ` ${o.attr}="${esc(key)}"` : ''}>
        <div class="nm" title="${esc(nm || '—')}">${esc(nm || '—')}${sub ? `<s>${esc(sub)}</s>` : ''}</div>
        <div class="tk"><div class="fl" style="width:${Math.max(1.2, v / max * 100)}%;background:${typeof color === 'function' ? color(nm) : color}"></div></div>
        <div class="mt"><b>${o.money ? usd(v) : num(v)}</b>${n != null ? ' · ' + num(n) + (o.unit || '单') : ''}${total ? ' · ' + pc(v, total) : ''}</div>
      </div>`;
    }).join('') + '</div>';
  }

  /* 日趋势：带数字、可点选 */
  function trend(daily) {
    const ks = Object.keys(daily).sort();
    if (!ks.length) return '<div class="empty">无数据</div>';
    const mx = Math.max(...ks.map(k => daily[k])) || 1;
    return `<div class="trs">${ks.map((k, i) => {
      const v = daily[k], on = S.from === k && S.to === k ? ' on' : '';
      return `<div class="tcol${on}" data-day="${k}" title="${k} · ${v} 单客诉">
        <span class="tv">${v}</span>
        <span class="tb"><i style="height:${Math.max(3, v / mx * 100)}%"></i></span>
        <span class="td">${i % 5 === 0 ? k.slice(5) : ''}</span>
      </div>`;
    }).join('')}</div>`;
  }

  /* ---------- 板块一 ---------- */
  function sec1(A) {
    const tot = Object.values(A.typeN).reduce((a, b) => a + b, 0);
    const items = TYPE_ORDER.filter(t => A.typeN[t]).map(t => [TYPES[t], A.typeN[t], null, t]);
    const shops = Object.entries(A.shopN).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => [k.replace(' -pod', ''), v, null, k]);
    const cos = Object.entries(A.countryN).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => [k, v, null, k]);
    const comp = A.typeN['complaint'] || 0;
    const kp = [
      ['已归因工单', num(tot), `POD 来信 ${num(META.ticket_total)} 单 · 覆盖率 ${META.coverage}%`, ''],
      ['客诉工单', num(comp), `占已归因 ${pc(comp, tot)} · 占 11 月 POD 订单 ${pc(comp, META.nov_orders || 0)}`, 'acc'],
      ['咨询工单', num(A.typeN['inquiry'] || 0), '仅询问进度或政策，未表达不满', ''],
      ['服务请求', num(A.typeN['request'] || 0), '改地址、取消、改单等履约前操作', ''],
    ];
    const isDay = S.from === S.to;
    return `<div class="sec" id="s1">
      <div class="sec-h"><span class="n">1</span><h2>工单构成</h2>
        <span class="sub">客户来信按诉求性质归类，先界定分析口径</span><span class="tag">口径：工单数</span></div>
      <div class="k4">${kp.map(([a, b, c, cls]) => `<div class="kp ${cls}"><div class="k">${a}</div><div class="v">${b}</div><div class="s">${esc(c)}</div></div>`).join('')}</div>

      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>诉求性质构成</h3><span class="u">工单数</span><span class="r">合计 ${num(tot)} 单</span></div>
        <div class="cd-b">${bars(items, tot, n => TCOL[n] || '#94a3b8')}
          <div class="nt">客诉是唯一需要归因与追偿的部分。咨询与服务请求合计 ${pc((A.typeN['inquiry'] || 0) + (A.typeN['request'] || 0), tot)}，
            客户并未表达不满，<b>不计入客诉结构</b>。噪音为广告、退信与系统通知。</div></div>
      </div>

      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>客诉量日趋势</h3><span class="u">客诉件数</span>
          <span class="r">${isDay ? `已选 ${S.from.slice(5)} · <b class="lk" data-day="${S.from}">取消筛选</b>` : '点击任一柱体可筛选该日'}</span></div>
        <div class="cd-b">${trend(baseDaily())}</div>
      </div>

      <div class="g2">
        <div class="cd"><div class="cd-h"><h3>店铺分布 TOP 10</h3><span class="u">工单数</span></div>
          <div class="cd-b">${bars(shops, tot, '#3b82f6')}</div></div>
        <div class="cd"><div class="cd-h"><h3>目的国分布 TOP 10</h3><span class="u">工单数</span></div>
          <div class="cd-b">${bars(cos, tot, '#0f766e')}</div></div>
      </div>
    </div>`;
  }

  /* ---------- 板块二 ---------- */
  function sec2(A, rows) {
    const tot = Object.values(A.domN).reduce((a, b) => a + b, 0);
    const items = DOMS.filter(d => A.domN[d]).map(d => [d, A.domN[d], null, d]).sort((a, b) => b[1] - a[1]);
    const dom = S.dom || (items[0] ? items[0][0] : '');
    const t = A.tree[dom] || { n: 0, l2: {} };
    const l2i = Object.entries(t.l2).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => [k, v.n, null, k]);
    const curL2 = S.l2 && t.l2[S.l2] ? S.l2 : (l2i[0] ? l2i[0][0] : '');
    const n2 = t.l2[curL2] || { n: 0, l3: {} };
    const l3i = Object.entries(n2.l3).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => [k, v.n, null, k]);
    const curL3 = S.l3 && n2.l3[S.l3] ? S.l3 : (l3i[0] ? l3i[0][0] : '');
    const n3 = n2.l3[curL3] || { n: 0, l4: {}, ent: {} };
    const l4i = Object.entries(n3.l4).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, null, k]);

    const isSku = dom === '供应商';
    const enti = Object.entries(n2.ent || n3.ent)
      .filter(([k]) => !/未导出|未上传|未匹配|未识别/.test(k))
      .sort((a, b) => b[1] - a[1]).slice(0, 16).map(([k, v]) => {
      if (isSku && k !== '未识别') {
        const m = SM[k] || [];
        return [k, v, null, k, (m[0] || '').slice(0, 26)];
      }
      return [k, v, null, k];
    });
    const nEnt = enti.reduce((s, x) => s + x[1], 0);
    const GAPRE = /未导出|未上传|未匹配|未识别/;

    const det = rows.filter(r => dec('type', r[4]) === 'complaint' && dec('dom', r[5]) === dom).slice(0, 40);
    const compTot = rows.filter(r => dec('type', r[4]) === 'complaint').length;

    const kpi = [['客诉总量', num(tot), `占已归因工单 ${pc(tot, compTot + (rows.filter(r => dec('type', r[4]) && dec('type', r[4]) !== 'complaint').length))}`, 'acc']]
      .concat(items.slice(0, 3).map(x => [x[0] + '责任', num(x[1]), `占客诉 ${pc(x[1], tot)}`, '']));

    return `<div class="sec" id="s2">
      <div class="sec-h"><span class="n">2</span><h2>客诉结构</h2>
        <span class="sub">按客诉责任方划分，逐级穿透至可执行实体</span><span class="tag">口径：客诉件数</span></div>
      <div class="k4">${kpi.map(([a, b, c, cls]) => `<div class="kp ${cls}"><div class="k">${a}</div><div class="v">${b}</div><div class="s">${esc(c)}</div></div>`).join('')}</div>

      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>客诉责任方分布</h3><span class="u">客诉件数</span>
          <span class="r">合计 ${num(tot)} 单 · 点击切换下钻</span></div>
        <div class="cd-b">${bars(items, tot, n => DC[n], { attr: 'data-dom', hl: dom })}
          <div class="nt">五个责任方<b>互斥且穷尽</b>：每单客诉只归属一个责任方，合计等于客诉总量。
            客服责任指客诉对象即为服务本身（承诺未兑现、长期不回复、态度推诿）。</div></div>
      </div>

      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>${esc(dom)} · 问题穿透</h3><span class="u">客诉件数</span>
          <span class="r">二至四级文本归因 · 五级落到${esc((ENT_LABEL[dom] || '实体').replace('五级 · ', ''))}</span></div>
        <div class="cd-b">
          <div class="crumb"><span class="p a">${esc(dom)}</span><i>›</i>
            <span class="p b">${esc(curL2 || '—')}</span><i>›</i><span class="p">${esc(curL3 || '—')}</span></div>
          <div class="casc">
            <div><div class="ch">二级 · 问题大类</div>${bars(l2i, t.n, DC[dom], { attr: 'data-l2', hl: curL2 })}</div>
            <div><div class="ch">三级 · 具体问题</div>${bars(l3i, n2.n, '#7da2e8', { attr: 'data-l3', hl: curL3 })}</div>
            <div><div class="ch">四级 · 具体表现</div>${bars(l4i, n3.n, '#a9c1f0')}</div>
          </div>
          <div class="entbox">
            <div class="ch">${esc(ENT_LABEL[dom] || '五级 · 实体')}<span class="hint">—— 当前「${esc(curL2 || '全部')}」下的实体分布，按件数降序</span></div>
            ${bars(enti, nEnt, '#475569')}
          </div>
        </div>
      </div>

      <div class="cd"><div class="cd-h"><h3>客诉明细 · ${esc(dom)}</h3><span class="u">可核查</span>
        <span class="r">显示 ${det.length} 条 · 工单号可在回邮系统反查</span></div>
        <div class="cd-b" style="padding-top:12px">
        <div class="tw"><table class="tb"><thead><tr>
          <th>工单号</th><th>日期</th><th>店铺</th><th>二级</th><th>三级</th><th>四级</th><th>五级实体</th><th>客户原话</th>
        </tr></thead><tbody>${det.map(r => `<tr>
          <td class="mono">${esc(r[0])}</td>
          <td class="dim">${esc(r[1] || '—')}</td>
          <td class="dim">${esc(dec('shop', r[11]).replace(' -pod', '') || '—')}</td>
          <td>${esc(dec('l2', r[6]))}</td>
          <td>${esc(dec('l3', r[7]))}</td>
          <td class="dim">${esc(dec('l4', r[8]))}</td>
          <td class="mono dim">${esc(r[19] || '—')}</td>
          <td style="max-width:300px;font-size:11.5px;color:var(--mut)">${esc((r[14] || '').slice(0, 80))}</td>
        </tr>`).join('')}</tbody></table></div></div></div>
    </div>`;
  }

  /* ---------- 板块三 ---------- */
  function sec3(A, rows) {
    const doms = DOMS.filter(d => A.domReal[d] > 0).map(d => [d, A.domReal[d], null, d]).sort((a, b) => b[1] - a[1]);
    const cur = S.tab && A.domReal[S.tab] > 0 ? S.tab : (doms[0] ? doms[0][0] : '供应商');
    const curAmt = A.domReal[cur] || 0;

    const kp = [
      ['退款总额', usd(A.refund), `含发货前取消 ${usd(A.preship)}，非真实损失`, ''],
      ['真实资损', usd(A.real), '已交运后退款，货值与运费沉没', 'loss'],
      ['可干预资损', usd(A.actionable), '责任方可追溯：供应商 / 物流商 / 客服', 'loss'],
      ['可追偿金额', usd(A.claimable), '供应商 + 物流商，可对外索赔', 'acc'],
    ];

    let entity = '';
    if (cur === '物流商') {
      const it = Object.entries(A.carrier).sort((a, b) => b[1].usd - a[1].usd)
        .map(([k, v]) => [k, v.usd, v.n, k]);
      const known = it.reduce((s, x) => s + x[1], 0);
      const missPct = curAmt ? (1 - known / curAmt) * 100 : 0;
      entity = `<div class="cd"><div class="cd-h"><h3>承运商资损归集</h3><span class="u">美元</span>
        <span class="r">可归集 ${usd(known)} / ${usd(curAmt)} · 按金额降序</span></div><div class="cd-b">
        ${bars(it, known, '#b45309', { money: true })}
        <div class="nt">物流商责任最终落到<b>具体承运商</b>，每一行都是可发起索赔的主体，按资损金额从高到低排序。
          承运商按运单号确定：优先用订单承运商，订单缺失时从客户或客服正文里抓运单号匹配马帮运单库。
          另有 <b>${usd(curAmt - known)}（${missPct.toFixed(1)}%）</b>找不到承运商，不入图，需补单号后才能索赔。</div></div></div>`;
    } else if (cur === '供应商') {
      const all = Object.entries(A.sku).sort((a, b) => b[1].usd - a[1].usd);
      const it = all.slice(0, 20);
      entity = `<div class="cd"><div class="cd-h"><h3>SKU 资损归集 TOP 20</h3><span class="u">美元</span>
        <span class="r">共 ${num(all.length)} 个 SKU · 合计 ${usd(curAmt)}</span></div>
        <div class="cd-b" style="padding-top:12px"><div class="tw"><table class="tb"><thead><tr>
        <th>SKU</th><th>商品名称</th><th>店铺</th><th class="num">资损单量</th><th class="num">资损金额</th><th class="num">参考单价</th><th class="num">资损金额/单价</th></tr></thead><tbody>
        ${it.map(([k, v]) => {
          const m = SM[k] || [];
          const up = Number(m[2]) || 0;
          return `<tr><td class="mono">${esc(k)}</td>
            <td>${esc((m[0] || '—').slice(0, 40))}</td>
            <td class="dim">${esc((m[1] || '—').replace(' -pod', ''))}</td>
            <td class="num">${num(v.n)}</td>
            <td class="num amt loss">${usd2(v.usd)}</td>
            <td class="num dim">${up ? usd2(up) : '—'}</td>
            <td class="num">${up ? (v.usd / up).toFixed(1) + ' 件' : '—'}</td></tr>`;
        }).join('')}</tbody></table></div>
        <div class="nt">供应商责任最终落到<b>具体 SKU</b>：这是向工厂对账、改款、改描述的入口。
          金额按订单明细的<b>实际货值（单价 × 件数）占比</b>分摊，不再按件数均分，所以与真实订单金额一致。
          <b>资损金额/单价</b>即相当于多少件货值，便于判断一个链接到底亏了几件。
          接入供应商映射后可追加供应商名称与合同条款列。</div></div></div>`;
    } else if (cur === '客服') {
      const it = Object.entries(A.agent).sort((a, b) => b[1].usd - a[1].usd).slice(0, 15).map(([k, v]) => [k, v.usd, v.n, k]);
      entity = `<div class="cd"><div class="cd-h"><h3>客服人员让利归集</h3><span class="u">美元</span>
        <span class="r">合计 ${usd(curAmt)}</span></div><div class="cd-b">
        ${bars(it, curAmt, '#6d28d9', { money: true })}
        <div class="nt">政策外让利＝客户自身原因（买错尺码、改主意、以差评施压）却给了 100% 全额退款，
          按政策只需安抚 ${META.policy_max}%，超出部分记在客服。发货前取消给全额属正常流程，不计入。
          <b>注意口径差异：</b>这 ${usd(curAmt)} 来自 176 单退款工单，与板块二的 69 单客服服务投诉<b>不是同一批</b>——
          前者是钱（多退了），后者是态度与时效（没退钱）。</div></div></div>`;
    } else {
      const it = Object.entries(A.domSub[cur] || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, null, k]);
      entity = `<div class="cd"><div class="cd-h"><h3>${esc(cur)} · 资损构成</h3><span class="u">美元</span>
        <span class="r">合计 ${usd(curAmt)}</span></div>
        <div class="cd-b">${bars(it, curAmt, DC[cur], { money: true })}</div></div>`;
    }

    // 明细：实体列随责任方切换
    const det = rows.filter(r => r[13].some(a => dec('stage', a[1]) !== PRE && dec('dom', a[0]) === cur))
      .sort((a, b) => b[2] - a[2]).slice(0, 50);
    const entCol = { '物流商': '承运商', '供应商': 'SKU', '客服': '客服人员', '客户': '店铺', '平台运营': '店铺' }[cur] || '实体';
    const entVal = r => {
      if (cur === '物流商') return dec('carrier', r[17]) || dec('logent', r[21]) || '未识别';
      if (cur === '供应商') return (r[18] || '').split(',')[0] || '—';
      if (cur === '客服') return dec('agent', r[12]) || '—';
      return dec('shop', r[11]).replace(' -pod', '') || r[19] || '—';
    };

    return `<div class="sec" id="s3">
      <div class="sec-h"><span class="n">3</span><h2>可干预资损</h2>
        <span class="sub">只统计已交运后退款、且有明确责任方可追溯的金额</span><span class="tag">口径：美元</span></div>
      <div class="k4">${kp.map(([a, b, c, cls]) => `<div class="kp ${cls}"><div class="k">${a}</div><div class="v">${b}</div><div class="s">${esc(c)}</div></div>`).join('')}</div>

      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>资损归因</h3><span class="u">美元</span>
          <span class="r">仅含已交运 · 点击责任方切换实体归集</span></div>
        <div class="cd-b">
          <div class="stg3" style="margin-bottom:14px">
            <div class="sg"><div class="t">退款总额</div><div class="v">${usd(A.refund)}</div>
              <div class="d">全部退款登记，其中 ${usd(A.preship)} 为发货前取消</div></div>
            <div class="sg ls"><div class="t">真实资损（已交运）</div><div class="v">${usd(A.real)}</div>
              <div class="d">货值与运费已沉没，占退款总额 ${pc(A.real, A.refund)}</div></div>
            <div class="sg hi"><div class="t">可干预资损</div><div class="v">${usd(A.actionable)}</div>
              <div class="d">占真实资损 ${pc(A.actionable, A.real)}，客户自身原因不可干预</div></div>
          </div>
          ${bars(doms, A.real, n => DC[n], { attr: 'data-tab', hl: cur, money: true })}
          <div class="nt"><b>口径差异：</b>板块二按<b>件数</b>统计，每单客诉只归一个主责任方；板块三按<b>金额</b>统计，
            一笔退款可能拆到两个责任方（如客户原因全额退款，20% 计客户、80% 计客服），因此金额口径下的件数会比件数口径多。
            <b>为什么只算已交运：</b>发货前取消只退回客户款项，未产生货值与运费损失，属订单流失；
            已交运后退款，货已在途或已签收，货值与运费无法收回，才是真实资损。
            <b>为什么区分可干预：</b>客户自身原因（买错尺码、改主意）不可干预，只有供应商、物流商、客服三方的问题可追溯改进。</div>
        </div>
      </div>

      ${entity}

      <div class="cd"><div class="cd-h"><h3>资损明细 · ${esc(cur)}</h3><span class="u">可核查</span>
        <span class="r">金额 TOP ${det.length} · 工单号可反查</span></div>
        <div class="cd-b" style="padding-top:12px">
        <div class="tw"><table class="tb"><thead><tr>
          <th>工单号</th><th>退款日期</th><th>${esc(entCol)}</th><th>责任原因</th><th class="num">该单退款</th><th class="num">计入${esc(cur)}</th>
        </tr></thead><tbody>${det.map(r => {
          const last = r[13].filter(a => dec('stage', a[1]) !== PRE && dec('dom', a[0]) === cur);
          const amt = last.reduce((s, a) => s + a[2], 0);
          const rs = last.length ? dec('rsub', last[0][3]) : '';
          return `<tr><td class="mono">${esc(r[0])}</td>
            <td class="dim">${esc(r[1] || '—')}</td>
            <td class="mono dim">${esc(entVal(r))}</td>
            <td>${esc(rs || '—')}</td>
            <td class="num dim">${usd2(r[2])}</td>
            <td class="num amt loss">${usd2(amt)}</td></tr>`;
        }).join('')}</tbody></table></div></div></div>
    </div>`;
  }

  /* ---------- 渲染 ---------- */
  function render() {
    const rows = pick();
    const A = calc(rows);
    $('content').innerHTML = sec1(A) + sec2(A, rows) + sec3(A, rows) +
      `<div class="nt" style="margin-bottom:28px">POD 口径（已剔除 Lsaas 等非 POD 工单 ${num(META.lsaas_excluded || 0)} 单）｜数据周期 ${S.from} ~ ${S.to}｜
        金额单位 USD（退款登记表为订单原币，已按币种折算）｜归因覆盖 ${META.coverage}%（${num(META.attributed)} / ${num(META.ticket_total)} 工单）｜生成于 ${META.generated}</div>`;

    document.querySelectorAll('[data-dom]').forEach(el => el.onclick = () => {
      S.dom = el.dataset.dom; S.l2 = ''; S.l3 = ''; render();
    });
    document.querySelectorAll('[data-l2]').forEach(el => el.onclick = () => { S.l2 = el.dataset.l2; S.l3 = ''; render(); });
    document.querySelectorAll('[data-l3]').forEach(el => el.onclick = () => { S.l3 = el.dataset.l3; render(); });
    document.querySelectorAll('[data-tab]').forEach(el => el.onclick = () => { S.tab = el.dataset.tab; render(); });
    document.querySelectorAll('.trs [data-day], .lk[data-day]').forEach(el => el.onclick = () => {
      const d = el.dataset.day;
      if (S.from === d && S.to === d) { S.from = '2026-11-01'; S.to = '2026-11-30'; }
      else { S.from = d; S.to = d; }
      render();
    });
    document.querySelectorAll('.filters .seg [data-dom]').forEach(el =>
      el.classList.toggle('on', (el.dataset.dom || '') === (S.dom || '')));
  }

  function init() {
    const weeks = [['W1', '2026-11-01', '2026-11-07'], ['W2', '2026-11-08', '2026-11-14'],
      ['W3', '2026-11-15', '2026-11-21'], ['W4', '2026-11-22', '2026-11-30']];
    function fill() {
      if (S.mode === 'month') $('period').innerHTML = '<option value="m">2026-11 全月</option>';
      else if (S.mode === 'week') {
        $('period').innerHTML = weeks.map(w => `<option value="${w[1]}_${w[2]}">${w[0]} ${w[1].slice(5)}–${w[2].slice(5)}</option>`).join('');
        S.from = weeks[0][1]; S.to = weeks[0][2];
      } else $('period').innerHTML = '<option value="c">自定义</option>';
      $('customWrap').hidden = S.mode !== 'custom';
      $('start').value = S.from; $('end').value = S.to;
    }
    document.querySelectorAll('.seg [data-mode]').forEach(b => b.onclick = () => {
      document.querySelectorAll('.seg [data-mode]').forEach(x => x.classList.remove('on'));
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
      S.shop = 'all'; S.dom = ''; S.l2 = ''; S.l3 = ''; S.tab = 'sup';
      document.querySelectorAll('.seg [data-mode]').forEach(x => x.classList.toggle('on', x.dataset.mode === 'month'));
      $('shop').value = 'all'; fill(); render();
    };
    $('badge').textContent = `${META.period} · 生成 ${META.generated}`;
    fill(); render();
  }

  try { init(); } catch (e) { console.error(e); $('content').innerHTML = `<div class="empty">渲染失败：${esc(e.message)}</div>`; }
})();
