(() => {
  'use strict';
  const D = window.VOC_DATA || {}, DX = D.dicts || {}, R = D.rows || [], META = D.meta || {};
  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dec = (d, i) => (i >= 0 && DX[d] && DX[d][i]) || '';
  const usd = v => '$' + (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  const usd2 = v => '$' + (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = v => (Number(v) || 0).toLocaleString('en-US');
  const pc = (a, b) => (b > 0 ? (a / b * 100).toFixed(1) + '%' : '—');

  const DOMS = ['供应商', '物流商', '客服', '客户', '平台运营'];
  const DC = { '供应商': '#c0392b', '物流商': '#b45309', '客服': '#6d28d9', '客户': '#1e40af', '平台运营': '#0f766e' };
  const TC = { '供应商': 'sup', '物流商': 'log', '客服': 'cs', '客户': 'cus', '平台运营': 'ops' };
  const TYPES = { complaint: '客诉', inquiry: '咨询', request: '服务请求', noise: '噪音' };
  const TYPE_ORDER = ['complaint', 'inquiry', 'request', 'noise'];
  const STAGE_PRESHIP = '发货前';

  const S = { mode: 'month', from: '2026-11-01', to: '2026-11-30', shop: 'all', dom: '', l2: '', l3: '', tab: 'sup', q: '' };

  /* ---------------- 数据 ---------------- */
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

  function calc(rows) {
    const A = {
      typeN: {}, domN: {}, tree: {},
      refund: 0, real: 0, actionable: 0, claimable: 0, preship: 0,
      domReal: {}, domSub: {}, carrier: {}, sku: {}, agent: {},
      shopN: {}, countryN: {}, daily: {}, late: 0, dup: 0, mis: 0, claims: 0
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
        const l2 = dec('l2', r[6]), l3 = dec('l3', r[7]), l4 = dec('l4', r[8]), sc = dec('scene', r[9]);
        const b = t.l2[l2] || (t.l2[l2] = { n: 0, l3: {} });
        b.n++;
        const c = b.l3[l3] || (b.l3[l3] = { n: 0, l4: {}, scene: {} });
        c.n++;
        c.l4[l4] = (c.l4[l4] || 0) + 1;
        if (sc && sc !== '未知') c.scene[sc] = (c.scene[sc] || 0) + 1;
      }
      if (r[1]) A.daily[r[1]] = (A.daily[r[1]] || 0) + (ty === 'complaint' ? 1 : 0);
      const sh = dec('shop', r[11]); if (sh) A.shopN[sh] = (A.shopN[sh] || 0) + 1;
      const co = dec('country', r[10]); if (co) A.countryN[co] = (A.countryN[co] || 0) + 1;
      if (r[15] > 9) A.late++;
      if (r[16] > 1) A.dup++;

      // 金额
      const ks = (r[18] || '').split(',').filter(Boolean);
      const car = dec('carrier', r[17]);
      for (const a of r[13]) {
        const ad = dec('dom', a[0]), st = dec('stage', a[1]), v = a[2], rs = dec('rsub', a[3]);
        A.refund += v;
        const isPre = st === STAGE_PRESHIP;
        if (isPre) A.preship += v;
        else {
          A.real += v;
          if (ad !== '不可归因') {
            A.domReal[ad] = (A.domReal[ad] || 0) + v;
            A.domSub[ad][rs] = (A.domSub[ad][rs] || 0) + v;
          }
          if (ad === '供应商' || ad === '物流商' || ad === '客服') A.actionable += v;
          if (ad === '供应商' || ad === '物流商') A.claimable += v;

          if (ad === '物流商' && car) {
            const o = A.carrier[car] || (A.carrier[car] = { usd: 0, n: 0 });
            o.usd += v; o.n++;
          }
          if (ad === '供应商' && ks.length) {
            for (const k of ks) {
              const o = A.sku[k] || (A.sku[k] = { usd: 0, n: 0 });
              o.usd += v / ks.length; o.n++;
            }
          }
          if (ad === '客服') {
            const ag = dec('agent', r[12]);
            if (ag) { const o = A.agent[ag] || (A.agent[ag] = { usd: 0, n: 0 }); o.usd += v; o.n++; }
          }
        }
      }
    }
    return A;
  }

  /* ---------------- 组件 ---------------- */
  function bars(items, total, color, o) {
    o = o || {};
    if (!items.length) return '<div class="empty">无数据</div>';
    const max = Math.max(...items.map(i => i[1])) || 1;
    return '<div class="bl">' + items.map(it => {
      const [nm, v, n, key] = it;
      const on = o.hl && o.hl === key ? ' on' : '';
      return `<div class="r${on}"${o.attr ? ` ${o.attr}="${esc(key)}"` : ''}>
        <div class="nm" title="${esc(nm || '—')}">${esc(nm || '—')}</div>
        <div class="tk"><div class="fl" style="width:${Math.max(1.2, v / max * 100)}%;background:${typeof color === 'function' ? color(nm) : color}"></div></div>
        <div class="mt"><b>${o.money ? usd(v) : num(v)}</b>${n != null ? ' · ' + num(n) + (o.unit || '单') : ''}${total ? ' · ' + pc(v, total) : ''}</div>
      </div>`;
    }).join('') + '</div>';
  }

  function spark(daily) {
    const ks = Object.keys(daily).sort();
    if (ks.length < 2) return '';
    const W = 600, H = 44, P = 3;
    const m = Math.max(...ks.map(k => daily[k])) || 1;
    const st = (W - P * 2) / (ks.length - 1);
    let d = '', ar = '';
    ks.forEach((k, i) => {
      const x = P + st * i, y = H - P - (daily[k] / m) * (H - P * 2);
      d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1) + ' ';
    });
    ar = `M${W - P} ${H} L${W - P} ${(H - P - (daily[ks[ks.length - 1]] / m) * (H - P * 2)).toFixed(1)} `
      + d.replace(/^M/, 'L') + ` L${P} ${H} Z`;
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <path d="${ar}" fill="rgba(59,130,246,.10)"/><path d="${d}" fill="none" stroke="#3b82f6" stroke-width="1.6"/></svg>`;
  }

  /* ---------------- 板块一：工单构成 ---------------- */
  function sec1(A) {
    const tot = Object.values(A.typeN).reduce((a, b) => a + b, 0);
    const items = TYPE_ORDER.filter(t => A.typeN[t]).map(t => [TYPES[t], A.typeN[t], null, t]);
    const shops = Object.entries(A.shopN).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => [k.replace(' -pod', ''), v, null, k]);
    const cos = Object.entries(A.countryN).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => [k, v, null, k]);
    const kp = [
      ['已归因工单', num(tot), `全部来信 ${num(META.ticket_total)} 单 · 覆盖率 ${META.coverage}%`, ''],
      ['客诉工单', num(A.typeN['complaint'] || 0),
        `占已归因 ${pc(A.typeN['complaint'] || 0, tot)} · 占 11 月订单 ${pc(A.typeN['complaint'] || 0, META.nov_orders || 0)}`, 'acc'],
      ['咨询工单', num(A.typeN['inquiry'] || 0), '仅询问进度或政策，未表达不满', ''],
      ['服务请求', num(A.typeN['request'] || 0), '改地址、取消、改单等履约前操作', ''],
    ];
    return `<div class="sec" id="s1">
      <div class="sec-h"><span class="n">1</span><h2>工单构成</h2>
        <span class="sub">客户来信按诉求性质归类，先界定分析口径</span><span class="tag">口径：工单数</span></div>
      <div class="k4">${kp.map(([a, b, c, cls]) => `<div class="kp ${cls}"><div class="k">${a}</div><div class="v">${b}</div><div class="s">${esc(c)}</div></div>`).join('')}</div>
      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>诉求性质构成</h3><span class="u">工单数</span>
          <span class="r">合计 ${num(tot)} 单</span></div>
        <div class="cd-b">
          <div class="g3c">
            <div>${bars(items, tot, n => ({ '客诉': '#c0392b', '咨询': '#64748b', '服务请求': '#94a3b8', '噪音': '#cbd5e1' }[n] || '#94a3b8'))}
              <div class="nt">客诉是唯一需要归因与追偿的部分；咨询与服务请求虽占 ${pc((A.typeN['inquiry'] || 0) + (A.typeN['request'] || 0), tot)}，
                但客户并未表达不满，<b>不计入客诉结构</b>。噪音为广告、退信与系统通知。</div></div>
            <div><div class="ch" style="font-size:11px;font-weight:700;color:var(--dim);letter-spacing:.6px;margin-bottom:8px">客诉量日趋势</div>
              ${spark(A.daily)}
              <div style="font-size:11px;color:var(--dim);margin-top:4px">${Object.keys(A.daily).length} 天 · 按来信日期统计</div></div>
          </div>
        </div>
      </div>
      <div class="g2">
        <div class="cd"><div class="cd-h"><h3>店铺分布 TOP 10</h3><span class="u">工单数</span></div>
          <div class="cd-b">${bars(shops, tot, '#3b82f6')}</div></div>
        <div class="cd"><div class="cd-h"><h3>目的国分布 TOP 10</h3><span class="u">工单数</span></div>
          <div class="cd-b">${bars(cos, tot, '#0f766e')}</div></div>
      </div>
    </div>`;
  }

  /* ---------------- 板块二：客诉结构 ---------------- */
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
    const n3 = n2.l3[curL3] || { n: 0, l4: {}, scene: {} };
    const l4i = Object.entries(n3.l4).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, null, k]);
    const sc = Object.entries(n3.scene).sort((a, b) => b[1] - a[1]).slice(0, 14);

    // 明细
    const det = rows.filter(r => dec('type', r[4]) === 'complaint' && dec('dom', r[5]) === dom).slice(0, 60);

    const kp = [
      ['客诉总量', num(tot), `占工单 ${pc(tot, rows.filter(r => dec('type', r[4])).length)}`, 'acc'],
      ...items.slice(0, 3).map(x => [x[0] + '责任客诉', num(x[1]), `占客诉 ${pc(x[1], tot)}`, '']),
    ];

    return `<div class="sec" id="s2">
      <div class="sec-h"><span class="n">2</span><h2>客诉结构</h2>
        <span class="sub">按客诉责任方划分，逐级穿透到具体问题表现</span><span class="tag">口径：客诉件数</span></div>
      <div class="k4">${kp.map(([a, b, c, cls]) => `<div class="kp ${cls}"><div class="k">${a}</div><div class="v">${b}</div><div class="s">${esc(c)}</div></div>`).join('')}</div>

      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>客诉责任方分布</h3><span class="u">客诉件数</span>
          <span class="r">合计 ${num(tot)} 单 · 点击可切换下钻</span></div>
        <div class="cd-b">${bars(items, tot, n => DC[n], { attr: 'data-dom', hl: dom })}
          <div class="nt">五个责任方<b>互斥且穷尽</b>：每单客诉只归属一个责任方，合计等于客诉总量。
            客服责任指客户投诉的对象即为服务处理本身（承诺未兑现、长期不回复、态度推诿）。</div></div>
      </div>

      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>${esc(dom)} · 问题穿透</h3><span class="u">客诉件数</span>
          <span class="r">四级文本归因 + 五级场景</span></div>
        <div class="cd-b">
          <div class="crumb"><span class="p a">${esc(dom)}</span><i>›</i>
            <span class="p b">${esc(curL2 || '—')}</span><i>›</i>
            <span class="p">${esc(curL3 || '—')}</span></div>
          <div class="casc">
            <div><div class="ch">二级 · 问题大类</div>${bars(l2i, t.n, DC[dom], { attr: 'data-l2', hl: curL2 })}</div>
            <div><div class="ch">三级 · 具体问题</div>${bars(l3i, n2.n, '#7da2e8', { attr: 'data-l3', hl: curL3 })}</div>
            <div><div class="ch">四级 · 具体表现</div>${bars(l4i, n3.n, '#a9c1f0')}
              ${sc.length ? `<div class="ch" style="margin-top:15px">五级 · 场景维度</div>
              <div class="chips">${sc.map(([k, v]) => `<span class="chip">${esc(k)}<b>${v}</b></span>`).join('')}</div>` : ''}</div>
          </div>
        </div>
      </div>

      <div class="cd"><div class="cd-h"><h3>客诉明细 · ${esc(dom)}</h3><span class="u">可核查</span>
        <span class="r">显示 ${det.length} 条，工单号可在回邮系统反查</span></div>
        <div class="cd-b" style="padding-top:12px">
        <div class="tw"><table class="tb"><thead><tr>
          <th>工单号</th><th>日期</th><th>店铺</th><th>二级</th><th>三级</th><th>四级</th><th>客户原话</th>
        </tr></thead><tbody>${det.map(r => `<tr>
          <td class="mono">${esc(r[0])}</td>
          <td class="dim">${esc(r[1] || '—')}</td>
          <td class="dim">${esc(dec('shop', r[11]).replace(' -pod', '') || '—')}</td>
          <td>${esc(dec('l2', r[6]))}</td>
          <td>${esc(dec('l3', r[7]))}</td>
          <td class="dim">${esc(dec('l4', r[8]))}</td>
          <td style="max-width:340px;font-size:11.5px;color:var(--mut)">${esc((r[14] || '').slice(0, 88))}</td>
        </tr>`).join('')}</tbody></table></div></div></div>
    </div>`;
  }

  /* ---------------- 板块三：可干预资损 ---------------- */
  function sec3(A, rows) {
    const doms = DOMS.filter(d => A.domReal[d] > 0).map(d => [d, A.domReal[d], null, d]).sort((a, b) => b[1] - a[1]);
    const cur = S.tab && A.domReal[S.tab] > 0 ? S.tab : (doms[0] ? doms[0][0] : '供应商');

    const kp = [
      ['退款总额', usd(A.refund), `含发货前取消 ${usd(A.preship)}，非真实损失`, ''],
      ['真实资损', usd(A.real), `已交运后退款，货值与运费沉没`, 'loss'],
      ['可干预资损', usd(A.actionable), '责任方可追溯：供应商 / 物流商 / 客服', 'loss'],
      ['可追偿金额', usd(A.claimable), '供应商 + 物流商，可对外索赔', 'acc'],
    ];

    // 实体落点
    let entity = '';
    if (cur === '物流商') {
      const it = Object.entries(A.carrier).sort((a, b) => b[1].usd - a[1].usd).map(([k, v]) => [k, v.usd, v.n, k]);
      entity = `<div class="cd"><div class="cd-h"><h3>承运商资损归集</h3><span class="u">美元</span>
        <span class="r">合计 ${usd(A.domReal['物流商'] || 0)}</span></div><div class="cd-b">
        ${bars(it, A.domReal['物流商'] || 0, '#b45309', { money: true })}
        <div class="nt">物流商责任最终落到<b>具体承运商</b>：上表每一行即为可发起索赔的主体。
          仅统计已交运订单的资损，发货前取消不计入。</div></div></div>`;
    } else if (cur === '供应商') {
      const it = Object.entries(A.sku).sort((a, b) => b[1].usd - a[1].usd).slice(0, 20);
      const SM = D.skuMeta || {};
      entity = `<div class="cd"><div class="cd-h"><h3>SKU 资损归集 TOP 20</h3><span class="u">美元</span>
        <span class="r">共 ${num(Object.keys(A.sku).length)} 个 SKU · 合计 ${usd(A.domReal['供应商'] || 0)}</span></div>
        <div class="cd-b" style="padding-top:12px"><div class="tw"><table class="tb"><thead><tr>
        <th>SKU</th><th>商品名称</th><th>店铺</th><th class="num">资损单量</th><th class="num">资损金额</th></tr></thead><tbody>
        ${it.map(([k, v]) => {
          const m = SM[k] || [];
          return `<tr><td class="mono">${esc(k)}</td>
            <td>${esc((m[0] || '—').slice(0, 34))}</td>
            <td class="dim">${esc((m[1] || '—').replace(' -pod', ''))}</td>
            <td class="num">${num(v.n)}</td>
            <td class="num amt loss">${usd2(v.usd)}</td></tr>`;
        }).join('')}</tbody></table></div>
        <div class="nt">供应商责任最终落到<b>具体 SKU</b>：这是向工厂对账、改款、改描述的入口。
          金额按单据件数在 SKU 间均分，合计与供应商侧资损一致。接入供应商映射后可追加供应商名称与合同条款列。</div></div></div>`;
    } else if (cur === '客服') {
      const it = Object.entries(A.agent).sort((a, b) => b[1].usd - a[1].usd).slice(0, 15).map(([k, v]) => [k, v.usd, v.n, k]);
      entity = `<div class="cd"><div class="cd-h"><h3>客服人员让利归集</h3><span class="u">美元</span>
        <span class="r">合计 ${usd(A.domReal['客服'] || 0)}</span></div><div class="cd-b">
        ${bars(it, A.domReal['客服'] || 0, '#6d28d9', { money: true })}
        <div class="nt">政策外让利＝客户自身原因（买错尺码、改主意、以差评施压）却给出 100% 全额退款，
          按政策只应安抚 ${META.policy_max}%，超出部分记在客服。发货前取消给全额属正常流程，不计入。</div></div></div>`;
    } else {
      const it = Object.entries(A.domSub[cur] || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, null, k]);
      entity = `<div class="cd"><div class="cd-h"><h3>${esc(cur)} · 资损构成</h3><span class="u">美元</span></div>
        <div class="cd-b">${bars(it, A.domReal[cur] || 0, DC[cur], { money: true })}</div></div>`;
    }

    // 资损明细
    const det = rows.filter(r => r[13].some(a => dec('stage', a[1]) !== STAGE_PRESHIP && dec('dom', a[0]) === cur))
      .sort((a, b) => b[2] - a[2]).slice(0, 50);

    return `<div class="sec" id="s3">
      <div class="sec-h"><span class="n">3</span><h2>可干预资损</h2>
        <span class="sub">只统计已交运后退款、且有明确责任方可追溯的金额</span><span class="tag">口径：美元</span></div>
      <div class="k4">${kp.map(([a, b, c, cls]) => `<div class="kp ${cls}"><div class="k">${a}</div><div class="v">${b}</div><div class="s">${esc(c)}</div></div>`).join('')}</div>

      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>资损归因</h3><span class="u">美元</span>
          <span class="r">仅含已交运 · 点击切换实体归集</span></div>
        <div class="cd-b">
          <div class="stg3" style="margin-bottom:14px">
            <div class="sg"><div class="t">退款总额</div><div class="v">${usd(A.refund)}</div>
              <div class="d">全部退款登记金额，其中 ${usd(A.preship)} 为发货前取消</div></div>
            <div class="sg ls"><div class="t">真实资损（已交运）</div><div class="v">${usd(A.real)}</div>
              <div class="d">货值与运费已沉没，占退款总额 ${pc(A.real, A.refund)}</div></div>
            <div class="sg hi"><div class="t">可干预资损</div><div class="v">${usd(A.actionable)}</div>
              <div class="d">占真实资损 ${pc(A.actionable, A.real)}，客户自身原因部分不可干预</div></div>
          </div>
          ${bars(doms, A.real, n => DC[n], { attr: 'data-tab', hl: cur, money: true })}
          <div class="nt"><b>为什么只算已交运：</b>发货前取消只退回客户款项，未产生货值与运费损失，属订单流失；
            已交运后退款，货已在途或已签收，货值与运费无法收回，才是真实资损。
            <b>为什么区分可干预：</b>客户自身原因（买错尺码、改主意）不可干预，只有供应商、物流商、客服三方的问题可追溯改进。</div>
        </div>
      </div>

      ${entity}

      <div class="cd"><div class="cd-h"><h3>资损明细 · ${esc(cur)}</h3><span class="u">可核查</span>
        <span class="r">显示金额 TOP ${det.length}，工单号与 SKU 可反查</span></div>
        <div class="cd-b" style="padding-top:12px">
        <div class="tw"><table class="tb"><thead><tr>
          <th>工单号</th><th>退款日期</th><th>SKU</th><th>承运商</th><th>责任原因</th><th class="num">资损金额</th>
        </tr></thead><tbody>${det.map(r => {
          const last = r[13].filter(a => dec('stage', a[1]) !== STAGE_PRESHIP && dec('dom', a[0]) === cur);
          const amt = last.reduce((s, a) => s + a[2], 0);
          const rs = last.length ? dec('rsub', last[0][3]) : '';
          return `<tr><td class="mono">${esc(r[0])}</td>
            <td class="dim">${esc(r[1] || '—')}</td>
            <td class="mono dim">${esc((r[18] || '').split(',')[0] || '—')}</td>
            <td class="dim">${esc(dec('carrier', r[17]) || '—')}</td>
            <td>${esc(rs || '—')}</td>
            <td class="num amt loss">${usd2(amt)}</td></tr>`;
        }).join('')}</tbody></table></div></div></div>
    </div>`;
  }

  /* ---------------- 渲染 ---------------- */
  function render() {
    const rows = pick();
    const A = calc(rows);
    $('content').innerHTML = sec1(A) + sec2(A, rows) + sec3(A, rows) +
      `<div class="nt" style="margin-bottom:28px">数据周期 ${S.from} ~ ${S.to}｜汇率 1 USD = ${META.usd_rate} CNY｜
        归因覆盖 ${META.coverage}%（${num(META.attributed)} / ${num(META.ticket_total)} 工单）｜生成于 ${META.generated}</div>`;

    document.querySelectorAll('[data-dom]').forEach(el => el.onclick = () => {
      S.dom = el.dataset.dom; S.l2 = ''; S.l3 = ''; render();
    });
    document.querySelectorAll('[data-l2]').forEach(el => el.onclick = () => { S.l2 = el.dataset.l2; S.l3 = ''; render(); });
    document.querySelectorAll('[data-l3]').forEach(el => el.onclick = () => { S.l3 = el.dataset.l3; render(); });
    document.querySelectorAll('[data-tab]').forEach(el => el.onclick = () => { S.tab = el.dataset.tab; render(); });
    document.querySelectorAll('.filters .fl [data-dom]').forEach(el =>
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
      S.shop = 'all'; S.dom = ''; S.l2 = ''; S.l3 = ''; S.tab = 'sup';
      document.querySelectorAll('.fl [data-mode]').forEach(x => x.classList.toggle('on', x.dataset.mode === 'month'));
      $('shop').value = 'all'; fill(); render();
    };
    $('badge').textContent = `${META.period} · 生成 ${META.generated}`;
    fill(); render();
  }

  try { init(); } catch (e) { console.error(e); $('content').innerHTML = `<div class="empty">渲染失败：${esc(e.message)}</div>`; }
})();