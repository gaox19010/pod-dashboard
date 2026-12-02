(() => {
  'use strict';
  const D = window.VOC_DATA || {};
  const DX = D.dicts || {};
  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dec = (dim, i) => (i >= 0 && DX[dim] && DX[dim][i]) || '';
  const money = v => '¥' + Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  const money2 = v => '¥' + Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = v => Number(v || 0).toLocaleString('zh-CN');
  const pct = (a, b) => (b > 0 ? (a / b * 100).toFixed(1) + '%' : '-');

  const BK = ['供应商侧', '物流侧', '客户侧', '运营侧', '其他'];
  const BKC = { '供应商侧': '#ef4444', '物流侧': '#f59e0b', '客户侧': '#4361ee', '运营侧': '#8b5cf6', '其他': '#94a3b8' };
  const BKT = { '供应商侧': 'sup', '物流侧': 'log', '客户侧': 'cus', '运营侧': 'ops', '其他': 'oth' };

  const R = D.rows || [];
  const ALL_FROM = '2026-11-01', ALL_TO = '2026-11-30';

  const S = { mode: 'month', from: ALL_FROM, to: ALL_TO, bucket: 'all', carrier: 'all', agent: 'all', shop: 'all', dom: '供应商侧', skuQ: '', skuSort: 'amt', skuDesc: true, lv1: '', lens: 'all' };

  /* ---------- 筛选 ---------- */
  function pick() {
    const out = [];
    for (let i = 0; i < R.length; i++) {
      const r = R[i];
      if (r[1]) { if (r[1] < S.from || r[1] > S.to) continue; }
      else if (S.mode !== 'month') continue;
      if (S.bucket !== 'all') {
        const subs = r[13].filter(x => DX.sub_big[x[0]] === S.bucket);
        if (!subs.length) continue;
        const rr = r.slice();
        rr[2] = subs.reduce((a, b) => a + b[1], 0);
        rr[13] = subs;
        out.push(rr);
        continue;
      }
      if (S.carrier !== 'all' && dec('carrier', r[7]) !== S.carrier) continue;
      if (S.agent !== 'all' && dec('agent', r[9]) !== S.agent) continue;
      if (S.shop !== 'all' && dec('shop', r[10]) !== S.shop) continue;
      out.push(r);
    }
    return out;
  }

  /* ---------- 聚合 ---------- */
  function agg(rows) {
    const A = {
      total: 0, totalCount: 0, shipped: 0, shippedCount: 0,
      bucket: {}, bucketN: {}, bucketS: {}, bucketNS: {},
      sub: {}, subN: {}, carrier: {}, carrierN: {},
      agent: {}, agentN: {}, daily: {}, lv1: {}, lv2: {}, pair: {}, sku: {}, skuN: {},
      cs: { over: 0, overN: 0, late: 0, misuse: 0, dup: 0, refundT: 0, tickets: 0 },
      ratio: { full: 0, half: 0, small: 0 },
      agentCs: {}
    };
    BK.forEach(k => { A.bucket[k] = 0; A.bucketN[k] = 0; });
    for (const r of rows) {
      const amt = r[2], sh = r[3] === 1;
      A.total += amt;
      if (amt > 0) A.totalCount++;
      if (sh && amt > 0) { A.shipped += amt; A.shippedCount++; }
      if (r[1]) {
        const d = A.daily[r[1]] || (A.daily[r[1]] = { amt: 0, n: 0 });
        d.amt += amt;
        if (amt > 0) d.n++;
      }
      const lv1 = dec('lv1', r[4]), lv2 = dec('lv2', r[5]);
      if (lv1) A.lv1[lv1] = (A.lv1[lv1] || 0) + 1;
      if (lv2) A.lv2[lv2] = (A.lv2[lv2] || 0) + 1;
      if (lv1 && lv2) {
        const p = A.pair[lv1] || (A.pair[lv1] = {});
        p[lv2] = (p[lv2] || 0) + 1;
      }

      // 责任明细分摊
      for (const it of r[13]) {
        const si = it[0], a = it[1];
        const sb = DX.sub[si], big = DX.sub_big[si];
        A.sub[sb] = (A.sub[sb] || 0) + a;
        A.subN[sb] = (A.subN[sb] || 0) + 1;
        A.bucket[big] = (A.bucket[big] || 0) + a;
        A.bucketN[big] = (A.bucketN[big] || 0) + 1;
        if (sh) {
          A.bucketS[big] = (A.bucketS[big] || 0) + a;
          A.bucketNS[big] = (A.bucketNS[big] || 0) + 1;
        }
      }

      if (amt > 0) {
        const car = dec('carrier', r[7]) || '未交运';
        A.carrier[car] = (A.carrier[car] || 0) + amt;
        A.carrierN[car] = (A.carrierN[car] || 0) + 1;
        const ag = dec('agent', r[9]) || '未分配';
        A.agent[ag] = (A.agent[ag] || 0) + amt;
        A.agentN[ag] = (A.agentN[ag] || 0) + 1;
        if (r[12] >= 99.5) A.ratio.full++;
        else if (r[12] >= 50) A.ratio.half++;
        else if (r[12] > 0) A.ratio.small++;
      }

      // SKU 均分
      if (amt > 0 && r[11]) {
        const ks = r[11].split(',').filter(Boolean);
        if (ks.length) {
          const per = amt / ks.length;
          for (const k of ks) { A.sku[k] = (A.sku[k] || 0) + per; A.skuN[k] = (A.skuN[k] || 0) + 1; }
        }
      }

      // 客服诊断（仅当行有客服）
      const ag = dec('agent', r[9]);
      if (ag) {
        const c = A.agentCs[ag] || (A.agentCs[ag] = { t: 0, n: 0, amt: 0, over: 0, late: 0, mis: 0, dup: 0 });
        c.t++;
        A.cs.tickets++;
        if (amt > 0) { c.n++; c.amt += amt; A.cs.refundT++; }
        const pureCus = r[13].length > 0 && r[13].every(x => DX.sub_big[x[0]] === '客户侧');
        if (sh && amt > 0 && pureCus && r[12] >= 99.5) { c.over += amt; A.cs.over += amt; A.cs.overN++; }
        if (r[15] > 9) { c.late++; A.cs.late++; }
        if (r[17] === 1) { c.mis++; A.cs.misuse++; }
        if (r[16] > 1) { c.dup++; A.cs.dup++; }
      }
    }
    return A;
  }

  /* ---------- 通用渲染 ---------- */
  function barList(items, total, color, opts) {
    opts = opts || {};
    if (!items.length) return '<p class="dim">该筛选条件下无数据</p>';
    const max = Math.max.apply(null, items.map(i => i[1])) || 1;
    const attr = opts.attr || 'data-k';
    return '<div class="bl">' + items.map(([nm, v, n]) => {
      const c = typeof color === 'function' ? color(nm) : color;
      const sel = (opts.selKey && S[opts.selKey] === nm) ? ' sel' : '';
      return '<div class="row' + sel + '"' + (opts.onClick ? ' ' + attr + '="' + esc(nm) + '"' : '') + '>'
        + '<div class="nm" title="' + esc(nm) + '">' + esc(nm) + '</div>'
        + '<div class="track"><div class="fill" style="width:' + Math.max(1.5, v / max * 100) + '%;background:' + c + '"></div></div>'
        + '<div class="meta"><b>' + (opts.money === false ? num(v) : money(v)) + '</b>'
        + (n != null ? ' · ' + num(n) + '笔' : '')
        + (total ? ' · ' + pct(v, total) : '') + '</div></div>';
    }).join('') + '</div>';
  }

  function trendChart(daily) {
    const keys = Object.keys(daily).sort();
    if (!keys.length) return '<p class="dim">无数据</p>';
    const W = 1000, H = 200, PL = 46, PR = 52, PT = 14, PB = 26;
    const iw = W - PL - PR, ih = H - PT - PB;
    const maxA = Math.max.apply(null, keys.map(k => daily[k].amt)) || 1;
    const maxN = Math.max.apply(null, keys.map(k => daily[k].n)) || 1;
    const step = keys.length > 1 ? iw / (keys.length - 1) : iw;
    let g = '', bars = '', line = '', dots = '', xl = '';
    for (let i = 0; i <= 4; i++) {
      const y = PT + ih - ih * i / 4;
      g += '<line class="grid" x1="' + PL + '" y1="' + y + '" x2="' + (W - PR) + '" y2="' + y + '"/>';
      g += '<text class="axis" x="' + (PL - 8) + '" y="' + (y + 3) + '" text-anchor="end">' + Math.round(maxA * i / 4) + '</text>';
    }
    const bw = Math.max(3, Math.min(18, iw / keys.length * 0.55));
    keys.forEach((k, i) => {
      const x = PL + (keys.length > 1 ? step * i : iw / 2);
      const bh = maxN ? daily[k].n / maxN * ih * 0.5 : 0;
      bars += '<rect class="bar" x="' + (x - bw / 2) + '" y="' + (PT + ih - bh) + '" width="' + bw + '" height="' + bh + '" rx="1.5"><title>' + k + ' · ' + daily[k].n + '笔 · ' + money2(daily[k].amt) + '</title></rect>';
      line += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + (PT + ih - daily[k].amt / maxA * ih).toFixed(1) + ' ';
      dots += '<circle class="dot" cx="' + x.toFixed(1) + '" cy="' + (PT + ih - daily[k].amt / maxA * ih).toFixed(1) + '" r="2.6"><title>' + k + ' ' + money2(daily[k].amt) + '</title></circle>';
      if (i % Math.ceil(keys.length / 8) === 0) xl += '<text class="axis" x="' + x + '" y="' + (H - 6) + '" text-anchor="middle">' + k.slice(5) + '</text>';
    });
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' + g + bars + '<path class="line" d="' + line + '"/>' + dots + xl + '</svg>'
      + '<div class="lg"><span><i style="background:#c7d2fe"></i>退款笔数</span><span><i style="background:#4361ee"></i>退款金额 ¥</span></div>';
  }

  function stackBar(parts) {
    const tot = parts.reduce((a, b) => a + b[1], 0) || 1;
    return '<div class="stack">' + parts.map(([n, v, c]) => v > 0
      ? '<div style="flex:' + v + ';background:' + c + '" title="' + esc(n) + ' ' + money(v) + '">' + (v / tot > 0.07 ? pct(v, tot) : '') + '</div>' : '').join('') + '</div>'
      + '<div class="lg">' + parts.map(([n, v, c]) => '<span><i style="background:' + c + '"></i>' + esc(n) + ' ' + money(v) + ' · ' + pct(v, tot) + '</span>').join('') + '</div>';
  }

  /* ---------- 各区块 ---------- */
  function renderKPI(A, raw) {
    const afterSale = (D.kpi && D.kpi.after_sale) || 0;
    const cards = [
      ['退款资损总额', money(A.total), '全部退款登记金额，含未发货取消', 'danger'],
      ['真实货损', money(A.shipped), '已交运后才退款：货值与运费沉没', 'danger'],
      ['退款工单', num(A.totalCount), '均单 ' + money(A.totalCount ? A.total / A.totalCount : 0) + ' · 登记笔数 ' + ((D.kpi && D.kpi.refund_records) || 0), ''],
      ['售后客诉', num(raw.filter(r => r[4] >= 0 && ['预期不符-信息差', '尺码版型', '实物质量缺陷', '无理由/主观', '定制错误'].indexOf(dec('lv1', r[4])) >= 0).length), '非咨询、非物流催件的问题类客诉', ''],
      ['SKU 可归因率', (D.kpi ? D.kpi.sku_rate_after : 0) + '<small>%</small>', '售后类工单可定位到具体 SKU（全量口径 ' + (D.kpi ? D.kpi.sku_rate_all : 0) + '%）', 'ok'],
      ['客服可控资损', money(A.cs.over), '客户责任却全额退款，政策外让利 ' + num(A.cs.overN) + ' 笔', 'warn'],
    ];
    return '<div class="voc-kpi">' + cards.map(([k, v, s, cls]) =>
      '<div class="kpi ' + cls + '"><div class="k">' + k + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>').join('') + '</div>';
  }

  function renderResp(A) {
    const useShip = S.lens === 'shipped';
    const base = useShip ? A.shipped : A.total;
    const bmap = useShip ? A.bucketS : A.bucket;
    const nmap = useShip ? A.bucketNS : A.bucketN;
    const items = BK.filter(b => bmap[b] > 0).map(b => [b, bmap[b], nmap[b]])
      .sort((a, b) => b[1] - a[1]);
    const top = items[0] || ['-', 0, 0];
    const sw = (k, t) => '<button data-lens="' + k + '" class="' + (S.lens === k ? 'on' : '') + '" style="border:0;border-radius:6px;padding:4px 11px;font-size:12px;cursor:pointer;font-weight:600;background:'
      + (S.lens === k ? 'var(--primary)' : '#f1f5f9') + ';color:' + (S.lens === k ? '#fff' : '#64748b') + '">' + t + '</button>';
    return '<div class="panel"><h2><span class="bar"></span>资损责任构成'
      + '<span style="display:flex;gap:5px;margin-left:16px">' + sw('all', '全口径') + sw('shipped', '仅已交运') + '</span>'
      + '<span class="n">点条形可只看该责任方 · 合计 ' + money(base) + '</span></h2><div class="body">'
      + barList(items, base, n => BKC[n], { onClick: true, selKey: 'bucket' })
      + '<div class="insight">当前口径下最大责任方是 <b>' + esc(top[0]) + '</b>，占 ' + pct(top[1], base) + '（' + money(top[1]) + ' / ' + num(top[2]) + ' 笔）。'
      + (useShip
        ? '只看已交运后的退款（货值与运费已沉没），这是真正能向供应商、物流商索赔的基数。'
        : '含未发货取消：全口径下客户侧往往最大，但那部分主要是订单流失而非货损；切到「仅已交运」看真实货损责任。')
      + '</div></div></div>';
  }

  function renderTrend(A) {
    return '<div class="panel"><h2><span class="bar"></span>资损日趋势<span class="n">' + Object.keys(A.daily).length + ' 天 · 柱=笔数 线=金额</span></h2><div class="body">'
      + trendChart(A.daily) + '</div></div>';
  }

  function renderStructure(A) {
    const pre = A.total - A.shipped;
    const r = A.ratio;
    return '<div class="panel"><h2><span class="bar"></span>退款结构拆解<span class="n">是否已交运 × 退款比例</span></h2><div class="body">'
      + '<div style="font-size:12.5px;color:var(--text-muted);margin-bottom:2px;font-weight:600">① 是否已交运</div>'
      + stackBar([['未交运取消', pre, '#94a3b8'], ['已交运真实货损', A.shipped, '#ef4444']])
      + '<div style="font-size:12.5px;color:var(--text-muted);margin:16px 0 2px;font-weight:600">② 退款比例（按工单）</div>'
      + stackBar([['全额退款', r.full, '#dc2626'], ['五折以上', r.half, '#f59e0b'], ['小额安抚', r.small, '#10b981']])
      + '<div class="insight">小额安抚 <b>' + num(r.small) + '</b> 单最多，多数售后以让利收口；全额退款 <b>' + num(r.full) + '</b> 单争议最大，最易升级差评与拒付。</div>'
      + '</div></div>';
  }

  /* 域下钻 */
  function renderDomain(A, rows) {
    const dom = S.dom;
    const DOMS = ['供应商侧', '物流侧', '客服侧', '客户侧', '运营侧'];
    const tabs = DOMS.map(b =>
      '<button data-dom="' + b + '" class="' + (b === dom ? 'on' : '') + '">' + b
      + '<span class="c">' + money(b === '客服侧' ? A.cs.over : A.bucket[b]) + '</span></button>').join('');
    let body = '';
    const subs = Object.entries(A.sub).filter(([k]) => DX.sub_big[DX.sub.indexOf(k)] === dom)
      .sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, A.subN[k]]);

    if (dom === '供应商侧') {
      body += '<div class="mini"><div><b>' + money(A.bucket['供应商侧']) + '</b><span>供应商侧资损</span></div>'
        + '<div><b>' + num(A.bucketN['供应商侧']) + '</b><span>责任笔数</span></div>'
        + '<div><b>' + pct(A.bucket['供应商侧'], A.total) + '</b><span>占全部退款</span></div>'
        + '<div><b>' + money(A.bucket['供应商侧'] / Math.max(1, A.bucketN['供应商侧'])) + '</b><span>均笔资损</span></div></div>';
      body += '<div style="font-size:12.5px;font-weight:600;color:#475569;margin:4px 0 10px">问题细分</div>'
        + barList(subs, A.bucket['供应商侧'], '#ef4444');
      body += '<div class="insight">供应商侧是 <b>商品本身的错</b>：描述不符、缺货、尺码版型、生产质量。这类资损可直接向供应商索赔，也是改款与改描述的最优先项。</div>';
      body += '<div style="font-size:12.5px;font-weight:600;color:#475569;margin:18px 0 10px">涉及 SKU Top 15（可按问题追责到款）</div>' + skuTableHtml(rows, '供应商侧', 15);
    } else if (dom === '物流侧') {
      body += '<div class="mini"><div><b>' + money(A.bucket['物流侧']) + '</b><span>物流侧资损</span></div>'
        + '<div><b>' + num(A.bucketN['物流侧']) + '</b><span>责任笔数</span></div>'
        + '<div><b>' + pct(A.bucket['物流侧'], A.total) + '</b><span>占全部退款</span></div></div>';
      body += '<div style="font-size:12.5px;font-weight:600;color:#475569;margin:4px 0 10px">问题细分</div>'
        + barList(subs, A.bucket['物流侧'], '#f59e0b');
      const carItems = Object.entries(A.carrier).filter(([k]) => k !== '未交运')
        .sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => [k, v, A.carrierN[k]]);
      body += '<div style="font-size:12.5px;font-weight:600;color:#475569;margin:18px 0 10px">物流商资损分布（仅已交运）</div>'
        + barList(carItems, A.shipped, '#f59e0b');
      body += '<div class="insight">物流侧资损只统计<b>已交运</b>的退款。丢件理赔与虚假妥投是可直接向物流商索赔的类型；运输延误补偿属时效赔付。</div>';
    } else if (dom === '客服侧') {
      const c = A.cs;
      body += '<div class="mini"><div><b>' + money(c.over) + '</b><span>政策外让利资损</span></div>'
        + '<div><b>' + num(c.overN) + '</b><span>让利笔数</span></div>'
        + '<div><b>' + num(c.late) + '</b><span>首响超时(>9营业时长)</span></div>'
        + '<div><b>' + num(c.misuse) + '</b><span>模板错配</span></div>'
        + '<div><b>' + num(c.dup) + '</b><span>同单多次退款</span></div></div>';
      body += '<div style="font-size:12.5px;font-weight:600;color:#475569;margin:4px 0 10px">客服问题类型（按笔数）</div>'
        + barList([['政策外全额退款（' + money(c.over) + '）', c.overN, null],
          ['首响超时（>9 营业时长）', c.late, null],
          ['模板错配（质量套物流话术）', c.misuse, null],
          ['同一工单多次退款', c.dup, null]], 0,
          n => n.indexOf('政策外') === 0 ? '#ef4444' : '#f59e0b', { money: false });
      body += agentTableHtml(A);
      body += '<div class="insight">营业时长口径：每日 <b>10:00–19:00</b> 计 9 小时。首响超 9 小时即跨到下一工作日，是纠纷判赔的主要诱因。政策外让利＝客户责任（自主取消/尺码买错/主观不喜欢）却给了 <b>100% 全额退款</b>。</div>';
    } else if (dom === '客户侧') {
      body += '<div class="mini"><div><b>' + money(A.bucket['客户侧']) + '</b><span>客户侧退款</span></div>'
        + '<div><b>' + num(A.bucketN['客户侧']) + '</b><span>责任笔数</span></div>'
        + '<div><b>' + pct(A.bucket['客户侧'], A.total) + '</b><span>占全部退款</span></div>'
        + '<div><b>' + money(A.cs.over) + '</b><span>其中政策外让利</span></div></div>';
      body += '<div style="font-size:12.5px;font-weight:600;color:#475569;margin:4px 0 10px">问题细分</div>'
        + barList(subs, A.bucket['客户侧'], '#4361ee');
      body += '<div class="insight">客户侧不包括产品缺陷：<b>尺码选错</b>＝客户自购错码，<b>主观取消/不喜欢</b>＝非质量问题，<b>信任缺失</b>＝以差评或拒付施压。这类按政策只应给少量安抚，全额退款即计入客服让利。</div>';
    } else if (dom === '运营侧') {
      body += '<div class="mini"><div><b>' + money(A.bucket['运营侧']) + '</b><span>运营侧退款</span></div>'
        + '<div><b>' + num(A.bucketN['运营侧']) + '</b><span>笔数</span></div>'
        + '<div><b>' + pct(A.bucket['运营侧'], A.total) + '</b><span>占全部退款</span></div></div>'
        + '<div style="font-size:12.5px;font-weight:600;color:#475569;margin:12px 0 10px">问题细分</div>'
        + barList(subs, A.bucket['运营侧'], '#8b5cf6')
        + '<div class="insight">这类是<b>非投诉性退款</b>：退税费、退小费、退加急运费、优惠券差额。属于规则性支出，不指向质量或供应商责任，单独核算不占用追责额度。</div>';
    }
    return '<div class="panel"><h2><span class="bar"></span>责任域下钻</h2><div class="tabs">' + tabs + '</div><div class="body">' + body + '</div></div>';
  }

  function agentTableHtml(A) {
    const rows = Object.entries(A.agentCs).filter(([k, v]) => v.n > 0 || v.over > 0)
      .sort((a, b) => b[1].amt - a[1].amt).slice(0, 25);
    if (!rows.length) return '';
    return '<div style="font-size:12.5px;font-weight:600;color:#475569;margin:18px 0 10px">客服个人明细</div>'
      + '<div class="scroll short"><table class="tb"><thead><tr>'
      + '<th>客服</th><th class="num">承接工单</th><th class="num">退款单</th><th class="num">退款率</th>'
      + '<th class="num">资损</th><th class="num">均单</th><th class="num">政策外让利</th>'
      + '<th class="num">首响超时</th><th class="num">模板错配</th><th class="num">重复退款</th></tr></thead><tbody>'
      + rows.map(([k, v]) => '<tr><td><b>' + esc(k) + '</b></td>'
        + '<td class="num">' + num(v.t) + '</td><td class="num">' + num(v.n) + '</td>'
        + '<td class="num">' + pct(v.n, v.t) + '</td>'
        + '<td class="num"><b>' + money(v.amt) + '</b></td>'
        + '<td class="num">' + money(v.n ? v.amt / v.n : 0) + '</td>'
        + '<td class="num" style="color:#b45309">' + money(v.over) + '</td>'
        + '<td class="num">' + num(v.late) + '</td>'
        + '<td class="num">' + num(v.mis) + '</td>'
        + '<td class="num">' + num(v.dup) + '</td></tr>').join('')
      + '</tbody></table></div>';
  }

  function skuRows(rows, onlyBucket) {
    const m = {};
    const META = D.skuMeta || {};
    for (const r of rows) {
      if (r[2] <= 0 || !r[11]) continue;
      if (onlyBucket) {
        const ok = r[13].some(x => DX.sub_big[x[0]] === onlyBucket);
        if (!ok) continue;
      }
      const ks = r[11].split(',').filter(Boolean);
      if (!ks.length) continue;
      const per = r[2] / ks.length;
      for (const k of ks) {
        const o = m[k] || (m[k] = { sku: k, amt: 0, n: 0, sub: {}, shop: '', carrier: '' });
        o.amt += per; o.n++;
        for (const x of r[13]) {
          const sn = dec('sub', x[0]);
          if (sn) o.sub[sn] = (o.sub[sn] || 0) + 1;
        }
        if (!o.shop) o.shop = dec('shop', r[10]);
        if (!o.carrier) o.carrier = dec('carrier', r[7]);
      }
    }
    return Object.values(m).map(o => {
      const top = Object.entries(o.sub).sort((a, b) => b[1] - a[1])[0];
      const meta = META[o.sku] || [];
      return Object.assign(o, {
        name: meta[0] || '',
        shop: o.shop || meta[1] || '',
        top_issue: top ? top[0] : ''
      });
    }).filter(o => !S.skuQ || (o.sku + ' ' + o.name + ' ' + o.shop).toLowerCase().includes(S.skuQ.toLowerCase()));
  }

  function skuTableHtml(rows, onlyBucket, limit) {
    let list = skuRows(rows, onlyBucket);
    const key = S.skuSort, desc = S.skuDesc;
    list.sort((a, b) => {
      let x = a[key], y = b[key];
      if (typeof x === 'string') { x = x || ''; y = y || ''; return desc ? y.localeCompare(x, 'zh') : x.localeCompare(y, 'zh'); }
      return desc ? (y || 0) - (x || 0) : (x || 0) - (y || 0);
    });
    if (limit) list = list.slice(0, limit);
    if (!list.length) return '<p class="dim">无数据</p>';
    const th = (k, label, cls) => '<th data-sk="' + k + '" class="' + (cls || '') + '">' + label + (S.skuSort === k ? (S.skuDesc ? ' ↓' : ' ↑') : '') + '</th>';
    return '<div class="scroll"><table class="tb"><thead><tr>'
      + '<th>SKU</th><th>商品名</th><th>店铺</th><th>主要问题</th>'
      + th('n', '笔数', 'num') + th('amt', '资损', 'num')
      + '</tr></thead><tbody>'
      + list.map(o => '<tr><td class="mono">' + esc(o.sku) + '</td>'
        + '<td>' + esc((o.name || '-').slice(0, 34)) + '</td>'
        + '<td class="dim">' + esc((o.shop || '-').replace(' -pod', '')) + '</td>'
        + '<td>' + (o.top_issue ? '<span class="tag ' + (BKT[(DX.sub_big[DX.sub.indexOf(o.top_issue)] || '其他')] || 'oth') + '">' + esc(o.top_issue) + '</span>' : '-') + '</td>'
        + '<td class="num">' + num(o.n) + '</td>'
        + '<td class="num"><b>' + money(o.amt) + '</b></td></tr>').join('')
      + '</tbody></table></div>';
  }

  function renderVoc(A) {
    const lv1 = Object.entries(A.lv1).sort((a, b) => b[1] - a[1]).filter(([k]) => k !== '噪音');
    const cur = S.lv1 && A.pair[S.lv1] ? S.lv1 : '';
    const src = cur ? A.pair[cur] : A.lv2;
    const lv2 = Object.entries(src).sort((a, b) => b[1] - a[1])
      .filter(([k]) => k !== '噪音' && k !== '营销/垃圾邮件' && k !== '邮件退信通知');
    const total = lv1.reduce((a, b) => a + b[1], 0);
    return '<div class="panel"><h2><span class="bar"></span>客诉问题分布<span class="n">来自客户来信逐单归因 · 共 ' + num(total) + ' 单（已剔除噪音）</span></h2><div class="body">'
      + '<div class="two"><div><div style="font-size:12.5px;font-weight:600;color:#475569;margin-bottom:10px">一级问题域 <span class="dim">（点击下钻二级）</span></div>'
      + barList(lv1.map(([k, v]) => [k, v, null]), 0, n => n === cur ? '#8b5cf6' : '#4361ee',
        { money: false, onClick: true, attr: 'data-lv1', selKey: 'lv1' })
      + '</div><div><div style="font-size:12.5px;font-weight:600;color:#475569;margin-bottom:10px">'
      + (cur ? esc(cur) + ' 的细分' : '二级细分 Top 16') + (cur ? ' <span class="dim">（再点一级可取消）</span>' : '') + '</div>'
      + barList(lv2.slice(0, 16).map(([k, v]) => [k, v, null]), 0, '#8b5cf6', { money: false })
      + '</div></div>'
      + '<div class="insight">物流履约与尺码/预期不符构成客诉主体。物流类多是「问件」而非商品问题，<b>不能混入产品责任</b>；真正需要改产品和改描述的是预期不符（面料/工艺/图案/产地）与尺码版型。</div>'
      + '</div></div>';
  }

  function renderQuotes() {
    const ev = D.evidence || {};
    const keys = ['面料成分不符', '面料厚薄不符', '工艺不符', '图案内容不符', '款式结构不符', '产地/发货地不符', '面料手感不符', '偏小', '偏大', '印刷缺陷'];
    const blocks = keys.filter(k => (ev[k] || []).length).map(k => {
      const q = ev[k].slice(0, 2).map(x => '<div class="q"><div class="h">' + esc(k) + ' · 工单 ' + esc(x.t) + (x.sku ? ' · ' + esc(x.sku) : '') + '</div><div class="t">' + esc(x.e) + '</div></div>').join('');
      return q;
    }).join('');
    if (!blocks) return '';
    return '<div class="panel"><h2><span class="bar"></span>客户原话证据<span class="n">按细分抽取正文支撑句</span></h2><div class="body"><div class="quotes">' + blocks + '</div></div></div>';
  }

  /* ---------- 主渲染 ---------- */
  function render() {
    const rows = pick();
    const A = agg(rows);
    let h = '';
    h += renderKPI(A, rows);
    h += renderResp(A);
    h += '<div class="two">' + renderTrend(A) + renderStructure(A) + '</div>';
    h += renderDomain(A, rows);
    h += '<div class="panel"><h2><span class="bar"></span>SKU 追责清单<span class="n">' + num(skuRows(rows).length) + ' 个 SKU · 金额按单据均分</span></h2>'
      + '<div class="body"><div style="display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:12px">'
      + '<input class="search" id="skuSearch" placeholder="搜索 SKU / 商品名 / 店铺" value="' + esc(S.skuQ) + '">'
      + '<span class="dim">点表头可排序</span></div>'
      + skuTableHtml(rows) + '</div></div>';
    h += renderVoc(A);
    h += renderQuotes();
    h += '<p class="range">数据周期 ' + S.from + ' ~ ' + S.to + ' ｜ 资损口径：11 月退款登记（' + (D.kpi ? num(D.kpi.refund_records) : '') + ' 笔 / ' + (D.kpi ? num(D.kpi.refund_tickets) : '') + ' 工单）｜ 客诉口径：11 月客户来信归因 ' + (D.kpi ? num(D.kpi.complaint_total) : '') + ' 单｜ 生成于 ' + ((D.meta || {}).generated || '') + '</p>';
    $('content').innerHTML = h;

    // 事件绑定
    const sb = $('skuSearch');
    if (sb) sb.oninput = e => { S.skuQ = e.target.value; const v = e.target.value; render(); const n = $('skuSearch'); if (n) { n.focus(); n.value = v; } };
    document.querySelectorAll('[data-k]').forEach(el => { });
    document.querySelectorAll('.bl .row[data-k]').forEach(el => {
      el.onclick = () => { const k = el.dataset.k; S.bucket = (S.bucket === k ? 'all' : k); render(); };
    });
    document.querySelectorAll('.bl .row[data-lv1]').forEach(el => {
      el.onclick = () => { const k = el.dataset.lv1; S.lv1 = (S.lv1 === k ? '' : k); render(); };
    });
    document.querySelectorAll('[data-sk]').forEach(el => {
      el.onclick = () => { const k = el.dataset.sk; if (S.skuSort === k) S.skuDesc = !S.skuDesc; else { S.skuSort = k; S.skuDesc = true; } render(); };
    });
    document.querySelectorAll('[data-dom]').forEach(el => {
      el.onclick = () => { S.dom = el.dataset.dom; render(); };
    });
    document.querySelectorAll('[data-lens]').forEach(el => {
      el.onclick = () => { S.lens = el.dataset.lens; render(); };
    });
  }

  /* ---------- 筛选器 ---------- */
  function initFilters() {
    const days = (D.daily || []).map(x => x.d).filter(Boolean).sort();
    const weeks = [['W1', '2026-11-01', '2026-11-07'], ['W2', '2026-11-08', '2026-11-14'],
      ['W3', '2026-11-15', '2026-11-21'], ['W4', '2026-11-22', '2026-11-30']];

    function fillPeriod() {
      if (S.mode === 'month') { $('period').innerHTML = '<option value="2026-11">2026-11 月度</option>'; }
      else if (S.mode === 'week') {
        $('period').innerHTML = weeks.map(w => '<option value="' + w[1] + '_' + w[2] + '">' + w[0] + ' (' + w[1].slice(5) + '–' + w[2].slice(5) + ')</option>').join('');
        S.from = weeks[0][1]; S.to = weeks[0][2];
      } else { $('period').innerHTML = '<option value="custom">自定义</option>'; $('start').value = S.from; $('end').value = S.to; }
      $('periodLabel').hidden = S.mode === 'custom';
      $('customWrap').hidden = S.mode !== 'custom';
    }

    document.querySelectorAll('.time-switch [data-mode]').forEach(b => {
      b.onclick = () => {
        document.querySelectorAll('.time-switch [data-mode]').forEach(x => x.classList.remove('selected'));
        b.classList.add('selected');
        S.mode = b.dataset.mode;
        if (S.mode === 'month') { S.from = ALL_FROM; S.to = ALL_TO; }
        else if (S.mode === 'week') { S.from = '2026-11-01'; S.to = '2026-11-07'; }
        fillPeriod(); render();
      };
    });
    $('period').onchange = () => {
      const v = $('period').value;
      if (S.mode === 'month') { S.from = ALL_FROM; S.to = ALL_TO; }
      else if (S.mode === 'week') { const p = v.split('_'); S.from = p[0]; S.to = p[1]; }
      render();
    };
    ['start', 'end'].forEach(id => $(id).onchange = () => { S.from = $('start').value; S.to = $('end').value; render(); });

    const carriers = (DX.carrier || []).filter(Boolean);
    $('carrier').innerHTML = '<option value="all">全部物流商</option>' + carriers.map(c => '<option>' + esc(c) + '</option>').join('');
    $('carrier').onchange = e => { S.carrier = e.target.value; render(); };

    const agents = (DX.agent || []).filter(Boolean).sort();
    $('agent').innerHTML = '<option value="all">全部客服</option>' + agents.map(c => '<option>' + esc(c) + '</option>').join('');
    $('agent').onchange = e => { S.agent = e.target.value; render(); };

    const shopCount = {};
    R.forEach(r => { const s = dec('shop', r[10]); if (s) shopCount[s] = (shopCount[s] || 0) + 1; });
    const shops = Object.entries(shopCount).sort((a, b) => b[1] - a[1]).slice(0, 80);
    $('shop').innerHTML = '<option value="all">全部店铺</option>' + shops.map(([s]) => '<option>' + esc(s) + '</option>').join('');
    $('shop').onchange = e => { S.shop = e.target.value; render(); };

    $('bucket').innerHTML = '<option value="all">全部责任方</option>' + BK.map(b => '<option>' + b + '</option>').join('');
    $('bucket').onchange = e => { S.bucket = e.target.value; render(); };

    $('reset').onclick = () => {
      S.from = ALL_FROM; S.to = ALL_TO; S.mode = 'month';
      S.bucket = 'all'; S.carrier = 'all'; S.agent = 'all'; S.shop = 'all'; S.skuQ = ''; S.dom = '供应商侧'; S.lv1 = ''; S.lens = 'all';
      document.querySelectorAll('.time-switch [data-mode]').forEach(x => x.classList.toggle('selected', x.dataset.mode === 'month'));
      $('carrier').value = 'all'; $('agent').value = 'all'; $('shop').value = 'all'; $('bucket').value = 'all';
      fillPeriod(); render();
    };

    const m = (D.meta || {});
    $('badge').textContent = '数据周期 ' + (m.period || '') + ' · 生成 ' + (m.generated || '');
    fillPeriod();
  }

  try { initFilters(); render(); }
  catch (e) {
    console.error(e);
    $('content').innerHTML = '<p style="color:#dc2626">渲染失败：' + esc(e.message) + '</p>';
  }
})();