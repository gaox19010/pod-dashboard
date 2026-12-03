(() => {
  'use strict';
  const D = window.VOC_DATA || {}, DX = D.dicts || {}, R = D.rows || [], META = D.meta || {}, SM = D.skuMeta || {};
  // 客服英文昵称 -> 中文名 / 归属组（源：POD 人效表 dashboard-data.js agents[]）
  const AGENT_CN = {"Linda":"胡露方","Lyle":"程玉瑾","Camila":"曹翠萍","Jonas":"莫莹羽","Missy":"邓在航","Maxin":"范梦庭","Rosanna":"李晓蝶","Jacob":"廖双蓉","Ives":"饶小金","Danny":"陈紫婷","Smiling":"吴凡","Edward":"刘蓉蓉","Jared":"刘国芳","Judy":"谭家燕","ring":"黄婷","Eunice":"曾青敏","Wendy":"吴真真","Lionel":"张一俊","seven":"宋青青","Clove":"胡婧","Araminta":"王芝颖","Edwiin":"刘怡欣","Maud":"汪知谨","Coco":"彭丽媛","Henrietta":"夏伊琴","Fann":"肖卫苹","Jen":"罗紫怡","Sierra":"叶娇梅","Eudora":"黄婷","Glenn":"颜雪纷","Seven":"宋青青"};
  const AGENT_TEAM = {"Linda":"客服3组","Lyle":"离职","Camila":"深圳3组","Jonas":"深圳3组","Missy":"客服3组","Maxin":"离职","Rosanna":"客服3组","Jacob":"深圳3组","Ives":"深圳3组","Danny":"深圳3组","Smiling":"深圳3组","Edward":"客服3组","Jared":"深圳3组","Judy":"深圳3组","ring":"客服3组-B","Eunice":"客服3组-A","Wendy":"南昌组","Lionel":"离职","seven":"南昌组","Clove":"南昌组","Araminta":"南昌组","Edwiin":"离职","Maud":"南昌组","Coco":"南昌组","Henrietta":"南昌组","Fann":"南昌组","Jen":"南昌组","Sierra":"南昌组","Eudora":"南昌组","Glenn":"南昌组","Seven":"南昌组"};
  const CN = AGENT_CN;
  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dec = (d, i) => (i >= 0 && DX[d] && DX[d][i]) || '';
  const usd = v => '$' + (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  const usd2 = v => '$' + (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = v => (Number(v) || 0).toLocaleString('en-US');
  const pc = (a, b) => (b > 0 ? (a / b * 100).toFixed(1) + '%' : '—');
  const agName = n => (CN[n] ? CN[n] : n);
  const agTeam = n => AGENT_TEAM[n] || '';

  const DOMS = ['供应商', '物流商', '客服', '客户', '平台运营'];
  const ACT = ['供应商', '物流商', '客服', '平台运营'];   // 可干预
  const DC = { '供应商': '#c0392b', '物流商': '#b45309', '客服': '#6d28d9', '客户': '#1e40af', '平台运营': '#0f766e' };
  const TYPES = { complaint: '客诉', inquiry: '咨询', request: '服务请求', noise: '噪音' };
  const TYPE_ORDER = ['complaint', 'inquiry', 'request', 'noise'];
  const TCOL = { '客诉': '#c0392b', '咨询': '#64748b', '服务请求': '#94a3b8', '噪音': '#cbd5e1', '未归因': '#e2e8f0' };
  const PRE = '发货前';
  const ENT_LABEL = { '物流商': '五级 · 承运商', '供应商': '五级 · SKU', '客服': '五级 · 客服人员', '客户': '五级 · 店铺', '平台运营': '五级 · 店铺' };

  const S = { mode: 'month', from: '2026-11-01', to: '2026-11-30', shop: 'all', dom: '', l2: '', l3: '', tab: 'sup', ent: '', ent2: '', reason: '', type: '', l3r: '' };

  // 供应商可理赔：必须是客观缺陷（可拍照/可实测/可对版）
  // 不可理赔：主观预期（手感/厚薄/版型/色差）与无法指向缺陷
  const CLAIM = new Set([
    '缝制缺陷', '配件缺陷', '印刷缺陷', '宣传工艺不符', '污渍', '异味',
    '发错款/错码', '漏发/少件', '错发替换款', '图案内容不符', '与尺码表不符', '耐用性',
    '尺码偏差>3cm', '无货源', '延迟发货'
  ]);

  /* ---------- 实体取键（下钻与明细共用） ---------- */
  function entOf(r, dom) {
    if (dom === '物流商') return dec('carrier', r[17]);
    if (dom === '供应商') return (r[18] || '').split(',')[0];
    if (dom === '客服') return dec('agent', r[12]);
    return dec('shop', r[11]).replace(' -pod', '') || r[19];
  }

  function pick() {
    const o = [];
    for (const r of R) {
      if (r[1]) { if (r[1] < S.from || r[1] > S.to) continue; }
      else if (!S.showUndated) continue;   // 无日期工单只在全量视图里计入
      if (S.shop !== 'all' && dec('shop', r[11]) !== S.shop) continue;
      o.push(r);
    }
    return o;
  }

  function calc(rows) {
    const A = {
      typeN: {}, domN: {}, tree: {}, refund: 0, real: 0, actionable: 0, claimable: 0, preship: 0,
      domReal: {}, domSub: {}, domReason: {}, domReason3: {}, carrier: {}, sku: {}, agent: {}, shopN: {}, countryN: {}, daily: {},
      supClaim: 0, supNoClaim: 0,
      pre: { n: 0, usd: 0, byDom: {}, byL3: {}, bySpd: {}, byFast: {}, bySpdL3: {} }
    };
    DOMS.forEach(d => { A.domN[d] = 0; A.tree[d] = { n: 0, l2: {} }; A.domReal[d] = 0; A.domSub[d] = {}; A.domReason[d] = {}; A.domReason3[d] = {}; });

    for (const r of rows) {
      const ty = dec('type', r[4]);
      if (ty) A.typeN[ty] = (A.typeN[ty] || 0) + 1;
      const dom = dec('dom', r[5]);

      if (ty === 'complaint' && dom && dom !== '噪音' && A.tree[dom]) {
        // 客服责任只计 POD 在职名单（AGENT_CN 映射内），普货渠道客服不在本看板口径内
        const isPodCs = dom !== '客服' || !!CN[dec('agent', r[12])];
        if (isPodCs) {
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
      }
      if (r[1]) A.daily[r[1]] = (A.daily[r[1]] || 0) + (ty === 'complaint' ? 1 : 0);
      const sh = dec('shop', r[11]); if (sh) A.shopN[sh] = (A.shopN[sh] || 0) + 1;
      const co = dec('country', r[10]); if (co) A.countryN[co] = (A.countryN[co] || 0) + 1;

      const tTot = r[2] || 0, car = dec('carrier', r[17]), sl = r[20] || [];
      const ks = (r[18] || '').split(',').filter(Boolean);
      let hasPre = false;
      for (const a of r[13]) {
        const ad = dec('dom', a[0]), st = dec('stage', a[3]), v = a[4];
        const al2 = dec('l2', a[1]), al3 = dec('l3', a[2]);
        A.refund += v;
        if (st === PRE) {
          A.preship += v;
          hasPre = true;
          const pd = ad === '不可归因' ? '其他' : ad;
          A.pre.byDom[pd] = (A.pre.byDom[pd] || 0) + v;
          const mis = al3 === '已收货·误标发货前';
          if (!mis) {
            A.pre.validUsd = (A.pre.validUsd || 0) + v;
            A.pre.validN = (A.pre.validN || 0) + 1;
            const po = A.pre.byL3[al3] || (A.pre.byL3[al3] = { usd: 0, n: 0, dom: pd });
            po.usd += v; po.n++;
            const dt = r[24];
            const spd = dt < 0 ? '未解析' : dt < 1 ? '<1 天 · 冲动取消窗' : dt <= 3 ? '1–3 天 · 黄金挽留窗'
              : dt <= 7 ? '4–7 天' : dt <= 14 ? '8–14 天' : '>14 天 · 定制生产期';
            const ps = A.pre.bySpd[spd] || (A.pre.bySpd[spd] = { usd: 0, n: 0 });
            ps.usd += v; ps.n++;
            const sm = A.pre.bySpdL3[spd] || (A.pre.bySpdL3[spd] = {});
            const pm = sm[al3] || (sm[al3] = { usd: 0, n: 0 });
            pm.usd += v; pm.n++;
            if (dt >= 0 && dt < 1) {
              const pf = A.pre.byFast[al3] || (A.pre.byFast[al3] = { usd: 0, n: 0 });
              pf.usd += v; pf.n++;
            }
          } else {
            A.pre.misUsd = (A.pre.misUsd || 0) + v;
            A.pre.misN = (A.pre.misN || 0) + 1;
          }
          continue;
        }
        A.real += v;
        if (ad === '不可归因') continue;
        if (!A.domReal[ad] && A.domReal[ad] !== 0) { A.domReal[ad] = 0; A.domSub[ad] = {}; A.domReason[ad] = {}; A.domReason3[ad] = {}; }
        A.domReal[ad] = (A.domReal[ad] || 0) + v;
        A.domSub[ad][al2] = (A.domSub[ad][al2] || 0) + v;
        const rz = A.domReason[ad][al2] || (A.domReason[ad][al2] = { usd: 0, n: 0 });
        rz.usd += v; rz.n++;
        const rz3 = A.domReason3[ad][al3] || (A.domReason3[ad][al3] = { usd: 0, n: 0, l2: al2 });
        rz3.usd += v; rz3.n++;
        if (ACT.indexOf(ad) >= 0) A.actionable += v;
        if (ad === '供应商') {
          if (CLAIM.has(al3)) { A.supClaim += v; A.claimable += v; }
          else { A.supNoClaim += v; }
        }
        if (ad === '物流商') A.claimable += v;

        if (ad === '物流商' && car) {
          const o = A.carrier[car] || (A.carrier[car] = { usd: 0, n: 0 }); o.usd += v; o.n++;
        }
        if (ad === '供应商') {
          if (sl.length) {
            for (const pr of sl) {
              const o = A.sku[pr[0]] || (A.sku[pr[0]] = { usd: 0, n: 0 });
              o.usd += tTot > 0 ? pr[1] * (v / tTot) : pr[1] / sl.length;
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
      if (hasPre) { A.pre.n++; A.pre.usd += tTot; }
    }
    return A;
  }

  function baseDaily() {
    const o = {};
    for (const r of R) {
      if (!r[1] || r[1] < S.from || r[1] > S.to) continue;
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

  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function downloadCSV(name, header, rows) {
    const lines = [header.map(csvCell).join(',')]
      .concat(rows.map(r => r.map(csvCell).join(',')));
    const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }

  function chipFilter(label, clearAttr) {
    return `<span class="fchip">已筛选 <b>${esc(label)}</b><i ${clearAttr}>×</i></span>`;
  }

  /* ---------- 发货前取消 · 挽单分组 ---------- */
  // 原因三级细化：可回转 = 客服能解决；源头 = 客服难回转，转治理
  const PRE_ACT = {
    '不喜欢/改主意': ['回转', '换款 / 优惠券挽留，换款不退款'],
    '尺码选错': ['回转', '免费换码，换款不退款'],
    '未说明原因': ['回转', '询问一轮，找到原因再挽留'],
    '无具体缺陷描述': ['回转', '询问一轮（规则：下单 >1 天全部可挽留）'],
    '威胁差评/拒付': ['回转', '置顶安抚 + 小额补偿券'],
    '无货源': ['回转', '主动推荐替代款，不等客户取消'],
    '延迟发货': ['回转', '进度同步 + 补偿券'],
    '折扣差额': ['回转', '补差价'],
    '运费/关税说明不清': ['回转', '解释政策 + 承担差额'],
    '退款到账延迟': ['回转', '催退款 + 安抚'],
    '支付失败': ['回转', '协助重新支付'],
    '成分不符': ['源头', '转采购：页面成分描述整改（客服难回转）'],
    '手感不符': ['源头', '页面材质描述补实物图 / 视频'],
    '厚薄不符': ['源头', '页面材质描述补实物图 / 视频'],
    '与尺码表不符': ['源头', '尺码表复核 + 模特实测数据上页'],
    '偏大': ['源头', '尺码表复核 + 模特实测数据上页'],
    '偏小': ['源头', '尺码表复核 + 模特实测数据上页'],
    '版型结构不符': ['源头', '尺码表复核 + 模特实测数据上页'],
    '缝制缺陷': ['源头', '转供应商质检'],
    '配件缺陷': ['源头', '转供应商质检'],
    '印刷缺陷': ['源头', '转供应商质检'],
    '污渍': ['源头', '转供应商质检'],
    '异味': ['源头', '转供应商质检'],
    '耐用性': ['源头', '转供应商质检'],
    '发错款/错码': ['源头', '仓库拣货校验'],
    '漏发/少件': ['源头', '仓库拣货校验'],
    '图案内容不符': ['源头', '印刷打样对版'],
    '颜色色差': ['源头', '印刷打样对版'],
    '定制内容错误': ['源头', '印刷打样对版'],
    '描述夸大': ['源头', '页面文案整改'],
    '质价不符': ['源头', '页面文案整改'],
    '产地不符': ['源头', '页面文案整改'],
    '宣传工艺不符': ['源头', '页面文案整改'],
    '运输丢件': ['体验', '催物流 + 补发'],
    '运输超期': ['体验', '催物流 + 补发'],
    '无法派送': ['体验', '催物流 + 补发'],
    '需备注': ['备注', '备注模板必填，先补全再判定'],
    '已收货·误标发货前': ['误标', '非挽单：客户实际已收货，走售后纠纷流程'],
    '等太久/未收到取消': ['回转', '生产进度播报 + 小额补偿券挽留'],
    '下错单/重复/地址错': ['回转', '免费改地址 / 取消重下'],
    '怕不合身（未收货）': ['回转', '尺码顾问：按身高体重推荐码数，换码不退款'],
    '价格与折扣不满': ['回转', '补差价 / 优惠券'],
    '看到差评/担心质量': ['回转', '展示实拍图与真实评价，打消顾虑'],
    '改主意/不需要了': ['回转', '换款 / 优惠券挽留，换款不退款'],
    '未说明原因（询问一轮）': ['回转', '询问一轮，找到原因再挽留']
  };
  const PRE_SPD = [['<1 天 · 冲动取消窗', 0, 0], ['1–3 天 · 黄金挽留窗', 1, 3], ['4–7 天', 4, 7], ['8–14 天', 8, 14], ['>14 天 · 定制生产期', 15, 9999], ['未解析', -1, -1]];
  function preSpdItems(A) {
    return PRE_SPD.slice(0, 5).map(([nm]) => {
      const o = A.pre.bySpd[nm] || { usd: 0, n: 0 };
      return [nm, o.usd, o.n, nm];
    }).filter(x => x[1] > 0);
  }
  function preAmt(A, names) {
    return names.reduce((s, n) => s + ((A.pre.byL3[n] || {}).usd || 0), 0);
  }
  function preshipBuckets(A) {
    const g = {};
    Object.entries(A.pre.byL3).forEach(([k, v]) => {
      const tg = (PRE_ACT[k] || ['回转'])[0];
      const b = tg === '源头' ? '产品与描述 · 源头治理（客服难回转）'
        : tg === '体验' ? '物流与政策 · 体验修复'
        : tg === '误标' ? '已收货误标 · 走售后（非挽单）'
        : tg === '备注' ? '其他 · 需备注补全'
        : '可回转 · 客服挽单窗口';
      const o = g[b] || (g[b] = { usd: 0, n: 0 });
      o.usd += v.usd; o.n += v.n;
    });
    return Object.entries(g).sort((a, b) => b[1].usd - a[1].usd)
      .map(([k, v]) => [k, v.usd, v.n, k]);
  }
  function preMatrix(A) {
    const l3s = Object.keys(A.pre.byL3)
      .sort((a, b) => (A.pre.byL3[b].usd) - (A.pre.byL3[a].usd));
    const colKeys = PRE_SPD.slice(0, 5).map(x => x[0]);
    return l3s.map(l3 => {
      const cells = colKeys.map(k => (A.pre.bySpdL3[k] || {})[l3] || null);
      const tot = A.pre.byL3[l3];
      return { l3, cells, tot };
    });
  }
  function preFast(A) {
    return Object.entries(A.pre.byFast).sort((a, b) => b[1].usd - a[1].usd)
      .map(([k, v]) => {
        const m = PRE_ACT[k] || ['回转', '解决客户问题后挽留'];
        return { l3: k, usd: v.usd, n: v.n, tag: m[0], act: m[1] };
      });
  }

  /* ---------- 板块一 ---------- */
  function sec1(A, rows) {
    const tot = rows.length;
    const attr = Object.values(A.typeN).reduce((a, b) => a + b, 0);
    // 只展示三类有效诉求；噪音 / 未归因不进图，领导版不展示内部中间口径
    const items = ['complaint', 'inquiry', 'request'].filter(t => A.typeN[t]).map(t => [TYPES[t], A.typeN[t], null, t]);
    const shops = Object.entries(A.shopN).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => [k.replace(' -pod', ''), v, null, k]);
    const cos = Object.entries(A.countryN).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => [k, v, null, k]);
    const comp = A.typeN['complaint'] || 0;
    // 本区间来信工单号数（真实口径，不再用全局 meta）
    const mailN = rows.filter(r => r[25] === 1).length;
    // 订单数：仅当区间刚好覆盖整月时才有分母
    const OB = META.orders_by_month || {};
    const ymdOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const monthsInRange = (() => {
      const out = [];
      let d = new Date(S.from + 'T00:00:00');
      const e = new Date(S.to + 'T00:00:00');
      while (d <= e) {
        out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
        d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      }
      return out;
    })();
    const lastDayOf = m => { const [y, mo] = m.split('-').map(Number); return ymdOf(new Date(y, mo, 0)); };
    const wholeMonths = monthsInRange.length > 0
      && S.from === monthsInRange[0] + '-01'
      && S.to === lastDayOf(monthsInRange[monthsInRange.length - 1]);
    const ordersInRange = wholeMonths ? monthsInRange.reduce((s, m) => s + (OB[m] || 0), 0) : null;
    let det1 = [];
    if (S.type) {
      det1 = rows.filter(r => S.type === 'none' ? !dec('type', r[4]) : dec('type', r[4]) === S.type).slice(0, 80);
    }
    const kp = [
      ['系统工单总量', num(tot), `本区间客户来信 ${num(mailN)} 个工单号 · 团队处理量 ${num(META.team_workload)} 人次（全局口径）`, ''],
      ['客诉工单', num(comp), `占有效诉求 ${pc(comp, items.reduce((s, x) => s + x[1], 0))} · 语音 / 邮件 / 站信全部归并`, 'acc'],
      ['咨询工单', num(A.typeN['inquiry'] || 0), `服务请求 ${num(A.typeN['request'] || 0)} · 有效诉求合计 ${num(items.reduce((s, x) => s + x[1], 0))} 单`, ''],
      ['客诉占订单比', ordersInRange ? pc(comp, ordersInRange) : '—',
        ordersInRange ? `本区间订单 ${num(ordersInRange)} · 每百单客诉 ${(comp / ordersInRange * 100).toFixed(1)} 件（工单按来信日、订单按下单日，跨月到货会使月初占比偏高）`
          : '订单数只有月度口径，当前区间不足整月，暂不给占比', ''],
    ];
    const isDay = S.from === S.to;
    return `<div class="sec" id="s1">
      <div class="sec-h"><span class="n">1</span><h2>工单构成</h2>
        <span class="sub">客户来信按诉求性质归类，先界定分析口径</span><span class="tag">口径：工单数</span></div>
      <div class="k4">${kp.map(([a, b, c, cls]) => `<div class="kp ${cls}"><div class="k">${a}</div><div class="v">${b}</div><div class="s">${esc(c)}</div></div>`).join('')}</div>

      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>诉求性质构成</h3><span class="u">工单数</span><span class="r">有效诉求合计 ${num(items.reduce((s, x) => s + x[1], 0))} 单</span></div>
        <div class="cd-b">${bars(items, tot, n => TCOL[n] || '#94a3b8', { attr: 'data-type', hl: S.type })}
          <div class="nt"><b>工单口径对齐：</b>本区间系统工单 ${num(tot)} 个，其中 <b>${num(mailN)}</b> 个有客户来信（其余仅来自退款登记）。
            团队看板的「回邮工单量 ${num(META.team_workload)} 人次」是按处理人次累计（同一工单多次跟进会重复计），且为<b>全局口径</b>，与本区间工单数不可相减。
            另有部分内部记录 / 系统噪音工单不计入分析。<b>点任一行看该类工单明细。</b></div></div>
      </div>

      ${S.type ? `<div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>工单明细 · ${S.type === 'none' ? '未归因' : esc(TYPES[S.type] || S.type)}</h3><span class="u">可核查</span>
          <span class="r">${chipFilter(S.type === 'none' ? '未归因' : (TYPES[S.type] || S.type), 'data-clr-t')}显示 ${det1.length} 条</span></div>
        <div class="cd-b" style="padding-top:12px"><div class="tw"><table class="tb"><thead><tr>
          <th>工单号</th><th>日期</th><th>店铺</th><th>国家</th><th>五级实体</th><th>客户原话</th>
        </tr></thead><tbody>${det1.map(r => `<tr>
          <td class="mono">${esc(r[0])}</td>
          <td class="dim">${esc(r[1] || '—')}</td>
          <td class="dim">${esc(dec('shop', r[11]).replace(' -pod', '') || '—')}</td>
          <td class="dim">${esc(dec('country', r[10]) || '—')}</td>
          <td class="mono dim">${esc(r[19] || '—')}</td>
          <td style="max-width:420px;font-size:11.5px;color:var(--mut)">${esc((r[14] || '').slice(0, 110))}</td>
        </tr>`).join('')}</tbody></table></div></div></div>` : ''}

      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>客诉量日趋势</h3><span class="u">客诉件数</span>
          <span class="r">${isDay ? `已选 ${S.from.slice(5)} · <b class="lk" data-day="${S.from}">取消筛选</b>` : '点击任一柱体可筛选该日'}</span></div>
        <div class="cd-b">${trend(baseDaily())}</div>
      </div>

      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>发货前取消 · 挽单分析</h3><span class="u">美元 · 岗位价值主战场</span>
          <span class="r">有效取消 ${num(A.pre.validN || 0)} 笔 · ${usd(A.pre.validUsd || 0)}${A.pre.misUsd ? ` · 另有已收货误标 ${num(A.pre.misN || 0)} 笔 ${usd(A.pre.misUsd)} 已剔除走售后` : ''}</span></div>
        <div class="cd-b">
          <div style="margin-bottom:14px">
            <div class="ch" style="margin-bottom:8px">取消速度 · 客户来信距下单多久（挽单窗口，已剔除误标）</div>
            ${bars(preSpdItems(A), A.pre.validUsd || 0, n => ({
              '<1 天 · 冲动取消窗': '#94a3b8', '1–3 天 · 黄金挽留窗': '#1e40af',
              '4–7 天': '#3b82f6', '8–14 天': '#2563eb', '>14 天 · 定制生产期': '#c0392b'
            }[n] || '#94a3b8'), { money: true, unit: '笔' })}
          </div>
          <div class="tw" style="max-height:460px"><table class="tb"><thead><tr>
            <th>取消原因（客户原话判定）</th>
            ${PRE_SPD.slice(0, 5).map(([nm]) => `<th class="num">${esc(nm.split(' · ')[0])}</th>`).join('')}
            <th class="num">合计金额</th><th class="num">合计笔数</th><th>客服动作</th>
          </tr></thead><tbody>
            ${preMatrix(A).map(x => `<tr>
              <td><b>${esc(x.l3)}</b></td>
              ${x.cells.map(c => c ? `<td class="num">${num(c.n)} 笔<br><span class="amt loss" style="font-size:11.5px">${usd2(c.usd)}</span></td>` : '<td class="num" style="color:var(--line)">—</td>').join('')}
              <td class="num amt loss"><b>${usd2(x.tot.usd)}</b></td>
              <td class="num dim">${num(x.tot.n)}</td>
              <td class="dim" style="font-size:11.5px">${esc((PRE_ACT[x.l3] || ['回转', '解决客户问题后挽留'])[1])}</td>
            </tr>`).join('')}
          </tbody></table></div>
          <div class="nt" style="margin-top:12px"><b>挽单规则（现行）：</b>
            客户来信距下单 <b>&lt;1 天</b>：除可回转原因外直接取消，人工挽单不介入——拦截靠<b>下单后自动确认邮件</b>（尺码确认 + 改款入口），把冲动取消挡在付款后 1 小时内；
            <b>&gt;1 天</b>：全部可挽留——<b>有具体原因就解决客户问题</b>（免费换码 / 换款 / 补差价 / 催物流），<b>没有具体原因就询问一轮</b>，找到原因再挽留。
            80% 的取消发生在下单 14 天后（定制生产期），这正是生产进度主动播报能拦截的窗口。
            <b>挽单回流（预留）：</b>工单系统打「挽单成功」标记后按周导出（工单号 / 客服 / 挽回金额 / 方式），
            看板将自动生成挽单率、挽回金额与按客服排名，纳入客服考核——字段已预留，数据一到即出图。</div>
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
      .sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, v]) => {
        if (isSku) {
          const m = SM[k] || [];
          return [k, v, null, k, (m[0] || '').slice(0, 26)];
        }
        return [dom === '客服' ? agName(k) : k, v, null, k, dom === '客服' ? agTeam(k) : ''];
      });
    const nEnt = enti.reduce((s, x) => s + x[1], 0);

    let det = rows.filter(r => dec('type', r[4]) === 'complaint' && dec('dom', r[5]) === dom);
    if (dom === '客服') det = det.filter(r => CN[dec('agent', r[12])]);
    // 实体未归集的（Lsaas 订单未导出 / 未匹配）不展示
    det = det.filter(r => !/未导出|未上传|未匹配|未识别/.test(r[19] || ''));
    if (S.ent2) det = det.filter(r => (r[19] || '') === S.ent2);
    det = det.slice(0, 60);
    const attr = Object.values(A.typeN).reduce((a, b) => a + b, 0);
    const kpi = [['客诉总量', num(tot), `占已归因 ${pc(tot, attr)}`, 'acc']]
      .concat(items.slice(0, 3).map(x => [x[0] + '责任', num(x[1]), `占客诉 ${pc(x[1], tot)}`, '']));

    return `<div class="sec" id="s2">
      <div class="sec-h"><span class="n">2</span><h2>客诉结构</h2>
        <span class="sub">按客诉责任方划分，逐级穿透至可执行实体</span><span class="tag">口径：客诉件数</span></div>
      <div class="k4">${kpi.map(([a, b, c, cls]) => `<div class="kp ${cls}"><div class="k">${a}</div><div class="v">${b}</div><div class="s">${esc(c)}</div></div>`).join('')}</div>

      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>客诉责任方分布</h3><span class="u">客诉件数</span>
          <span class="r">合计 ${num(tot)} 单 · 点击切换下钻</span></div>
        <div class="cd-b">${bars(items, tot, n => DC[n], { attr: 'data-dom', hl: dom })}
          <div class="nt">责任方<b>互斥且穷尽</b>：每单客诉只归属一个责任方。
            客服责任指客诉对象即为服务本身（承诺未兑现、长期不回复、态度推诿），<b>仅计 POD 团队成员</b>，普货渠道客服不在本看板口径内。</div></div>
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
            <div class="ch">${esc(ENT_LABEL[dom] || '五级 · 实体')}
              <span class="hint">—— 当前「${esc(curL2 || '全部')}」下的实体分布，按件数降序，点击看明细</span></div>
            ${bars(enti, nEnt, '#475569', { attr: 'data-ent2', hl: S.ent2 })}
          </div>
        </div>
      </div>

      <div class="cd"><div class="cd-h"><h3>客诉明细 · ${esc(dom)}</h3><span class="u">可核查</span>
        <span class="r">${S.ent2 ? chipFilter(S.ent2, 'data-clr2') : ''}显示 ${det.length} 条 · 工单号可在回邮系统反查</span></div>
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
          <td class="mono dim">${esc(dom === '客服' ? agName(r[19]) : (r[19] || '—'))}</td>
          <td style="max-width:300px;font-size:11.5px;color:var(--mut)">${esc((r[14] || '').slice(0, 80))}</td>
        </tr>`).join('')}</tbody></table></div></div></div>
    </div>`;
  }

  /* ---------- 板块三 ---------- */
  function sec3(A, rows) {
    const act = ACT.filter(d => A.domReal[d] > 0).map(d => [d, A.domReal[d], null, d]).sort((a, b) => b[1] - a[1]);
    const cur = S.tab && A.domReal[S.tab] > 0 ? S.tab : (act[0] ? act[0][0] : '供应商');
    const curAmt = A.domReal[cur] || 0;
    const custAmt = A.domReal['客户'] || 0;

    // 原因构成（当前责任方）+ 可理赔拆分 + L3 下钻
    const r3 = A.domReason3[cur] || {};
    const l2agg = {};
    Object.entries(r3).forEach(([l3, v]) => {
      const o = l2agg[v.l2] || (l2agg[v.l2] = { claim: 0, noclaim: 0, n: 0 });
      if (CLAIM.has(l3)) o.claim += v.usd; else o.noclaim += v.usd;
      o.n += v.n;
    });
    const mk = pick => Object.entries(l2agg).filter(([, o]) => pick(o) > 0)
      .sort((a, b) => pick(b[1]) - pick(a[1]))
      .map(([k, o]) => [k, pick(o), o.n, k]);
    const rClaim = mk(o => o.claim), rNo = mk(o => o.noclaim);
    const claimAmt = rClaim.reduce((s, x) => s + x[1], 0);
    const noAmt = rNo.reduce((s, x) => s + x[1], 0);
    const l3i = S.reason ? Object.entries(r3).filter(([, v]) => v.l2 === S.reason)
      .sort((a, b) => b[1].usd - a[1].usd).map(([k, v]) => [k, v.usd, v.n, k]) : [];

    // 跨部门汇总：可干预全量 × 原因
    const DEPT = { '供应商': '采购 / 供应商管理', '物流商': '物流', '客服': '客服主管', '平台运营': '运营 / 技术' };
    const sum = [];
    ACT.forEach(d => Object.entries(A.domReason3[d] || {}).forEach(([k, v]) => sum.push([d, v.l2, k, v.usd, v.n])));
    sum.sort((a, b) => b[3] - a[3]);

    const kp = [
      ['退款总额', usd(A.refund), `发货前取消 ${usd(A.preship)} 见板块一挽单分析`, ''],
      ['可追偿金额', usd(A.claimable), `供应商可理赔 ${usd(A.supClaim)} + 物流商 ${usd(A.domReal['物流商'] || 0)}`, 'acc'],
      ['可追偿占退款', pc(A.claimable, A.refund), '每一元都有明确追偿对象', ''],
      ['发货前取消', usd(A.preship), `占退款 ${pc(A.preship, A.refund)} · 客服可介入挽单`, ''],
    ];
    const claimRows = [
      ['供应商', A.supClaim, null, '供应商'],
      ['物流商', A.domReal['物流商'] || 0, null, '物流商'],
    ];

    let entity = '';
    if (cur === '物流商') {
      const it = Object.entries(A.carrier).sort((a, b) => b[1].usd - a[1].usd)
        .map(([k, v]) => [k, v.usd, v.n, k]);
      const known = it.reduce((s, x) => s + x[1], 0);
      entity = `<div class="cd"><div class="cd-h"><h3>承运商资损归集</h3><span class="u">美元</span>
        <span class="r">可归集 ${usd(known)} / ${usd(curAmt)} · 按金额降序 · 点击看明细</span></div><div class="cd-b">
        ${bars(it, known, '#b45309', { money: true, attr: 'data-ent', hl: S.ent })}
        <div class="nt">物流商责任最终落到<b>具体承运商</b>，每一行都是可发起索赔的主体。
          承运商按运单号确定：优先用订单承运商，订单缺失时从客户或客服正文里抓运单号匹配马帮运单库。
          另有 <b>${usd(curAmt - known)}（${pc(curAmt - known, curAmt)}）</b>找不到承运商，<b>不入图也不入明细</b>，需补单号后才能索赔。</div></div></div>`;
    } else if (cur === '供应商') {
      const all = Object.entries(A.sku).sort((a, b) => b[1].usd - a[1].usd);
      const it = all.slice(0, 20);
      const oos = rows.reduce((s, r) => s + r[13].filter(a => dec('stage', a[3]) === PRE
        && dec('dom', a[0]) === '供应商' && dec('l2', a[1]) === '供应能力')
        .reduce((x, a) => x + a[4], 0), 0);
      entity = `<div class="cd"><div class="cd-h"><h3>SKU 资损归集 TOP 20</h3><span class="u">美元</span>
        <span class="r">共 ${num(all.length)} 个 SKU · 合计 ${usd(curAmt)} · 点击看明细</span></div>
        <div class="cd-b" style="padding-top:12px"><div class="tw"><table class="tb"><thead><tr>
        <th>SKU</th><th>商品名称</th><th>店铺</th><th class="num">资损单量</th><th class="num">资损金额</th><th class="num">参考单价</th><th class="num">≈件数</th></tr></thead><tbody>
        ${it.map(([k, v]) => {
          const m = SM[k] || [];
          const up = Number(m[2]) || 0;
          const on = S.ent === k ? ' class="on"' : '';
          return `<tr${on} data-ent="${esc(k)}" style="cursor:pointer"><td class="mono">${esc(k)}</td>
            <td>${esc((m[0] || '—').slice(0, 40))}</td>
            <td class="dim">${esc((m[1] || '—').replace(' -pod', ''))}</td>
            <td class="num">${num(v.n)}</td>
            <td class="num amt loss">${usd2(v.usd)}</td>
            <td class="num dim">${up ? usd2(up) : '—'}</td>
            <td class="num">${up ? (v.usd / up).toFixed(1) : '—'}</td></tr>`;
        }).join('')}</tbody></table></div>
        <div class="nt">供应商责任最终落到<b>具体 SKU</b>：这是向工厂对账、改款、改描述的入口。
          金额按订单明细的<b>实际货值（单价 × 件数）占比</b>分摊，不按件数均分，与真实订单金额一致。
          <b>缺货/无货源 ${usd(oos)}</b>属发货前取消（订单流失，无货值沉没），不计入资损，但仍是备货问题，已保留在板块二客诉中。</div></div></div>`;
    } else if (cur === '客服') {
      const it = Object.entries(A.agent).sort((a, b) => b[1].usd - a[1].usd).slice(0, 15)
        .map(([k, v]) => [agName(k), v.usd, v.n, k, agTeam(k)]);
      entity = `<div class="cd"><div class="cd-h"><h3>客服人员让利归集</h3><span class="u">美元</span>
        <span class="r">合计 ${usd(curAmt)} · 点击看明细</span></div><div class="cd-b">
        ${bars(it, curAmt, '#6d28d9', { money: true, attr: 'data-ent', hl: S.ent })}
        <div class="nt">按新口径，<b>客户自身原因（改主意/不喜欢/未说明原因）的退款 100% 归客户</b>，不再拆分给客服。
          所以客服在金额维度几乎为 0：服务问题（慢回、推诸、承诺未兑现）本来就不直接产生退款。
          客服的考核看板块二的 ${num(A.domN['客服'] || 0)} 单服务投诉与响应时效，不是看钱。
          另有<b>政策外让利 ${usd((D.cs_special || {}).concede_usd || 0)}（${num((D.cs_special || {}).concede_tickets || 0)} 单）</b>——
          客户自身原因却给了 100% 全额退款、超出 ${META.policy_max}% 安抚上限的部分，作为管理尺度指标单列，不挂到个人头上。</div></div></div>`;
    } else {
      entity = '';
    }

    let det = rows.filter(r => r[13].some(a => dec('stage', a[3]) !== PRE && dec('dom', a[0]) === cur));
    if (S.ent) det = det.filter(r => entOf(r, cur) === S.ent);
    if (S.reason) det = det.filter(r => r[13].some(a => dec('stage', a[3]) === PRE ? false
      : (dec('dom', a[0]) === cur && dec('l2', a[1]) === S.reason)));
    if (S.l3r) det = det.filter(r => r[13].some(a => dec('stage', a[3]) !== PRE
      && dec('dom', a[0]) === cur && dec('l3', a[2]) === S.l3r));
    // 找不到承运商 / 无 SKU 的，不展示
    if (cur === '物流商') det = det.filter(r => dec('carrier', r[17]));
    if (cur === '供应商') det = det.filter(r => (r[18] || '').split(',')[0]);
    det = det.sort((a, b) => b[2] - a[2]);
    const detAll = det;
    det = detAll.slice(0, 50);

    // 承运商索赔清单（沿用当前筛选，导出全量）
    let claimCard = '', claimCsv = [];
    if (cur === '物流商') {
      claimCsv = detAll.map(r => {
        const last = r[13].filter(a => dec('stage', a[3]) !== PRE && dec('dom', a[0]) === '物流商');
        return {
          carrier: dec('carrier', r[17]), trk: r[22] || '', oid: r[23] || '', tid: r[0],
          date: r[1] || '', l2: last.length ? dec('l2', last[0][1]) : '',
          l3: last.length ? dec('l3', last[0][2]) : '',
          amt: last.reduce((s, a) => s + a[4], 0),
          shop: dec('shop', r[11]).replace(' -pod', ''), country: dec('country', r[10])
        };
      });
      // 客观可举证才入索赔单：无具体原因的另列
      const excl = claimCsv.filter(c => c.l3 === '无具体缺陷描述');
      claimCsv = claimCsv.filter(c => c.l3 !== '无具体缺陷描述')
        .sort((a, b) => a.carrier.localeCompare(b.carrier) || b.amt - a.amt);
      const exclSum = excl.reduce((s, x) => s + x.amt, 0);
      const byC = {};
      claimCsv.forEach(c => (byC[c.carrier] = byC[c.carrier] || []).push(c));
      const order = Object.keys(byC).sort((a, b) =>
        byC[b].reduce((s, x) => s + x.amt, 0) - byC[a].reduce((s, x) => s + x.amt, 0));
      const trkMiss = claimCsv.filter(c => !c.trk).length;
      let shown = 0;
      const body = order.map(car => {
        const list = byC[car];
        const sum = list.reduce((s, x) => s + x.amt, 0);
        let html = `<tr class="grp"><td colspan="7">${esc(car)} · ${list.length} 单 · 小计 <b>${usd2(sum)}</b></td></tr>`;
        for (const c of list) {
          if (shown >= 200) break;
          shown++;
          html += `<tr><td class="mono">${esc(c.trk || '缺运单号')}</td>
            <td class="mono dim">${esc(c.oid.slice(0, 26) || '—')}</td>
            <td class="mono dim">${esc(c.tid)}</td>
            <td class="dim">${esc(c.date)}</td>
            <td>${esc(c.l2)}</td>
            <td class="dim">${esc(c.l3)}</td>
            <td class="num amt loss">${usd2(c.amt)}</td></tr>`;
        }
        return html;
      }).join('');
      claimCard = `<div class="cd" style="margin-bottom:14px"><div class="cd-h"><h3>承运商索赔清单</h3><span class="u">可直接导出</span>
        <span class="r">${num(claimCsv.length)} 单 · 合计 ${usd2(claimCsv.reduce((s, x) => s + x.amt, 0))}
        ${trkMiss ? `· <b class="warn">${num(trkMiss)} 单缺运单号</b>` : ''}
        <button class="btn-x" id="expClaim">导出 CSV</button></span></div>
        <div class="cd-b" style="padding-top:12px"><div class="tw" style="max-height:520px"><table class="tb"><thead><tr>
          <th>运单号</th><th>订单号</th><th>工单号</th><th>退款日期</th><th>问题大类</th><th>具体原因</th><th class="num">计入物流商</th>
        </tr></thead><tbody>${body}</tbody></table></div>
        <div class="nt">按承运商分组，组内按金额降序，导出列：承运商 / 运单号 / 订单号 / 工单号 / 退款日期 / 问题大类 / 具体原因 / 金额 / 店铺 / 目的国。
          导出会跟随当前筛选（月份、店铺、已选承运商）。
          ${excl.length ? `<b>另有 ${num(excl.length)} 单 ${usd2(exclSum)} 只有「无具体缺陷描述」，证据不足，未列入索赔单。</b>` : ''}</div></div></div>`;
    }

    window.__CLAIM = claimCsv;

    // 供应商对账单（只列可理赔，按 SKU 分组）
    let supCard = '', supCsv = [];
    if (cur === '供应商') {
      const lines = [];
      detAll.forEach(r => {
        const last = r[13].filter(a => dec('stage', a[3]) !== PRE && dec('dom', a[0]) === '供应商');
        if (!last.length) return;
        const supAmt = last.reduce((s, a) => s + a[4], 0);
        const l2 = dec('l2', last[0][1]), l3 = dec('l3', last[0][2]);
        if (!CLAIM.has(l3)) return;
        const tTot = r[2] || 0;
        const scale = tTot > 0 ? supAmt / tTot : 1;
        const sl = r[20] || [];
        const push = (sku, amt) => {
          const m = SM[sku] || [];
          lines.push({
            sku: sku || '未匹配SKU', name: m[0] || '', shop: (m[1] || '').replace(' -pod', ''),
            up: Number(m[2]) || 0, tid: r[0], date: r[1] || '', l2, l3,
            oid: r[23] || '', tAmt: tTot, amt
          });
        };
        if (sl.length) sl.forEach(([sku, amt]) => push(sku, amt * scale));
        else push((r[18] || '').split(',')[0], supAmt);
      });
      supCsv = lines.sort((a, b) => a.sku.localeCompare(b.sku) || b.amt - a.amt);
      const byS = {};
      supCsv.forEach(x => (byS[x.sku] = byS[x.sku] || []).push(x));
      const sOrder = Object.keys(byS).sort((a, b) =>
        byS[b].reduce((s, x) => s + x.amt, 0) - byS[a].reduce((s, x) => s + x.amt, 0));
      const total = supCsv.reduce((s, x) => s + x.amt, 0);
      let sn = 0;
      const body = sOrder.map(sku => {
        const list = byS[sku];
        const sum = list.reduce((s, x) => s + x.amt, 0);
        const nm = list[0].name || '—';
        const up = list[0].up;
        let html = `<tr class="grp"><td colspan="7">${esc(sku)} · ${esc(nm.slice(0, 34))}
          · ${list.length} 笔 · 小计 <b>${usd2(sum)}</b>
          ${up ? `<span class="qty">≈ ${(sum / up).toFixed(1)} 件</span>` : ''}</td></tr>`;
        for (const x of list) {
          if (sn >= 200) break;
          sn++;
          html += `<tr><td class="mono dim">${esc(x.tid)}</td>
            <td class="dim">${esc(x.date)}</td>
            <td>${esc(x.l2)}</td>
            <td class="dim">${esc(x.l3)}</td>
            <td class="mono dim">${esc(x.oid.slice(0, 24) || '—')}</td>
            <td class="num dim">${usd2(x.tAmt)}</td>
            <td class="num amt loss">${usd2(x.amt)}</td></tr>`;
        }
        return html;
      }).join('');
      supCard = `<div class="cd" style="margin-bottom:14px"><div class="cd-h"><h3>供应商对账单</h3><span class="u">可直接导出</span>
        <span class="r">${num(sOrder.length)} 个 SKU · ${num(supCsv.length)} 笔 · 合计 ${usd2(total)}
        <button class="btn-x" id="expSup">导出 CSV</button></span></div>
        <div class="cd-b" style="padding-top:12px"><div class="tw" style="max-height:520px"><table class="tb"><thead><tr>
          <th>工单号</th><th>退款日期</th><th>问题大类</th><th>具体原因</th><th>订单号</th><th class="num">该单退款</th><th class="num">本 SKU 计入</th>
        </tr></thead><tbody>${body}</tbody></table></div>
        <div class="nt">只列<b>可理赔</b>的客观缺陷（主观预期、无法指向缺陷不进对账单），按 SKU 分组、组内金额降序。
          一笔退款含多个 SKU 时按<b>实际货值（单价×件数）</b>分摊。导出跟随当前筛选。</div></div></div>`;
    }
    window.__SUP = supCsv;
    const entCol = { '物流商': '承运商', '供应商': 'SKU', '客服': '客服人员', '客户': '店铺', '平台运营': '店铺' }[cur] || '实体';
    const entVal = r => {
      const v = entOf(r, cur);
      if (cur === '客服') return agName(v) + (agTeam(v) ? ' · ' + agTeam(v) : '');
      return v || '—';
    };

    return `<div class="sec" id="s3">
      <div class="sec-h"><span class="n">3</span><h2>可追偿资损</h2>
        <span class="sub">已交运后退款、责任方明确且有客观凭证可直接发起追偿的金额</span><span class="tag">口径：美元</span></div>
      <div class="k4">${kp.map(([a, b, c, cls]) => `<div class="kp ${cls}"><div class="k">${a}</div><div class="v">${b}</div><div class="s">${esc(c)}</div></div>`).join('')}</div>

      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>资损归因</h3><span class="u">美元</span>
          <span class="r">仅含已交运 · 点击责任方切换实体归集</span></div>
        <div class="cd-b">
          <div class="stg3" style="margin-bottom:14px">
            <div class="sg"><div class="t">退款总额</div><div class="v">${usd(A.refund)}</div>
              <div class="d">全部退款登记</div></div>
            <div class="sg hi"><div class="t">可追偿金额</div><div class="v">${usd(A.claimable)}</div>
              <div class="d">占退款总额 ${pc(A.claimable, A.refund)}：供应商可理赔 ${usd(A.supClaim)} + 物流商 ${usd(A.domReal['物流商'] || 0)}</div></div>
            <div class="sg hi"><div class="t">发货前取消</div><div class="v">${usd(A.preship)}</div>
              <div class="d">占退款 ${pc(A.preship, A.refund)} · 客服挽单主战场，见板块一</div></div>
          </div>
          ${bars(claimRows, A.claimable, n => DC[n], { attr: 'data-tab', hl: cur, money: true })}
          <div class="nt"><b>可追偿 = 供应商可理赔 + 物流商</b>，每一元都有明确对象：承运商按运单号、供应商按 SKU，对应清单可直接导出。
            供应商责任中只有客观缺陷部分（${usd(A.supClaim)}）能拿去理赔，主观预期部分无凭证、不追偿。
            发货前取消只退回客户款项，未产生货值与运费损失，不计入追偿——但它是客服<b>挽单干预</b>的窗口，分析见板块一。</div>
        </div>
      </div>

      <div class="cd" style="margin-bottom:14px">
        <div class="cd-h"><h3>${esc(cur)} · 资损原因构成</h3><span class="u">美元</span>
          <span class="r">合计 ${usd(curAmt)} · 点大类下钻到具体原因</span></div>
        <div class="cd-b">
          ${cur === '供应商' ? `
            <div class="grp-h ok">可向供应商理赔 <b>${usd(claimAmt)}</b>
              <span>客观缺陷：有照片 / 有实测 / 页面与实物可对版</span></div>
            ${bars(rClaim, claimAmt, '#b91c1c', { money: true, unit: '笔', attr: 'data-rsn', hl: S.reason })}
            <div class="nt" style="margin-top:12px">
              <b>判定原则：客观可举证才可理赔。</b>
              另有主观预期与无法指向缺陷 <b>${usd(noAmt)}</b>（手感 / 厚薄 / 偏大偏小 / 成分与色差无凭证），无客观依据、工厂不会认，<b>不列入追偿，不在本页展示</b>。
              成分不符若取得检测报告、色差若取得色卡对比，即可转入可理赔。
              ${META.size_measure_ready
                ? `<span class="ok">尺码实测已接入 ${num(META.size_measure_n)} 条，自动按 ±3cm 切分。</span>`
                : `<span class="pend">尺码实测字段已预留（±3cm 阈值），退货仓数据接入后「偏大 / 偏小」中实测超 3cm 的部分自动转入可理赔。</span>`}
            </div>
          ` : bars(mk(o => o.claim + o.noclaim), curAmt, DC[cur], { money: true, unit: '笔', attr: 'data-rsn', hl: S.reason })}
          ${S.reason && l3i.length ? `<div class="l3box">
            <div class="ch">${esc(S.reason)} · 具体原因（三级）<span class="hint">点一行下方明细会收到该原因</span></div>
            ${bars(l3i, l3i.reduce((s, x) => s + x[1], 0), '#7da2e8', { money: true, unit: '笔', attr: 'data-l3r', hl: S.l3r })}
          </div>` : ''}
          <div class="nt">这是「${esc(cur)}」责任下真正要改的东西，<b>点大类</b>会展开三级具体原因，再点三级收窄下方明细。</div>
        </div>
      </div>

      ${entity}

      ${claimCard}
      ${supCard}

      <div class="cd"><div class="cd-h"><h3>资损明细 · ${esc(cur)}</h3><span class="u">可核查</span>
        <span class="r">${S.reason ? chipFilter('原因：' + S.reason, 'data-clr') : ''}${S.ent ? chipFilter(cur === '客服' ? agName(S.ent) : S.ent, 'data-clr') : ''}金额 TOP ${det.length} · 工单号可反查</span></div>
        <div class="cd-b" style="padding-top:12px">
        <div class="tw"><table class="tb"><thead><tr>
          <th>工单号</th><th>退款日期</th><th>${esc(entCol)}</th><th>问题大类</th><th>责任原因</th><th class="num">该单退款</th><th class="num">计入${esc(cur)}</th>
        </tr></thead><tbody>${det.map(r => {
          const last = r[13].filter(a => dec('stage', a[3]) !== PRE && dec('dom', a[0]) === cur);
          const amt = last.reduce((s, a) => s + a[4], 0);
          const rl2 = last.length ? dec('l2', last[0][1]) : '';
          const rl3 = last.length ? dec('l3', last[0][2]) : '';
          return `<tr><td class="mono">${esc(r[0])}</td>
            <td class="dim">${esc(r[1] || '—')}</td>
            <td class="mono dim">${esc(entVal(r))}</td>
            <td>${esc(rl2 || '—')}</td>
            <td class="dim">${esc(rl3 || '—')}</td>
            <td class="num dim">${usd2(r[2])}</td>
            <td class="num amt loss">${usd2(amt)}</td></tr>`;
        }).join('')}</tbody></table></div></div></div>

      <div class="cd" style="margin-top:14px"><div class="cd-h"><h3>资损原因汇总（跨部门）</h3><span class="u">美元</span>
        <span class="r">共 ${num(sum.length)} 项原因 · 点击切换责任方</span></div>
        <div class="cd-b" style="padding-top:12px"><div class="tw"><table class="tb"><thead><tr>
        <th>责任方</th><th>问题大类</th><th>具体原因</th><th>对接部门</th><th class="num">资损金额</th><th class="num">笔数</th><th class="num">是否可追偿</th>
        </tr></thead><tbody>${sum.slice(0, 20).map(([d, l2, l3, v, n]) => `<tr data-tab="${esc(d)}" style="cursor:pointer">
          <td><span class="tg ${d === '供应商' ? 'sup' : d === '物流商' ? 'log' : d === '客服' ? 'cs' : 'ops'}">${esc(d)}</span></td>
          <td class="dim">${esc(l2)}</td>
          <td>${esc(l3)}</td>
          <td class="dim">${esc(DEPT[d] || '—')}</td>
          <td class="num amt loss">${usd2(v)}</td>
          <td class="num dim">${num(n)}</td>
          <td class="num dim">${(d === '物流商' || (d === '供应商' && CLAIM.has(l3))) ? '<b style="color:#0f766e">✓ 可追偿</b>' : '—'}</td></tr>`).join('')}</tbody></table></div>
        <div class="nt">跨部门只看这张表就够：金额最大的原因在顶部，右边是对接部门，最后一列标出能否直接发起追偿。
          点行可切到该责任方，再看具体承运商 / SKU / 客服人员与逐单明细。</div></div></div>
    </div>`;
  }

  /* ---------- 板块四 · 体验洞察 ---------- */
  function sec4(A, rows) {
    const fmtD = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const W = (() => {
      const out = [];
      let d = new Date(S.from + 'T00:00:00');
      // 截止到「范围内有数据的最后一天」，不画空周
      let last = S.to;
      const ds = rows.map(r => r[1]).filter(Boolean).sort();
      if (ds.length) last = ds[ds.length - 1] < S.to ? ds[ds.length - 1] : S.to;
      const end = new Date(last + 'T00:00:00');
      let i = 1;
      while (d <= end && i <= 10) {
        const s = new Date(d);
        const e = new Date(d); e.setDate(e.getDate() + 6);
        const ee = e > end ? end : e;
        out.push(['W' + i, fmtD(s).slice(5) + '–' + fmtD(ee).slice(5), fmtD(s), fmtD(ee)]);
        d = new Date(ee); d.setDate(d.getDate() + 1);
        i++;
      }
      return out;
    })();
    const wk = W.map(([nm, lab, a, b]) => {
      const inW = rows.filter(r => r[1] >= a && r[1] <= b);
      const comp = inW.filter(r => dec('type', r[4]) === 'complaint');
      const amt = inW.reduce((s, r) => s + (r[2] || 0), 0);
      return [nm, lab, comp.length, amt];
    });
    const maxN = Math.max(...wk.map(w => w[2])) || 1;
    // 环比 + 一句话结论
    const wow = (cur, prev) => (prev > 0 ? (cur - prev) / prev * 100 : null);
    const arrow = v => v == null ? '<span class="dim">—</span>'
      : v > 0 ? `<b style="color:#c0392b">▲ ${v.toFixed(0)}%</b>`
      : v < 0 ? `<b style="color:#0f766e">▼ ${Math.abs(v).toFixed(0)}%</b>`
      : '<span class="dim">持平</span>';
    const w1 = wk[0], wL = wk[wk.length - 1];
    const nDrop = wow(wL[2], w1[2]), aDrop = wow(wL[3], w1[3]);
    const avg1 = w1[2] ? w1[3] / w1[2] : 0, avgL = wL[2] ? wL[3] / wL[2] : 0;
    const verdict = wk.length < 2
      ? `本区间只有 ${wk.length} 个完整周（${w1[1]}），客诉 ${num(w1[2])} 单、退款 ${usd2(w1[3])}、单均 ${usd2(avg1)}——周数不足，暂不做环比判断。`
      : `客诉单量从 ${w1[0]} 的 ${num(w1[2])} 变为 ${wL[0]} 的 ${num(wL[2])}（${nDrop == null ? '—' : (nDrop > 0 ? '+' : '') + nDrop.toFixed(0) + '%'}），`
        + `单均退款从 ${usd2(avg1)} 变为 ${usd2(avgL)} —— ${(nDrop < 0 && avgL > avg1) ? '<b>问题在变少，但每单赔得更多</b>' : (nDrop < 0 && avgL <= avg1) ? '<b>量与单均同步下降，是真的好转</b>' : (nDrop > 0 ? '<b>问题在变多，需要重视</b>' : '<b>量与金额同步变化</b>')}。`;

    const country = {};
    for (const r of rows) {
      if (dec('type', r[4]) !== 'complaint') continue;
      const co = dec('country', r[10]);
      if (!co) continue;
      const o = country[co] || (country[co] = { n: 0, usd: 0 });
      o.n++; o.usd += r[2] || 0;
    }
    const cos = Object.entries(country).sort((a, b) => b[1].usd - a[1].usd).slice(0, 10)
      .map(([k, v]) => [k, v.usd, v.n, k]);
    const cosTot = cos.reduce((s, x) => s + x[1], 0);

    // 客诉三级原因 TOP（跨责任方，按件数）
    const l3all = {};
    for (const r of rows) {
      if (dec('type', r[4]) !== 'complaint') continue;
      const dom = dec('dom', r[5]);
      if (!dom || dom === '噪音') continue;
      const k = dec('l3', r[7]);
      if (!k) continue;
      const o = l3all[k] || (l3all[k] = { n: 0, dom });
      o.n++;
    }
    const top3 = Object.entries(l3all).sort((a, b) => b[1].n - a[1].n).slice(0, 10)
      .map(([k, v]) => [k + ' · ' + v.dom, v.n, null, v.dom]);

    // 典型客户原声：金额最大且确实是客户自己说话的客诉（剔除引用客服邮件的线程）
    const voiceOk = t => t && !/^\s*\[/.test(t) && !/Customer Service Team|wrote\s*:|@\w+\.\w+|Hi\s+\w+,/i.test(t.slice(0, 120));
    const voices = rows.filter(r => dec('type', r[4]) === 'complaint'
        && voiceOk(r[14] || '') && (r[14] || '').length > 20)
      .sort((a, b) => (b[2] || 0) - (a[2] || 0)).slice(0, 6);

    const compTot = rows.filter(r => dec('type', r[4]) === 'complaint').length;
    const refTot = rows.filter(r => dec('type', r[4]) === 'complaint').reduce((s, r) => s + (r[2] || 0), 0);

    // 按天维度汇总
    const byDay = {};
    for (const r of rows) {
      const d = r[1];
      if (!d) continue;
      const o = byDay[d] || (byDay[d] = { n: 0, comp: 0, inq: 0, req: 0, refund: 0, claim: 0, pre: 0 });
      o.n++;
      const ty = dec('type', r[4]);
      if (ty === 'complaint') o.comp++;
      else if (ty === 'inquiry') o.inq++;
      else if (ty === 'request') o.req++;
      for (const a of r[13]) {
        const st = dec('stage', a[3]), v = a[4], ad = dec('dom', a[0]);
        o.refund += v;
        if (st === PRE) o.pre += v;
        else if (ad === '物流商' || (ad === '供应商' && CLAIM.has(dec('l3', a[2])))) o.claim += v;
      }
    }
    const dayKeys = Object.keys(byDay).sort().reverse();
    const WD = ['日', '一', '二', '三', '四', '五', '六'];
    const dSum = { n: 0, comp: 0, inq: 0, req: 0, refund: 0, claim: 0, pre: 0 };
    dayKeys.forEach(k => {
      const o = byDay[k];
      Object.keys(dSum).forEach(f => dSum[f] += o[f] || 0);
    });

    return `<div class="sec" id="s4">
      <div class="sec-h"><span class="n">4</span><h2>体验洞察</h2>
        <span class="sub">从工单与退款中提炼趋势、地域与原声，驱动产品与服务改进</span><span class="tag">口径：混合</span></div>
      <div class="k4">
        <div class="kp"><div class="k">客诉总量</div><div class="v">${num(compTot)}</div><div class="s">占有效诉求第一位的体验信号</div></div>
        <div class="kp acc"><div class="k">客诉退款额</div><div class="v">${usd(refTot)}</div><div class="s">客诉关联工单的退款合计</div></div>
        <div class="kp"><div class="k">最大客诉来源国</div><div class="v">${esc(cos[0] ? cos[0][0] : '—')}</div><div class="s">${cos[0] ? `${usd(cos[0][1])} · ${num(cos[0][2])} 单` : ''}</div></div>
        <div class="kp"><div class="k">最高频具体问题</div><div class="v" style="font-size:20px;padding-top:10px">${esc(top3[0] ? top3[0][0].split(' · ')[0] : '—')}</div><div class="s">${top3[0] ? `${num(top3[0][1])} 单 · ${top3[0][0].split(' · ')[1]}责任` : ''}</div></div>
      </div>

      <div class="g2" style="margin-bottom:14px">
        <div class="cd"><div class="cd-h"><h3>周趋势 · 量在降还是金额在降</h3><span class="u">${esc(S.from.slice(5))} ~ ${esc(S.to.slice(5))} 每周</span></div>
          <div class="cd-b" style="padding-top:8px"><table class="tb"><thead><tr>
            <th>周</th><th class="num">客诉单量</th><th class="num">较上周</th><th>量走势</th><th class="num">退款额</th><th class="num">较上周</th><th class="num">单均退款</th></tr></thead><tbody>
            ${wk.map((w, i) => {
              const p = wk[i - 1];
              const dn = p ? wow(w[2], p[2]) : null;
              const da = p ? wow(w[3], p[3]) : null;
              return `<tr>
              <td><b>${w[0]}</b> <span class="dim" style="font-size:11px">${w[1]}</span></td>
              <td class="num"><b>${num(w[2])}</b></td>
              <td class="num">${arrow(dn)}</td>
              <td><div class="tk"><div class="fl" style="width:${Math.max(2, w[2] / maxN * 100)}%;background:#c0392b"></div></div></td>
              <td class="num amt loss">${usd2(w[3])}</td>
              <td class="num">${arrow(da)}</td>
              <td class="num dim">${usd2(w[2] ? w[3] / w[2] : 0)}</td>
            </tr>`;
            }).join('')}</tbody></table>
            <div class="vc" style="margin-top:12px"><div class="q">${verdict}</div></div>
            <div class="nt">看两列就够：客诉单量降说明<b>问题在减少</b>，单均退款升说明<b>单件损失在变大</b>。
              两者同降才是真的好转；一降一升时优先查大额案例（售后争议 / 高客单商品）。</div></div></div>
        <div class="cd"><div class="cd-h"><h3>目的国 · 客诉退款 TOP 10</h3><span class="u">美元</span></div>
          <div class="cd-b">${bars(cos, cosTot, '#0f766e', { money: true, unit: '单' })}
            <div class="nt">哪个国家亏钱最多一目了然——某国集中偏高时，优先查该国线路与尺码习惯（欧美尺码偏差客诉显著更多）。</div></div></div>
      </div>

      <div class="g2">
        <div class="cd"><div class="cd-h"><h3>客户在抱怨什么 · 具体问题 TOP 10</h3><span class="u">客诉件数 · 跨责任方</span></div>
          <div class="cd-b">${bars(top3, top3.reduce((s, x) => s + x[1], 0), n => DC[n.split(' · ')[1]] || '#475569')}
            <div class="nt">跨责任方合并排序：这张图回答「客户最不满的十件事」。改进优先级按这张图的顺序定。</div></div></div>
        <div class="cd"><div class="cd-h"><h3>典型客户原声</h3><span class="u">退款额最大的客诉</span></div>
          <div class="cd-b" style="padding-top:6px">${voices.map(r => `
            <div class="vc"><div class="q">「${esc((r[14] || '').slice(0, 150))}」</div>
            <div class="m">${esc(r[0])} · ${esc(r[1] || '')} · ${dec('l3', r[7]) || '—'} · 退款 ${usd(r[2] || 0)}</div></div>`).join('') || '<div class="empty">无数据</div>'}
            <div class="nt">原话直接从客诉工单里取，按退款额降序。汇报时引用客户自己的话，比百分比更有说服力。</div></div></div>
      </div>

      <div class="cd" style="margin-top:14px"><div class="cd-h"><h3>按天明细</h3><span class="u">全部指标 / 天</span>
        <span class="r">${S.from === S.to ? chipFilter(S.from, 'data-clr-day') : `${num(dayKeys.length)} 天 · 点任一行筛选该日`}</span></div>
        <div class="cd-b" style="padding-top:12px"><div class="tw" style="max-height:560px"><table class="tb"><thead><tr>
          <th>日期</th><th>星期</th><th class="num">工单</th><th class="num">客诉</th><th class="num">客诉占比</th>
          <th class="num">咨询</th><th class="num">服务请求</th><th class="num">退款额</th><th class="num">可追偿</th><th class="num">发货前取消</th>
        </tr></thead><tbody>
          ${dayKeys.map(d => {
            const o = byDay[d];
            const wd = WD[new Date(d + 'T00:00:00').getDay()];
            const on = (S.from === d && S.to === d) ? ' class="on"' : '';
            return `<tr${on} data-day="${d}" style="cursor:pointer">
              <td class="mono">${esc(d)}</td><td class="dim">周${wd}</td>
              <td class="num">${num(o.n)}</td>
              <td class="num">${num(o.comp)}</td>
              <td class="num dim">${pc(o.comp, o.n)}</td>
              <td class="num dim">${num(o.inq)}</td>
              <td class="num dim">${num(o.req)}</td>
              <td class="num amt loss">${usd2(o.refund)}</td>
              <td class="num" style="color:#0f766e;font-weight:600">${usd2(o.claim)}</td>
              <td class="num dim">${usd2(o.pre)}</td>
            </tr>`;
          }).join('')}
          <tr style="background:#f1f5fb;font-weight:700">
            <td colspan="2">合计</td>
            <td class="num">${num(dSum.n)}</td><td class="num">${num(dSum.comp)}</td>
            <td class="num dim">${pc(dSum.comp, dSum.n)}</td>
            <td class="num dim">${num(dSum.inq)}</td><td class="num dim">${num(dSum.req)}</td>
            <td class="num amt loss">${usd2(dSum.refund)}</td>
            <td class="num" style="color:#0f766e">${usd2(dSum.claim)}</td>
            <td class="num dim">${usd2(dSum.pre)}</td>
          </tr>
        </tbody></table></div>
        <div class="nt">每天的工单量、客诉量与占比、退款额、可追偿金额、发货前取消金额全部在一张表里。
          点任一行即按该日筛选全站数据，再点一次取消。
          本表只含有日期的工单 <b>${num(dSum.n)}</b> 单，另有 <b>${num(rows.length - dSum.n)}</b> 单既无退款日期也无来信日期（未归因），不计入按天口径。</div></div></div>
    </div>`;
  }

  /* ---------- 渲染 ---------- */
  function render() {
    const rows = pick();
    const A = calc(rows);
    $('content').innerHTML = sec1(A, rows) + sec2(A, rows) + sec3(A, rows) + sec4(A, rows) +
      `<div class="nt" style="margin-bottom:28px">数据周期 ${S.from} ~ ${S.to}｜金额单位 USD（退款登记表为订单原币，已按币种折算）｜
        归因覆盖 ${META.coverage}%（${num(META.attributed)} / ${num(META.mail_ticket_total)} 工单）｜生成于 ${META.generated}</div>`;

    document.querySelectorAll('[data-dom]').forEach(el => el.onclick = () => {
      S.dom = el.dataset.dom; S.l2 = ''; S.l3 = ''; S.ent2 = ''; render();
    });
    document.querySelectorAll('[data-l2]').forEach(el => el.onclick = () => { S.l2 = el.dataset.l2; S.l3 = ''; S.ent2 = ''; render(); });
    document.querySelectorAll('[data-l3]').forEach(el => el.onclick = () => { S.l3 = el.dataset.l3; render(); });
    document.querySelectorAll('[data-tab]').forEach(el => el.onclick = () => { S.tab = el.dataset.tab; S.ent = ''; S.reason = ''; render(); });
    document.querySelectorAll('[data-rsn]').forEach(el => el.onclick = () => {
      const v = el.dataset.rsn;
      S.reason = S.reason === v ? '' : v; S.l3r = ''; S.ent = ''; render();
    });
    document.querySelectorAll('[data-l3r]').forEach(el => el.onclick = () => {
      const v = el.dataset.l3r;
      S.l3r = S.l3r === v ? '' : v; S.ent = ''; render();
    });
    document.querySelectorAll('[data-type]').forEach(el => el.onclick = () => {
      const v = el.dataset.type;
      S.type = S.type === v ? '' : v; render();
    });
    document.querySelectorAll('[data-clr-t]').forEach(el => el.onclick = e => { e.stopPropagation(); S.type = ''; render(); });
    const bx2 = $('expSup');
    if (bx2) bx2.onclick = () => {
      if (!window.__SUP || !window.__SUP.length) return;
      const head = ['SKU', '商品名称', '店铺', '工单号', '退款日期', '问题大类', '具体原因', '订单号', '该单退款USD', '本SKU计入USD', '参考单价USD', '约件数'];
      downloadCSV('POD_供应商对账单_' + S.from + '_' + S.to + '.csv', head,
        window.__SUP.map(x => [x.sku, x.name, x.shop, x.tid, x.date, x.l2, x.l3, x.oid,
          x.tAmt.toFixed(2), x.amt.toFixed(2), x.up ? x.up.toFixed(2) : '', x.up ? (x.amt / x.up).toFixed(1) : '']));
    };
    const bx = $('expClaim');
    if (bx) bx.onclick = () => {
      if (!window.__CLAIM || !window.__CLAIM.length) return;
      const head = ['承运商', '运单号', '订单号', '工单号', '退款日期', '问题大类', '具体原因', '金额USD', '店铺', '目的国'];
      downloadCSV('POD_承运商索赔清单_' + S.from + '_' + S.to + '.csv', head,
        window.__CLAIM.map(c => [c.carrier, c.trk, c.oid, c.tid, c.date, c.l2, c.l3, c.amt.toFixed(2), c.shop, c.country]));
    };
    document.querySelectorAll('[data-ent]').forEach(el => el.onclick = () => {
      const v = el.dataset.ent;
      S.ent = S.ent === v ? '' : v; render();
    });
    document.querySelectorAll('[data-ent2]').forEach(el => el.onclick = () => {
      const v = el.dataset.ent2;
      S.ent2 = S.ent2 === v ? '' : v; render();
    });
    document.querySelectorAll('[data-clr]').forEach(el => el.onclick = e => { e.stopPropagation(); S.ent = ''; S.reason = ''; S.l3r = ''; render(); });
    document.querySelectorAll('[data-clr-day]').forEach(el => el.onclick = e => {
      e.stopPropagation(); S.from = S.baseFrom || S.from; S.to = S.baseTo || S.to; render();
    });
    document.querySelectorAll('[data-clr2]').forEach(el => el.onclick = e => { e.stopPropagation(); S.ent2 = ''; render(); });
    document.querySelectorAll('.trs [data-day], .lk[data-day], #s4 tr[data-day]').forEach(el => el.onclick = () => {
      const d = el.dataset.day;
      if (S.from === d && S.to === d) { S.from = S.baseFrom || S.from; S.to = S.baseTo || S.to; }
      else { S.baseFrom = S.from; S.baseTo = S.to; S.from = d; S.to = d; }
      render();
    });
    document.querySelectorAll('.filters .seg [data-dom]').forEach(el =>
      el.classList.toggle('on', (el.dataset.dom || '') === (S.dom || '')));
  }

  function init() {
    // 月份从数据里推，不再写死
    const MSET = new Set();
    R.forEach(r => { if (r[1]) MSET.add(r[1].slice(0, 7)); });
    const MONTHS = [...MSET].sort();
    const mEnd = m => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo, 0); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const ALL_FROM = MONTHS[0] + '-01';
    const ALL_TO = mEnd(MONTHS[MONTHS.length - 1]);
    S.from = ALL_FROM; S.to = ALL_TO; S.monthKey = 'all'; S.showUndated = true;

    const weeks = (() => {
      const out = []; let d = new Date(ALL_FROM + 'T00:00:00'); const end = new Date(ALL_TO + 'T00:00:00');
      let i = 1;
      while (d <= end && i <= 20) {
        const s = new Date(d); const e = new Date(d); e.setDate(e.getDate() + 6);
        const ee = e > end ? end : e;
        out.push(['W' + i, ymd(s), ymd(ee)]);
        d = new Date(ee); d.setDate(d.getDate() + 1); i++;
      }
      return out;
    })();

    function fill() {
      if (S.mode === 'month') {
        $('period').innerHTML = `<option value="all">全部（${MONTHS[0]} ~ ${MONTHS[MONTHS.length - 1]}）</option>`
          + MONTHS.slice().reverse().map(m => `<option value="${m}">${m.replace('-', ' 年 ')} 月</option>`).join('');
        $('period').value = S.monthKey || 'all';
      } else if (S.mode === 'week') {
        $('period').innerHTML = weeks.map(w => `<option value="${w[1]}_${w[2]}">${w[0]} ${w[1].slice(5)}–${w[2].slice(5)}</option>`).join('');
        S.from = weeks[0][1]; S.to = weeks[0][2];
      } else $('period').innerHTML = '<option value="c">自定义</option>';
      $('customWrap').hidden = S.mode !== 'custom';
      $('start').value = S.from; $('end').value = S.to;
    }
    document.querySelectorAll('.seg [data-mode]').forEach(b => b.onclick = () => {
      document.querySelectorAll('.seg [data-mode]').forEach(x => x.classList.remove('on'));
      b.classList.add('on'); S.mode = b.dataset.mode;
      if (S.mode === 'month') { S.from = ALL_FROM; S.to = ALL_TO; S.monthKey = 'all'; S.showUndated = true; }
      else if (S.mode === 'week') { S.from = weeks[0][1]; S.to = weeks[0][2]; S.showUndated = false; }
      fill(); render();
    });
    $('period').onchange = () => {
      const v = $('period').value;
      if (S.mode === 'month') {
        S.monthKey = v;
        if (v === 'all') { S.from = ALL_FROM; S.to = ALL_TO; S.showUndated = true; }
        else { S.from = v + '-01'; S.to = mEnd(v); S.showUndated = false; }
      }
      else if (S.mode === 'week') { const p = v.split('_'); S.from = p[0]; S.to = p[1]; S.showUndated = false; }
      $('start').value = S.from; $('end').value = S.to;
      render();
    };
    $('start').onchange = $('end').onchange = () => { S.from = $('start').value; S.to = $('end').value; render(); };

    const cnt = {};
    R.forEach(r => { const s = dec('shop', r[11]); if (s) cnt[s] = (cnt[s] || 0) + 1; });
    $('shop').innerHTML = '<option value="all">全部店铺</option>'
      + Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 80).map(([s]) => `<option>${esc(s)}</option>`).join('');
    $('shop').onchange = e => { S.shop = e.target.value; render(); };

    $('reset').onclick = () => {
      S.mode = 'month'; S.from = ALL_FROM; S.to = ALL_TO; S.monthKey = 'all'; S.showUndated = true;
      S.shop = 'all'; S.dom = ''; S.l2 = ''; S.l3 = ''; S.tab = 'sup'; S.ent = ''; S.ent2 = ''; S.reason = ''; S.type = ''; S.l3r = '';
      document.querySelectorAll('.seg [data-mode]').forEach(x => x.classList.toggle('on', x.dataset.mode === 'month'));
      $('shop').value = 'all'; fill(); render();
    };
    $('badge').textContent = `${S.from} ~ ${S.to} · 生成 ${META.generated}`;
    fill(); render();
  }

  try { init(); } catch (e) {
    console.error(e);
    $('content').innerHTML = `<div class="empty">渲染失败：${esc(e.message)}</div>`;
  }

  // 数据未加载成功（旧缓存 / 网络中断）时给出明确提示，而不是白屏
  if (!R.length) {
    $('content').innerHTML = '<div class="empty" style="padding:60px 20px;text-align:center;line-height:2">'
      + '<b style="font-size:15px;color:#c0392b">数据未加载</b><br>'
      + '浏览器拿到了旧缓存或网络中断。点下面按钮强制刷新一次即可。<br>'
      + '<button class="btn-x" style="margin-top:16px;height:34px;font-size:13px" id="_hardfix">强制刷新</button></div>';
    const hb = $('_hardfix');
    if (hb) hb.onclick = () => {
      const u = location.pathname + '?_t=' + Date.now();
      location.replace(u);
    };
  }
})();