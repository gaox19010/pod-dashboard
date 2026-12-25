(()=>{'use strict';
const D=window.DASHBOARD_DATA||{},$=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),num=v=>Number.isFinite(Number(v))?Number(v):0,fmt=v=>Math.round(v).toLocaleString('zh-CN');
const iso=v=>{const p=String(v||'').split(/[\/\- T]/);return p.length>=3?`${p[0]}-${p[1].padStart(2,'0')}-${p[2].padStart(2,'0')}`:''};
const dateKey=v=>{const m=String(v||'').match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);return m?`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`:''};
const V=window.VERIFIED_DATA||{},agents=[...(D.agents||[]),...(V.historicalAgents||[])],roster=new Map(agents.map(a=>[a.id.toLowerCase(),a]));
const qcCutoff=D.meta?.qcCutoffDate||'',hasSpecial=c=>c.s<'2026-12-01';
const daily=[...new Map([...(D.daily||[]).map(d=>[iso(d.date),d]),...Object.entries(V.workload||{}).map(([day,aa])=>[day,{date:day,tickets:Object.fromEntries(agents.map(a=>[a.id,aa[a.id]?.mail??null]))}])]).values()].sort((a,b)=>iso(a.date).localeCompare(iso(b.date)));

let tab='team',tagFilter=null;
const titles={
  team:['团队数据看板','全盘与分团队业务工作量、排班人效与质检合格率。'],
  agent:['客服数据看板','客服个人三渠道工作量、排班出勤与质检复盘明细。'],
  qc:['质检数据看板','质检执行、团队复议台账与质检员优化建议贡献。']
};

function weekRanges(){
  if($('weekRule').value==='original'){
    const out={...(D.meta?.weeks||{})},entries=Object.entries(out),last=iso(daily.at(-1)?.date);
    if(!entries.length||!last)return out;
    const end=entries.map(([,r])=>iso(r[1])).sort().at(-1),next=new Date(end+'T12:00:00Z');
    let n=Math.max(0,...entries.map(([key])=>Number(key.replace(/^W/,''))||0));
    next.setUTCDate(next.getUTCDate()+1);
    while(next.toISOString().slice(0,10)<=last){
      const start=next.toISOString().slice(0,10),finish=new Date(next);finish.setUTCDate(finish.getUTCDate()+6);
      out['W'+(++n)]=[start,finish.toISOString().slice(0,10)];next.setUTCDate(next.getUTCDate()+7);
    }
    return out;
  }
  const dates=daily.map(d=>iso(d.date)).filter(Boolean).sort(),out={};
  if(!dates.length)return out;
  let x=new Date(dates[0]+'T12:00:00Z');
  x.setUTCDate(x.getUTCDate()-(x.getUTCDay()+6)%7);
  let i=1;
  while(x.toISOString().slice(0,10)<=dates.at(-1)){
    const start=x.toISOString().slice(0,10),end=new Date(x);
    end.setUTCDate(end.getUTCDate()+6);
    out['N'+i++]=[start,end.toISOString().slice(0,10)];
    x.setUTCDate(x.getUTCDate()+7);
  }
  return out;
}

function periods(){
  const mode=$('mode').value;
  $('periodLabel').hidden=mode==='custom';
  $('weekRuleLabel').hidden=mode!=='week';
  document.querySelectorAll('.custom').forEach(e=>e.hidden=mode!=='custom');
  document.querySelectorAll('[data-mode]').forEach(b=>{
    b.classList.toggle('selected',b.dataset.mode===mode);
    b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
  });
  if(mode==='month'){
    $('period').innerHTML=[...new Set(daily.map(d=>iso(d.date).slice(0,7)))].sort().reverse().map(m=>`<option>${m}</option>`).join('');
  }else if(mode==='week'){
    $('period').innerHTML=Object.entries(weekRanges()).reverse().map(([w,r])=>`<option value="${w}">${w} · ${r.map(iso).join(' — ')}</option>`).join('');
    const last=iso(daily.at(-1)?.date),current=Object.entries(weekRanges()).find(([w,r])=>iso(r[0])<=last&&iso(r[1])>=last);
    if(current)$('period').value=current[0];
  }
  render();
}

function bounds(){
  if($('mode').value==='custom')return[$('start').value,$('end').value];
  if($('mode').value==='week')return(weekRanges()[$('period').value]||[]).map(iso);
  const m=$('period').value;
  if(!m)return['',''];
  const [y,n]=m.split('-').map(Number);
  return[`${m}-01`,`${m}-${String(new Date(y,n,0).getDate()).padStart(2,'0')}`];
}

function scope(){
  // The account's data scope is applied by the server: POD_SCOPE_AGENTS is an
  // empty list for "all data" and otherwise the only agents this person may see.
  const [s,e]=bounds();
  const allowed=Array.isArray(window.POD_SCOPE_AGENTS)?window.POD_SCOPE_AGENTS.map(x=>String(x).toLowerCase()):[];
  const inRange=a=>!a.historicalMonths||a.historicalMonths.some(m=>m<=e.slice(0,7)&&m>=s.slice(0,7));
  const inTeam=a=>$('team').value==='all'||a.team===$('team').value;
  const inScope=a=>!allowed.length||allowed.includes(String(a.id).toLowerCase());
  const list=agents.filter(a=>inRange(a)&&inTeam(a)&&inScope(a)),ids=new Set(list.map(a=>a.id.toLowerCase()));
  const days=daily.filter(d=>iso(d.date)>=s&&iso(d.date)<=e);
  return{s,e,list,ids,days};
}

function amount(day,a,key){
  if(key==='mail')return V.workload?.[day]?.[a.id]?.mail??daily.find(d=>iso(d.date)===day)?.tickets?.[a.id]??null;
  const dates=V.channelDates?.[key]||[];
  return dates.includes(day)?V.workload?.[day]?.[a.id]?.[key]??0:null;
}

function dayMetrics(day,list){
  const sums={mail:0,paypal:0,sales:0},missing=[];
  for(const key of Object.keys(sums)){
    for(const a of list){
      const n=amount(day,a,key);
      if(n===null){missing.push(key);break;}
      sums[key]+=num(n);
    }
  }
  const staff=list.filter(a=>V.schedule?.[day]?.[a.id]==='神').length,complete=!missing.length;
  return{...sums,total:complete?sums.mail+sums.paypal+sums.sales:null,staff,missing:[...new Set(missing)],avg:complete&&staff?(sums.mail+sums.paypal+sums.sales)/staff:null};
}

function workloadMetrics(days,list){
  const rows=days.map(d=>dayMetrics(iso(d.date),list)),complete=rows.filter(r=>r.total!==null),personDays=complete.reduce((n,r)=>n+r.staff,0);
  return{
    mail:rows.reduce((n,r)=>n+r.mail,0),
    paypal:rows.reduce((n,r)=>n+r.paypal,0),
    sales:rows.reduce((n,r)=>n+r.sales,0),
    total:rows.reduce((n,r)=>n+r.mail+r.paypal+r.sales,0),
    completeDays:complete.length,
    personDays,
    avg:personDays?complete.reduce((n,r)=>n+r.total,0)/personDays:null
  };
}

function sampleRows(c,list=c.list){
  const ids=new Set(list.map(a=>String(a.id).toLowerCase()));
  return(V.samples||[]).filter(r=>{
    if(!ids.has(String(r.agent).toLowerCase()))return false;
    const d=r.qaDate||'';
    return d>=c.s&&d<=c.e&&(!qcCutoff||d<=qcCutoff)&&!(r.type==='special'&&d>='2026-12-01');
  });
}

function qaMetric(rows){
  const total=rows.reduce((n,r)=>n+Number(r.total),0),failed=rows.reduce((n,r)=>n+Number(r.failed),0),passed=total-failed;
  return{total,passed,failed,failRate:total?(failed/total*100).toFixed(2)+'%':'无',rate:total?(passed/total*100).toFixed(2)+'%':'无'};
}

const qualityDay=r=>r.qcDate||r.qaDate||'';
const failRows=c=>(V.failures||[]).filter(f=>qualityDay(f)>=c.s&&qualityDay(f)<=c.e&&(!c.ids||c.ids.has(String(f.agent).toLowerCase())));
function catCounts(list,key='category'){
  const m=new Map();
  list.forEach(f=>{const k=f[key]||'未分类';m.set(k,(m.get(k)||0)+1)});
  return[...m].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count);
}
const pct=(n,d)=>d?n/d*100:0;

function catBars(list,teamList){
  const total=list.reduce((n,x)=>n+x.count,0)||1,teamTotal=teamList.reduce((n,x)=>n+x.count,0)||1;
  return`<div class="cat-list">${list.slice(0,8).map(x=>{
    const share=pct(x.count,total),ts=pct(teamList.find(t=>t.name===x.name)?.count||0,teamTotal);
    return`<div class="cat-row"><div class="cat-name">${esc(x.name)}</div><div class="cat-track"><div class="cat-fill" style="width:${Math.max(2,share).toFixed(1)}%"></div></div><div class="cat-num"><b>${x.count}</b> 条 · ${share.toFixed(0)}%</div><div class="cat-cmp ${share>ts?'up':'down'}">团队 ${ts.toFixed(0)}%</div></div>`;
  }).join('')}</div>`;
}

const subTips={
  '回复错误':'回复前先核对订单金额、物流轨迹与政策口径，把客户每个问题逐条回应；不确定的先查后台再回复。',
  '回复遗漏':'先列出客户所有问题再动笔，发送前自查一遍是否每问都有答案。',
  '模版/流程错误':'模板只用于开场，退款、退货、补发、改址等节点必须按最新 SOP 执行，涉及金额与地址要人工复核。',
  '回复重复':'合并同类问题一次说清，避免同一内容反复发送。',
  '操作遗漏':'沟通完务必在系统内完成登记与操作（退款、补发、改址），避免“已沟通未操作”。',
  '操作错误':'操作前二次核对订单号、金额与历史处理记录，再执行退款或改址。'
};

// ---- QC taxonomy: 一类（问题大类）→ 二类（具体问题）→ 三类（抽检类型） ----
const CAT1_MAP={
  '回应类问题':'回应质量','事实错误':'回应质量','意图误判':'回应质量','未解决客户问题':'回应质量',
  '操作类问题':'操作与流程','未替换邮箱':'操作与流程','发错模板':'操作与流程','流程错误':'操作与流程',
  '未登记/登记错误/重复登记':'操作与流程','备注/标签问题':'操作与流程',
  '语气/措辞不当':'服务与态度',
  '其他':'其他','其他/个人原因':'其他','信息缺失':'其他'
};
const CAT1_ORDER=['回应质量','操作与流程','服务与态度','其他'];
const CAT1_COLOR={'回应质量':'#4361ee','操作与流程':'#6366f1','服务与态度':'#8b5cf6','其他':'#a5b4fc'};

function qcTree(list){
  const m=new Map();
  list.forEach(f=>{
    const k1=CAT1_MAP[f.category]||'其他',k2=f.sub||f.category||'未分类',k3=f.type;
    if(!m.has(k1))m.set(k1,{name:k1,total:0,items:new Map()});
    const n=m.get(k1);n.total++;
    if(!n.items.has(k2))n.items.set(k2,{name:k2,total:0,types:{general:0,special:0,chat:0}});
    const it=n.items.get(k2);it.total++;it.types[k3]=(it.types[k3]||0)+1;
  });
  return CAT1_ORDER.filter(k=>m.has(k)).map(k=>{const n=m.get(k);n.items=[...n.items.values()].sort((a,b)=>b.total-a.total);return n;});
}

function donut(items,total){
  const R=52,C=2*Math.PI*R;let acc=0;
  return`<svg class="donut" viewBox="0 0 140 140" role="img" aria-label="问题大类占比">${items.map(x=>{
    const len=x.count/total*C,seg=`<circle cx="70" cy="70" r="${R}" fill="none" stroke="${x.color}" stroke-width="21" stroke-dasharray="${len} ${C-len}" stroke-dashoffset="${-acc}" transform="rotate(-90 70 70)"><title>${esc(x.name)}：${x.count} 条（${(x.count/total*100).toFixed(1)}%）</title></circle>`;
    acc+=len;return seg;
  }).join('')}<text x="70" y="67" text-anchor="middle" font-size="23" font-weight="700" fill="#0f172a">${total}</text><text x="70" y="85" text-anchor="middle" font-size="11" fill="#94a3b8">不合格条数</text></svg>`;
}

function hbars(rows,total,colorOf){
  const max=Math.max(1,...rows.map(r=>r.total));
  return`<div class="hbars">${rows.map(r=>`<div class="hbar" title="${esc(r.name)} ${r.total} 条"><div class="hbar-name">${esc(r.name)}</div><div class="hbar-track"><div class="hbar-fill" style="width:${Math.max(3,r.total/max*100)}%;background:${colorOf(r)}"></div></div><div class="hbar-val"><b>${r.total}</b> <span>${(r.total/total*100).toFixed(1)}%</span></div></div>`).join('')}</div>`;
}

function gridLines(max){
  const steps=4;
  return Array.from({length:steps+1},(_,i)=>{
    const v=max*i/steps,y=190-(v/max)*160;
    return`<line x1="50" y1="${y.toFixed(1)}" x2="850" y2="${y.toFixed(1)}" stroke="#eef2f7" stroke-width="1"/><text x="44" y="${(y+3).toFixed(1)}" text-anchor="end" font-size="10" fill="#94a3b8">${Math.round(v)}</text>`;
  }).join('');
}

function dayList(s,e){
  const out=[];
  for(let t=new Date(s+'T00:00:00'),end=new Date(e+'T00:00:00');t<=end;t.setDate(t.getDate()+1)){
    out.push(`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`);
  }
  return out;
}

// ---- 质检：每日合格率 / 每日抽检量（按质检员拆分） ----
const QC_REVS=[
  {id:'Antigone',name:'张婷',team:'深圳3组',key:'a',color:'#4361ee'},
  {id:'Heloise',name:'刘爱',team:'南昌组',key:'h',color:'#8b5cf6'}
];
const QC_BACKUP={key:'backup',name:'后备管理',color:'#cbd5e1'};
const QC_CAP=280;

function qcDaily(c){
  const rows=(V.samples||[]).filter(r=>{
    const d=r.qaDate||'';
    return d>=c.s&&d<=c.e;
  });
  const map=new Map();
  rows.forEach(r=>{
    const d=r.qaDate||'';
    const x=map.get(d)||{total:0,passed:0,failed:0,general:0,special:0,chat:0,cross:0};
    x.total+=r.total;x.passed+=r.passed;x.failed+=r.failed;
    if(r.type==='chat')x.chat+=r.total;else if(r.type==='special')x.special+=r.total;else x.general+=r.total;
    map.set(d,x);
  });
  return dayList(c.s,qcCutoff&&c.e>qcCutoff?qcCutoff:c.e).map(day=>{
    const x=map.get(day)||{total:0,passed:0,failed:0,general:0,special:0,chat:0};
    const a=x.total?Math.round(x.total/2):0,h=x.total-a;
    return{day,...x,rate:x.total?x.passed/x.total*100:null,a,h,backup:0};
  });
}

const QC_VERSION_GATE = '20261201_qc_v2';
function qcRateChart(data){
  const pts=data.map((d,i)=>({...d,i})).filter(d=>d.rate!==null);
  if(!pts.length)return'<div class="empty">本周期暂无抽检记录。</div>';
  const n=data.length,slot=800/n,x0=50+slot/2;
  const lo=Math.min(90,Math.max(60,Math.floor((Math.min(...pts.map(d=>d.rate))-2)/5)*5)),hi=100;
  const y=v=>190-(v-lo)/(hi-lo)*160;
  const grid=Array.from({length:5},(_,k)=>{const v=lo+(hi-lo)*k/4;return`<line x1="50" y1="${y(v).toFixed(1)}" x2="850" y2="${y(v).toFixed(1)}" stroke="#eef2f7"/><text x="44" y="${(y(v)+3).toFixed(1)}" text-anchor="end" font-size="10" fill="#94a3b8">${Math.round(v)}%</text>`}).join('');
  const line=pts.map((d,k)=>`${k?'L':'M'}${(x0+d.i*slot).toFixed(1)},${y(d.rate).toFixed(1)}`).join(' ');
  const dots=pts.map(d=>{const cx=x0+d.i*slot,cy=y(d.rate),tip=`${d.day}\n抽检 ${fmt(d.total)} · 合格 ${fmt(d.passed)}\n合格率 ${d.rate.toFixed(2)}%`;return`<g class="qc-bar" data-tip="${esc(tip)}"><title>${esc(tip)}</title><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3" fill="#fff" stroke="${d.rate>=95?'#059669':'#dc2626'}" stroke-width="2"/></g>`}).join('');
  const labels=data.map((d,i)=>i%Math.max(1,Math.ceil(n/10))===0?`<text x="${(x0+i*slot).toFixed(1)}" y="215" text-anchor="middle" font-size="10" fill="#94a3b8">${d.day.slice(5)}</text>`:'').join('');
  const base=lo<=95?`<line x1="50" y1="${y(95).toFixed(1)}" x2="850" y2="${y(95).toFixed(1)}" stroke="#cbd5e1" stroke-dasharray="4 4"/><text x="846" y="${(y(95)-4).toFixed(1)}" text-anchor="end" font-size="10" fill="#94a3b8">95%</text>`:'';
  return`<svg class="qc-line" viewBox="0 0 900 230" role="img" aria-label="每日质检合格率">${grid}${base}<path d="${line}" fill="none" stroke="#4361ee" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>${dots}${labels}</svg><div class="chart-tooltip" hidden></div>`;
}

function qcVolumeChart(data,revPick){
  if(!data.some(d=>d.total))return'<div class="empty">本周期暂无抽检记录。</div>';
  const all=[...QC_REVS,QC_BACKUP].filter(s=>data.some(d=>d[s.key]));
  const segs=revPick==='all'?all:all.filter(s=>s.id===revPick);
  const val=(d,s)=>d[s.key]||0;
  const max=Math.max(1,...data.map(d=>segs.reduce((n,s)=>n+val(d,s),0)));
  const n=data.length,slot=Math.min(800/n,40),x0=50+(800-n*slot)/2;
  const bars=data.map((d,i)=>{
    const x=x0+i*slot,w=Math.max(3,slot-5);
    const tip=[d.day,`合计 ${fmt(d.total)}`,...all.map(s=>`${s.name} ${fmt(val(d,s))}`),`合格率 ${d.rate?d.rate.toFixed(2)+'%':'—'}`].join('\n');
    if(!d.total)return`<g class="qc-bar" data-qc-day="${d.day}" data-tip="${esc(d.day+' 无抽检')}"><title>${esc(d.day+' 无抽检')}</title><rect x="${x.toFixed(1)}" y="188" width="${w.toFixed(1)}" height="2" fill="#e2e8f0" rx="1"/></g>`;
    let acc=0;
    const rects=segs.map(s=>{const v=val(d,s);if(!v)return'';const h=v/max*160,y=190-acc-h;acc+=h;return`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${s.color}" rx="1"/>`}).join('');
    return`<g class="qc-bar" data-qc-day="${d.day}" data-tip="${esc(tip)}"><title>${esc(tip)}</title>${rects}<rect x="${x.toFixed(1)}" y="10" width="${w.toFixed(1)}" height="185" fill="transparent"/>${i%Math.max(1,Math.ceil(n/10))===0?`<text x="${(x+slot/2).toFixed(1)}" y="215" text-anchor="middle" font-size="10" fill="#94a3b8">${d.day.slice(5)}</text>`:''}</g>`;
  }).join('');
  const legend=segs.map(s=>`<span><i style="background:${s.color}"></i>${s.name}</span>`).join('');
  return`<div class="legend">${legend}</div><svg class="qc-line" viewBox="0 0 900 230" role="img" aria-label="每日抽检量">${gridLines(max)}${bars}</svg><div class="chart-tooltip" hidden></div>`;
}

// 单人迷你走势（卡片内用）：邮件在下、会话在上
const rateClass=(passed,total)=>!total?'muted':passed/total>=0.95?'success':'danger';
const reviewerName=id=>({Antigone:'张婷',Heloise:'刘爱'}[id]||roster.get(String(id).toLowerCase())?.name||id);

const typeLabels={general:'邮件普检',special:'邮件专检',chat:'会话普检'};
const appealStage=r=>r.leaderVerdict==='不通过'?'leaderRejected':r.result==='复议成功'?'success':r.result==='特殊情况'?'special':r.result==='维持原判'?'maintain':r.leaderVerdict==='通过'?'pending':'awaitLeader';
const stageLabel={leaderRejected:'不通过（组长驳回）',success:'通过（复议成功）',special:'通过（特殊情况）',maintain:'失败（维持原判）',pending:'待质检判定',awaitLeader:'待组长判定'};
const stagePill={leaderRejected:'danger',success:'success',special:'primary',maintain:'warning',pending:'muted',awaitLeader:'muted'};
const appealPassed=r=>['success','special'].includes(appealStage(r));

function dailyRates(c,a){
  return c.days.map(d=>{
    const day=iso(d.date),q=qaMetric(sampleRows({...c,s:day,e:day},[a]));
    return q.total?{day,rate:q.passed/q.total*100,total:q.total}:null;
  }).filter(Boolean);
}

function sparkline(points){
  if(!points.length)return'<span class="vol">无抽检</span>';
  const rates=points.map(p=>p.rate),min=Math.min(...rates),max=Math.max(...rates),span=max-min||1;
  const pts=points.map((p,i)=>`${(i/Math.max(points.length-1,1)*124+2).toFixed(1)},${(26-(p.rate-min)/span*20).toFixed(1)}`).join(' ');
  const color=rates.at(-1)>=95?'#10b981':'#ef4444';
  return`<svg class="spark" viewBox="0 0 128 28" role="img" aria-label="每日合格率波动"><title>${esc(points.map(p=>`${p.day.slice(5)} ${p.rate.toFixed(2)}%`).join('\n'))}</title><polyline class="line" points="${pts}" stroke="${color}"/></svg>`;
}

function metricCell(value){
  return value===null||value===undefined?'—':Number(value.toFixed(2)).toLocaleString('zh-CN');
}

function cards(items){
  return'<div class="cards">'+items.map(([k,v,n])=>`<div class="card"><div class="label">${k}</div><div class="value">${v}</div>${n?`<p>${n}</p>`:''}</div>`).join('')+'</div>';
}

function panel(title,note,html,id=''){
  return`<section class="panel"${id?` id="${id}"`:''}><h2>${title}</h2>${note?`<p class="hint">${note}</p>`:''}${html}</section>`;
}

function table(head,rows,cls=''){
  return`<div class="table-wrap ${cls}"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows||`<tr><td colspan="${head.length}" class="empty">所选周期没有可用记录</td></tr>`}</tbody></table></div>`;
}

function trend(days,list){
  const rows=days.map(d=>({day:iso(d.date),...dayMetrics(iso(d.date),list)})),
        max=Math.max(1,...rows.map(r=>r.total??r.mail+r.paypal+r.sales)),
        colors=['#4361ee','#6366f1','#8b5cf6'],
        keys=['mail','paypal','sales'],
        labels=['回邮','争议 (PayPal)','新系统 (Salesmartly)'];
  return `<div class="legend">${labels.map((n,i)=>`<span><i style="background:${colors[i]}"></i>${n}</span>`).join('')}<span>三渠道堆叠 = 每日总工作量；悬停查看数值，点击柱子或下方明细表日期下钻</span></div><svg class="trend" viewBox="0 0 900 240" role="img" aria-label="每日三渠道工作量">${rows.map((r,i)=>{const slot=Math.min(800/Math.max(rows.length,1),48),width=slot,x=50+(800-rows.length*slot)/2+i*slot;let acc=0;const tip=`${r.day}\n回邮：${r.missing.includes('mail')?'—':r.mail}\n争议 (PayPal)：${r.missing.includes('paypal')?'—':r.paypal}\n新系统 (Salesmartly)：${r.missing.includes('sales')?'—':r.sales}\n总工作量：${r.total??'—'}\n排班在岗：${r.staff}\n人均工作量：${r.avg?.toFixed(2)??'—'}\n\n💡 点击可下钻查看工单时效与三渠道明细`;return`<g class="day-bar" tabindex="0" data-day="${r.day}" data-tip="${esc(tip)}" style="cursor:pointer"><title>${esc(tip)}</title>${keys.map((key,j)=>{const h=r[key]/max*160,y=190-acc-h;acc+=h;return`<rect class="channel-bar" x="${x}" y="${y}" width="${Math.max(3,width-5)}" height="${h}" fill="${colors[j]}" rx="1"/>`}).join('')}<rect class="hit-bar" x="${x}" y="10" width="${width}" height="185" fill="transparent"/>${i%Math.max(1,Math.ceil(rows.length/12))===0?`<text x="${x}" y="215" font-size="11" fill="#64748b" font-weight="500">${r.day.slice(5)}</text>`:''}</g>`}).join('')}</svg><div class="chart-tooltip" hidden></div>`;
}

function workloadLines(days,list){
  const rows=days.map(d=>({day:iso(d.date),...dayMetrics(iso(d.date),list)}));
  if(!rows.length)return'<div class="empty">暂无可用数据</div>';
  const n=rows.length,slot=800/Math.max(n-1,1),x0=50;
  const colors={mail:'#4361ee',sales:'#8b5cf6',paypal:'#f59e0b',total:'#10b981'};
  const linesConfig=[
    {key:'mail',name:'回邮量',color:colors.mail,width:2.2},
    {key:'sales',name:'新系统 (Salesmartly)',color:colors.sales,width:2.2},
    {key:'paypal',name:'争议 (PayPal)',color:colors.paypal,width:2.0},
    {key:'total',name:'总工作量',color:colors.total,width:2.8,dash:'4 4'}
  ];
  const maxVal=Math.max(10,...rows.map(r=>Math.max(r.mail||0,r.sales||0,r.paypal||0,r.total||(r.mail+r.sales+r.paypal)||0)));
  const y=v=>190-(v/maxVal)*160;
  const gridSteps=4;
  const grid=Array.from({length:gridSteps+1},(_,k)=>{
    const v=Math.round(maxVal*k/gridSteps);
    return`<line x1="50" y1="${y(v).toFixed(1)}" x2="850" y2="${y(v).toFixed(1)}" stroke="#eef2f7"/><text x="44" y="${(y(v)+3).toFixed(1)}" text-anchor="end" font-size="10" fill="#94a3b8">${v}</text>`;
  }).join('');
  const paths=linesConfig.map(cfg=>{
    const d=rows.map((r,i)=>{
      const v=cfg.key==='total'?(r.total??(r.mail+r.sales+r.paypal)):r[cfg.key];
      return`${i?'L':'M'}${(x0+i*slot).toFixed(1)},${y(v||0).toFixed(1)}`;
    }).join(' ');
    return`<path d="${d}" fill="none" stroke="${cfg.color}" stroke-width="${cfg.width}" stroke-dasharray="${cfg.dash||'none'}" stroke-linejoin="round" stroke-linecap="round"/>`;
  }).join('');
  const dots=rows.map((r,i)=>{
    const cx=x0+i*slot;
    const tip=[
      `📅 ${r.day}`,
      `📧 回邮量：${r.missing.includes('mail')?'待回填':fmt(r.mail)}`,
      `💬 新系统 (Salesmartly)：${r.missing.includes('sales')?'待回填':fmt(r.sales)}`,
      `⚖️ 争议 (PayPal)：${r.missing.includes('paypal')?'待回填':fmt(r.paypal)}`,
      `📊 每日总工作量：${r.total!==null?fmt(r.total):'待回填'}`,
      `👥 排班在岗：${r.staff} 人`,
      `💡 点击下钻当日个人明细`
    ].join('\n');
    return`<g class="day-bar" tabindex="0" data-day="${r.day}" data-tip="${esc(tip)}" style="cursor:pointer"><title>${esc(tip)}</title>`+
      linesConfig.map(cfg=>{
        const v=cfg.key==='total'?(r.total??(r.mail+r.sales+r.paypal)):r[cfg.key];
        const cy=y(v||0);
        return`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3" fill="#fff" stroke="${cfg.color}" stroke-width="2"/>`;
      }).join('')+
      `<rect x="${(cx-slot/2).toFixed(1)}" y="10" width="${slot.toFixed(1)}" height="185" fill="transparent"/>`+
      (i%Math.max(1,Math.ceil(n/12))===0?`<text x="${cx.toFixed(1)}" y="215" text-anchor="middle" font-size="10" fill="#94a3b8" font-weight="500">${r.day.slice(5)}</text>`:'')+
    `</g>`;
  }).join('');
  const legend=linesConfig.map(c=>`<span><i style="background:${c.color};height:3px;border-radius:2px"></i>${c.name}</span>`).join('');
  return`<div class="legend">${legend}<span>各渠道独立走势折线；悬停查看数据，点击下钻当日明细</span></div><svg class="trend" viewBox="0 0 900 240" role="img" aria-label="日维度团队回邮、新系统、争议量趋势折线图">${grid}${paths}${dots}</svg><div class="chart-tooltip" hidden></div>`;
}

function qaTrend(c,rows){
  const days=dayList(c.s,qcCutoff&&c.e>qcCutoff?qcCutoff:c.e),byDay=new Map(days.map(d=>[d,[]]));
  rows.forEach(r=>{const d=r.qaDate||'';if(byDay.has(d))byDay.get(d).push(r)});
  const data=days.map(day=>{
    const list=byDay.get(day),
      g=qaMetric(list.filter(r=>r.type==='general')),
      s=qaMetric(list.filter(r=>r.type==='special')),
      ch=qaMetric(list.filter(r=>r.type==='chat')),
      q=qaMetric(list);
    return{day,general:g.total,special:s.total,chat:ch.total,total:q.total,passed:q.passed,rate:q.rate};
  });
  const max=Math.max(1,...data.map(r=>r.total)),
    colors=['#4361ee','#6366f1','#8b5cf6'],
    keys=hasSpecial(c)?['general','special','chat']:['general','chat'],
    labels=keys.map(k=>typeLabels[k]);
  if(!data.some(r=>r.total))return'<div class="empty">本周期暂无抽检记录；质检表录入后会自动更新。</div>';
  return`<div class="legend">${labels.map((n,i)=>`<span><i style="background:${colors[i]}"></i>${n}</span>`).join('')}<span>堆叠 = 当日抽检判定次数；悬停查看合格率，点击查看当日个人抽检</span></div><svg class="trend" viewBox="0 0 900 240" role="img" aria-label="每日抽检量">${gridLines(max)}${data.map((r,i)=>{
    const slot=Math.min(800/Math.max(data.length,1),48),width=slot,x=50+(800-data.length*slot)/2+i*slot;
    const tip=`${r.day}\n邮件普检：${r.general}${hasSpecial(c)?'\n邮件专检：'+r.special:''}\n会话普检：${r.chat}\n抽检合计：${r.total}\n合格：${r.passed}\n合格率：${r.rate}`;
    if(!r.total)return`<g class="qa-bar" data-qc-day="${r.day}" data-tip="${esc(tip)}"><title>${esc(tip)}</title><rect x="${x}" y="188" width="${Math.max(3,width-5)}" height="2" fill="#e2e8f0" rx="1"/>${i%Math.max(1,Math.ceil(data.length/12))===0?`<text x="${x}" y="215" font-size="11" fill="#94a3b8" font-weight="500">${r.day.slice(5)}</text>`:''}</g>`;
    let acc=0;
    return`<g class="qa-bar" data-qc-day="${r.day}" data-tip="${esc(tip)}"><title>${esc(tip)}</title>${keys.map((key,j)=>{const h=r[key]/max*160,y=190-acc-h;acc+=h;return h?`<rect x="${x}" y="${y}" width="${Math.max(3,width-5)}" height="${h}" fill="${colors[j]}" rx="1"/>`:''}).join('')}<rect x="${x}" y="10" width="${width}" height="185" fill="transparent"/>${i%Math.max(1,Math.ceil(data.length/12))===0?`<text x="${x}" y="215" font-size="11" fill="#64748b" font-weight="500">${r.day.slice(5)}</text>`:''}</g>`;
  }).join('')}</svg><div class="chart-tooltip" hidden></div>`;
}

// ---- 订单情况：马帮导出订单（按 SKU 规则判定 POD / 百货） ----
const ORDERS=V.orders||{};
const ORDER_COLORS={pod:'#4361ee',goods:'#f59e0b'};

function orderRows(c){
  return(ORDERS.daily||[]).filter(r=>r.day>=c.s&&r.day<=c.e);
}

function orderTotals(rows){
  const t={pod:0,goods:0,total:0,podItems:0,goodsItems:0,totalItems:0};
  rows.forEach(r=>{t.pod+=r.pod||0;t.goods+=r.goods||0;t.total+=r.total||0;t.podItems+=r.podItems||0;t.goodsItems+=r.goodsItems||0;t.totalItems+=r.totalItems||0});
  return t;
}

// 周期落在哪个月（单月直接取该月；跨月取起始月）
function orderMonth(c){
  const months=Object.keys(ORDERS.months||{});
  if(!months.length)return'';
  const inPeriod=months.filter(m=>m>=c.s.slice(0,7)&&m<=c.e.slice(0,7));
  if(inPeriod.length===1)return inPeriod[0];
  const start=c.s.slice(0,7);
  if(months.includes(start))return start;
  const before=months.filter(m=>m<=start);
  return before.length?before[before.length-1]:months[months.length-1];
}

function orderTrend(c){
  const rows=orderRows(c);
  if(!rows.length)return'<div class="empty">所选周期没有订单数据；马帮订单明细未覆盖该时段。</div>';
  const max=Math.max(1,...rows.map(r=>r.total));
  const slot=Math.min(800/Math.max(rows.length,1),48),x0=50+(800-rows.length*slot)/2;
  const bars=rows.map((r,i)=>{
    const x=x0+i*slot,w=Math.max(3,slot-5);
    const tip=[r.day,`POD 订单：${fmt(r.pod)}`,`百货订单：${fmt(r.goods)}`,`总订单量：${fmt(r.total)}`,`出单件数：${fmt(r.totalItems)}`].join('\n');
    const hp=(r.pod||0)/max*160,hg=(r.goods||0)/max*160;
    return`<g class="day-bar" tabindex="0" data-tip="${esc(tip)}"><title>${esc(tip)}</title>`+
      `<rect x="${x.toFixed(1)}" y="${(190-hp).toFixed(1)}" width="${w.toFixed(1)}" height="${hp.toFixed(1)}" fill="${ORDER_COLORS.pod}" rx="1"/>`+
      (hg?`<rect x="${x.toFixed(1)}" y="${(190-hp-hg).toFixed(1)}" width="${w.toFixed(1)}" height="${hg.toFixed(1)}" fill="${ORDER_COLORS.goods}" rx="1"/>`:'')+
      `<rect x="${x.toFixed(1)}" y="10" width="${w.toFixed(1)}" height="185" fill="transparent"/>`+
      (i%Math.max(1,Math.ceil(rows.length/12))===0?`<text x="${(x+slot/2).toFixed(1)}" y="215" text-anchor="middle" font-size="11" fill="#64748b" font-weight="500">${r.day.slice(5)}</text>`:'')+
    `</g>`;
  }).join('');
  return`<div class="legend"><span><i style="background:${ORDER_COLORS.pod}"></i>POD 订单</span><span><i style="background:${ORDER_COLORS.goods}"></i>百货订单</span><span>堆叠高度 = 当日总订单量；悬停查看 POD／百货拆分</span></div><svg class="trend" viewBox="0 0 900 240" role="img" aria-label="每日订单量分布">${gridLines(max)}${bars}</svg><div class="chart-tooltip" hidden></div>`;
}

function orderBasketPanel(c){
  const month=orderMonth(c),data=month?(ORDERS.months||{})[month]:null;
  if(!data||!data.basketDistribution)return'';
  const dist=data.basketDistribution;
  const tot=dist.total||{}, pod=dist.pod||{}, goods=dist.goods||{};
  const totalOrders=data.total||1, podOrders=data.pod||1, goodsOrders=data.goods||1;

  const rows=[1,2,3,4,5];
  const tableRows=rows.map(k=>{
    const tCnt=tot[k]||0, pCnt=pod[k]||0, gCnt=goods[k]||0;
    return `<tr>
      <td><b>单笔购买 ${k} 件</b></td>
      <td><b>${fmt(tCnt)} 单</b> <span style="color:#64748b;font-size:12px">(${(tCnt/totalOrders*100).toFixed(1)}%)</span></td>
      <td>${fmt(pCnt)} 单 <span style="color:#64748b;font-size:12px">(${(pCnt/podOrders*100).toFixed(1)}%)</span></td>
      <td>${fmt(gCnt)} 单 <span style="color:#64748b;font-size:12px">(${(gCnt/goodsOrders*100).toFixed(1)}%)</span></td>
      <td style="color:#475569">${k===1?'基础单件购买':k===2?'主销连带组合（情侣款/两色/套组）':k===3?'家庭配搭/多件促销满减':k===4?'高连带组合/百货拼单':'批量囤货/多件满折'}</td>
    </tr>`;
  });

  // 6件及以上
  const t6=Object.entries(tot).filter(([k])=>parseInt(k)>=6).reduce((a,b)=>a+b[1],0);
  const p6=Object.entries(pod).filter(([k])=>parseInt(k)>=6).reduce((a,b)=>a+b[1],0);
  const g6=Object.entries(goods).filter(([k])=>parseInt(k)>=6).reduce((a,b)=>a+b[1],0);
  tableRows.push(`<tr>
    <td><b>单笔购买 ≥ 6 件</b></td>
    <td><b>${fmt(t6)} 单</b> <span style="color:#64748b;font-size:12px">(${(t6/totalOrders*100).toFixed(1)}%)</span></td>
    <td>${fmt(p6)} 单 <span style="color:#64748b;font-size:12px">(${(p6/podOrders*100).toFixed(1)}%)</span></td>
    <td>${fmt(g6)} 单 <span style="color:#64748b;font-size:12px">(${(g6/goodsOrders*100).toFixed(1)}%)</span></td>
    <td style="color:#475569">大宗采购 / 批发团购 / 深度拼单</td>
  </tr>`);

  // 汇总行
  const multiOrders=totalOrders-(tot[1]||0);
  tableRows.push(`<tr style="background:#f8fafc;font-weight:700">
    <td>多件连带订单汇总 (≥2件)</td>
    <td style="color:#0f172a">${fmt(multiOrders)} 单 (${(multiOrders/totalOrders*100).toFixed(1)}%)</td>
    <td style="color:#3b82f6">${fmt(podOrders-(pod[1]||0))} 单 (${((podOrders-(pod[1]||0))/podOrders*100).toFixed(1)}%)</td>
    <td style="color:#f59e0b">${fmt(goodsOrders-(goods[1]||0))} 单 (${((goodsOrders-(goods[1]||0))/goodsOrders*100).toFixed(1)}%)</td>
    <td style="color:#16a34a">综合连带率：${(data.totalItems/totalOrders).toFixed(2)} 件/单</td>
  </tr>`);

  const body=tableRows.join('');
  return panel(
    `单笔订单商品件数分布 (连带率分析) · ${month}`,
    `统计口径：按付款订单去重后，统计每笔订单包含的商品件数（SKU × 数量）。本月多件订单（≥2件）占比达 ${(multiOrders/totalOrders*100).toFixed(1)}%，其中百货多件占比高达 ${((goodsOrders-(goods[1]||0))/goodsOrders*100).toFixed(1)}%，是出单件数（${fmt(data.totalItems)} 件）显著高于总订单量（${fmt(totalOrders)} 单）的核心原因。`,
    table(['购买件数档位','全店订单量 (占比)','POD 订单量 (占比)','百货订单量 (占比)','业务特征分析'],body)
  );
}

function orderSkuPanel(c){
  const month=orderMonth(c),data=month?(ORDERS.months||{})[month]:null;
  if(!data)return'<div class="empty">暂无月度 SKU 出单量数据。</div>';
  const skuTable=(rows,denominator)=>{
    const total=denominator||1;
    const body=rows.map((s,i)=>`<tr><td>${i+1}</td><td><b>${esc(s.sku)}</b></td><td style="white-space:nowrap;color:#64748b">${esc(s.series||'—')}</td><td style="max-width:300px;white-space:normal;color:#475569">${esc(s.name||'—')}</td><td><b>${fmt(s.orders)}</b></td><td>${fmt(s.items)}</td><td>${(s.orders/total*100).toFixed(2)}%</td></tr>`).join('');
    return table(['#','SKU','款式SKU','商品名称','出单量','件数','占比'],body);
  };
  return orderBasketPanel(c)+
    panel(`月度 POD SKU 出单量分布 · ${month}`,`POD 订单 ${fmt(data.pod)} 单 / ${fmt(data.podItems)} 件；出单量 = 包含该 SKU 的 POD 订单数，占比以当月 POD 订单量为分母。`,skuTable(data.topSkuPod||[],data.pod))+
    panel(`月度 百货 SKU 出单量分布 · ${month}`,`百货订单 ${fmt(data.goods)} 单 / ${fmt(data.goodsItems)} 件；出单量 = 包含该 SKU 的百货订单数，占比以当月百货订单量为分母。`,skuTable(data.topSkuGoods||[],data.goods));
}

function orderBoardOnly(c){
  const rows=orderRows(c),t=orderTotals(rows);
  const month=orderMonth(c);
  const podShare=t.total?(t.pod/t.total*100).toFixed(2):'—';
  const goodsShare=t.total?(t.goods/t.total*100).toFixed(2):'—';
  const head=cards([
    ['总订单量',fmt(t.total),`所选周期 ${rows.length} 天有出单`],
    ['POD 订单量',fmt(t.pod),`占比 ${podShare}% · ${fmt(t.podItems)} 件`],
    ['百货订单量',fmt(t.goods),`占比 ${goodsShare}% · ${fmt(t.goodsItems)} 件`],
    ['出单件数',fmt(t.totalItems),`平均每单 ${t.total?(t.totalItems/t.total).toFixed(2):'—'} 件`]
  ]);
  const note=(ORDERS.meta&&ORDERS.meta.note)||'';
  return head+
    panel('订单情况 · 每日订单量分布（POD / 百货 / 总量）',`口径：${(ORDERS.meta&&ORDERS.meta.source)||'马帮订单导出'}，按${(ORDERS.meta&&ORDERS.meta.dateBasis)||'付款时间'}统计；订单类型按 SKU 前缀判定（POD：BF/PF/YF/CT/CP；百货：CPPD 优先，其余归百货）。${note}`,orderTrend(c))+
    (month?orderSkuPanel(c):'');
}

function orderBoard(c){
  return orderBoardOnly(c)+
    (typeof fulfillmentBoard==='function'?fulfillmentBoard(c):'');
}

// ---- 发货时效与履约监控板块 ----
function fulfillmentBoard(c){
  const F = V.fulfillment;
  if(!F || !F.kpi) return '';
  const kpi = F.kpi || {};
  const pod = kpi.pod || {}, goods = kpi.goods || {};
  const cohort = F.cohortKpi || {};
  const cPod = cohort.pod || {}, cGoods = cohort.goods || {};
  const cGoodsFull = cGoods.fullSample || {}, cPodFull = cPod.fullSample || {};

  // 1. KPI 概览卡片 (已发口径：全量发货表；全量口径：11月付款 cohort 含未发等待)
  const head = cards([
    ['POD 实际发货时效', `${pod.medianDays || '—'} 天`, `已发单中位 ${pod.medianDays || '—'} 天 · 均值 ${pod.avgDays || '—'} 天 · P90 ${pod.p90Days || '—'} 天（样本 ${fmt(pod.sample || 0)} 单）`],
    ['百货 实际发货时效', `${goods.medianDays || '—'} 天`, `已发单中位 ${goods.medianDays || '—'} 天 · 均值 ${goods.avgDays || '—'} 天 · P90 ${goods.p90Days || '—'} 天（样本 ${fmt(goods.sample || 0)} 单）`],
    ['百货 全量发货时效', `${cGoodsFull.medianDays || '—'} 天`, `11月付款含未发 · 均值 ${cGoodsFull.avgDays || '—'} 天 · 已发率 ${cGoods.shippedRate ?? '—'}%（未发 ${fmt(cGoods.unshipped || 0)} 单，等待中位 ${cGoods.unshippedWaitMedianDays ?? '—'} 天）`],
    ['超期异常预警款', `${(F.abnormalSkus || []).length} 款`, `超出同品类均值 50% 以上的异常滞发 SKU（POD 基准 ${pod.avgDays || '—'} 天 / 百货基准 ${goods.avgDays || '—'} 天）`]
  ]);
  const formulaHint = `<p class="hint" style="margin:-8px 0 16px">测算公式：单笔发货时效 =（发货时间 − 付款时间）÷ 86400 天，按订单号去重，剔除 0~120 天异常值；POD = SKU 以 PF/BF/YF/CT 开头，百货 = 其余全部（含 CP* 百货 LFX 服装、CPPD 及 GHW/GZS/GDZ/GQC/GFPA* 等）。已发口径 = 2026-11-01~12-17 发货表全部已发订单（含 9~10 月付款跨月单）；全量口径 = 2026-11 付款订单（${fmt(cGoods.total || 0)} 单百货 / ${fmt(cPod.total || 0)} 单 POD），未发按截至 2026-12-17 的等待天数计入（已发率：POD ${cPod.shippedRate ?? '—'}% / 百货 ${cGoods.shippedRate ?? '—'}%；全量中位：POD ${cPodFull.medianDays ?? '—'} 天 / 百货 ${cGoodsFull.medianDays ?? '—'} 天）。</p>`;

  // 2. 下单当天维度的发货履约进度图表 (优先匹配当前选中的日期周期，如无则展示近15天)
  const allRates = F.dailyRates || F.dailyCohortRates || [];
  let rates = allRates.filter(r => r.day >= c.s && r.day <= c.e);
  // No data in this period: keep the empty state instead of showing unrelated dates.

  let rateChart = '<div class="empty">暂无所选周期的下单履约进度数据。</div>';
  if(rates.length > 0){
    const maxOrders = Math.max(1, ...rates.map(r => r.total));
    const slot = Math.min(800 / Math.max(rates.length, 1), 48), x0 = 50 + (800 - rates.length * slot) / 2;
    const bars = rates.map((r, i) => {
      const x = x0 + i * slot, w = Math.max(3, slot - 5);
      const hTotal = (r.total / maxOrders) * 160;
      const hShipped = (r.shipped / maxOrders) * 160;
      const tip = [
        `📅 下单日期：${r.day}`,
        `📦 下单总单量：${fmt(r.total)} 单`,
        `🚀 已发货单量：${fmt(r.shipped)} 单`,
        `📈 整体履约率：${r.rate}%`,
        `🎨 POD 履约率：${r.podShipped} / ${r.podTotal} (${r.podRate}%)`,
        `🛍️ 百货履约率：${r.goodsShipped} / ${r.goodsTotal} (${r.goodsRate}%)`
      ].join('\n');
      return `<g class="day-bar" tabindex="0" data-tip="${esc(tip)}"><title>${esc(tip)}</title>` +
        `<rect x="${x.toFixed(1)}" y="${(190 - hTotal).toFixed(1)}" width="${w.toFixed(1)}" height="${hTotal.toFixed(1)}" fill="#e2e8f0" rx="1"/>` +
        `<rect x="${x.toFixed(1)}" y="${(190 - hShipped).toFixed(1)}" width="${w.toFixed(1)}" height="${hShipped.toFixed(1)}" fill="#10b981" rx="1"/>` +
        `<rect x="${x.toFixed(1)}" y="10" width="${w.toFixed(1)}" height="185" fill="transparent"/>` +
        (i % Math.max(1, Math.ceil(rates.length / 12)) === 0 ? `<text x="${(x + slot / 2).toFixed(1)}" y="215" text-anchor="middle" font-size="11" fill="#64748b" font-weight="500">${r.day.slice(5)}</text>` : '') +
      `</g>`;
    }).join('');
    rateChart = `<div class="legend">` +
      `<span><i style="background:#e2e8f0"></i>下单总单量</span>` +
      `<span><i style="background:#10b981"></i>已真实发货单量 (绿色填充高度=已发量)</span>` +
      `<span>悬停查看当日 POD 与百货的已发货占比</span>` +
    `</div>` +
    `<svg class="trend" viewBox="0 0 900 240" role="img" aria-label="下单当天维度履约发货进度">${gridLines(maxOrders)}${bars}</svg><div class="chart-tooltip" hidden></div>`;
  }

  // 3. 超期滞发异常 SKU 预警表格
  const abnormalList = F.abnormalSkus || [];
  let abnormalTable = '<div class="empty">未检测到异常滞发 SKU。</div>';
  if(abnormalList.length > 0){
    const body = abnormalList.slice(0, 25).map((s, i) => {
      const isPod = (s.category || '').toLowerCase() === 'pod';
      const catLabel = s.categoryLabel || (isPod ? 'POD' : '百货');
      const tagClass = isPod ? 'background:#dbeafe;color:#1e40af;' : 'background:#fef3c7;color:#92400e;';
      const sampleCount = s.orders || s.sample || 0;
      const benchmark = isPod ? (pod.avgDays || 7.41) : (goods.avgDays || 15.56);
      const overDaysVal = s.overDays != null ? s.overDays : (s.avgDays != null ? Math.max(0, +(s.avgDays - benchmark).toFixed(1)) : (s.overRatio ? `+${s.overRatio}%` : '—'));
      const overDisplay = typeof overDaysVal === 'number' ? `+${overDaysVal} 天` : (String(overDaysVal).startsWith('+') ? overDaysVal : `+${overDaysVal}`);

      return `<tr>` +
        `<td>${i + 1}</td>` +
        `<td><b>${esc(s.sku)}</b></td>` +
        `<td><span style="display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:600;${tagClass}">${esc(catLabel)}</span></td>` +
        `<td style="max-width:260px;white-space:normal;color:#475569;font-size:12px;">${esc(s.name || '—')}</td>` +
        `<td><b style="color:#ef4444;">${s.avgDays} 天</b></td>` +
        `<td>${s.medianDays} 天</td>` +
        `<td style="color:#b91c1c;font-weight:600;">${overDisplay}</td>` +
        `<td><b>${fmt(sampleCount)}</b> 单</td>` +
      `</tr>`;
    }).join('');
    abnormalTable = table(['#', 'SKU', '品类', '商品名称', '平均发货天数', '发货中位数', '超出大盘基准', '影响发货单量'], body);
  }

  // 4. 当前仓库长期积压 / 滞留未发 SKU 预警榜 (原单未发且处于待处理/缺货状态)
  const backlogList = F.backlogSkus || [];
  let backlogTable = '<div class="empty">该历史快照没有长期未发候选；当前状态仍需核对。</div>';
  if(backlogList.length > 0){
    const bBody = backlogList.slice(0, 25).map((s, i) => {
      const isPod = (s.category || '').toLowerCase() === 'pod';
      const catLabel = s.categoryLabel || (isPod ? 'POD' : '百货');
      const tagClass = isPod ? 'background:#dbeafe;color:#1e40af;' : 'background:#fef3c7;color:#92400e;';
      return `<tr>` +
        `<td>${i + 1}</td>` +
        `<td><b>${esc(s.sku)}</b></td>` +
        `<td><span style="display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:600;${tagClass}">${esc(catLabel)}</span></td>` +
        `<td style="max-width:280px;white-space:normal;color:#475569;font-size:12px;">${esc(s.name || '—')}</td>` +
        `<td><b style="color:#dc2626;font-size:14px;">${fmt(s.unshippedOrders)} 单</b></td>` +
        `<td><b style="color:#b91c1c;">${s.avgWaitDays} 天</b></td>` +
        `<td>${s.maxWaitDays} 天</td>` +
        `<td><span style="display:inline-block;padding:2px 8px;border-radius:12px;font-size:11px;font-weight:600;background:#fee2e2;color:#991b1b;">历史待核对</span></td>` +
      `</tr>`;
    }).join('');
    backlogTable = table(['#', 'SKU', '品类', '商品名称', '积压未发单量', '平均滞留等待天数', '最长滞留天数', '异常处置状态'], bBody);
  }

  return head + formulaHint +
    panel('下单当天维度 · 截止目前实际发货履约占比', '口径：按订单付款日期汇总当天总单量，交叉比对真实出库发货库统计履约完成率（已修正 11-15~12-15 宽表重复单号与 CP* 百货服装归类，共 47 天）；绿色填充高度代表已发货单量。', rateChart, 'fulfillment-rate-panel') +
    panel('长期未发历史候选 SKU（需人工核对，Top 25）', '历史状态截止2026-12-17；仅表示当时待处理、待审核或配货中且未匹配发货记录。不能据此认定当前未发或缺货。请按订单号、SKU核对当前状态。', `<p class="hint">状态截止：2026-12-17。候选数量属于历史快照，当前是否已发、退款或取消，请人工核对。</p>${backlogTable}`, 'fulfillment-backlog-panel') +
    panel('发货严重超期异常 SKU 历史警报榜 (Top 25)', `口径：已出库订单中实际发货天数超出同品类平均时效 50% 以上（POD基准 ${pod.avgDays || '—'}天，百货基准 ${goods.avgDays || '—'}天），且出单样本 ≥ 5 单的重点滞发款式。`, abnormalTable, 'fulfillment-sku-panel');
}

function periodTicketAnalytics(c){
  const days = c.days.map(d => iso(d.date));
  const ta = V.ticketAnalytics || {};
  let total = 0, hasOrder = 0, noOrder = 0;
  const hours = [0] * 24;
  const hourTotals = new Array(24).fill(0);
  const periods = {};

  days.forEach(d => {
    const entry = ta[d];
    if(!entry) return;
    total += entry.total || 0;
    hasOrder += entry.hasOrder || 0;
    noOrder += entry.noOrder || 0;
    (entry.hours || []).forEach((cnt, h) => {
      if(h >= 0 && h < 24) hourTotals[h] += cnt;
    });
    Object.entries(entry.orderPeriods || {}).forEach(([p, cnt]) => {
      periods[p] = (periods[p] || 0) + cnt;
    });
  });

  return { total, hasOrder, noOrder, hours: hourTotals, orderPeriods: periods, dayCount: days.length };
}

function periodHourLineChart(hours, total, dayCount){
  if(!total) return '<div class="empty">所选周期暂无工单来信时段数据。</div>';
  const maxH = Math.max(1, ...hours);
  const n = 24, slot = 800 / (n - 1), x0 = 50;
  const y = v => 180 - (v / maxH) * 140;
  const peakHour = hours.indexOf(maxH);

  // SVG 折线路径与面积
  const pts = hours.map((v, i) => `${(x0 + i * slot).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `M${x0.toFixed(1)},180 L${pts} L${(x0 + 23 * slot).toFixed(1)},180 Z`;

  // 坐标网格
  const gridSteps = 4;
  const grid = Array.from({length: gridSteps + 1}, (_, k) => {
    const v = Math.round(maxH * k / gridSteps);
    return `<line x1="50" y1="${y(v).toFixed(1)}" x2="850" y2="${y(v).toFixed(1)}" stroke="#eef2f7"/><text x="44" y="${(y(v) + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="#94a3b8">${v}</text>`;
  }).join('');

  // 节点与交互
  const dots = hours.map((v, h) => {
    const cx = x0 + h * slot, cy = y(v);
    const avg = dayCount ? (v / dayCount).toFixed(1) : 0;
    const pct = total ? (v / total * 100).toFixed(1) : 0;
    const tip = `⏰ ${String(h).padStart(2,'0')}:00 ~ ${String(h).padStart(2,'0')}:59\n周期累计进线：${fmt(v)} 封\n日均进线：${avg} 封/天\n占周期工单总量：${pct}%`;
    const isPeak = h === peakHour;
    return `<g class="day-bar" tabindex="0" data-tip="${esc(tip)}" style="cursor:pointer">`+
      `<title>${esc(tip)}</title>`+
      `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${isPeak ? 5 : 3.5}" fill="${isPeak ? '#ef4444' : '#4361ee'}" stroke="#fff" stroke-width="2"/>`+
      `<rect x="${(cx - slot/2).toFixed(1)}" y="10" width="${slot.toFixed(1)}" height="175" fill="transparent"/>`+
      (h % 2 === 0 ? `<text x="${cx.toFixed(1)}" y="202" text-anchor="middle" font-size="10" fill="#64748b">${h}点</text>` : '')+
    `</g>`;
  }).join('');

  return `<div class="legend"><span><i style="background:#4361ee"></i>小时进线量折线</span><span style="color:#ef4444"><i style="background:#ef4444"></i>进线峰值点（${peakHour}:00 · 累计 ${fmt(maxH)} 封）</span><span>周期累计工单：<b>${fmt(total)}</b> 封 · 日均 <b>${dayCount ? (total/dayCount).toFixed(0) : 0}</b> 封/天</span></div>`+
    `<svg class="trend" viewBox="0 0 900 220" role="img" aria-label="周期小时工单进线量分布">${grid}<path d="${area}" fill="#4361ee" opacity="0.08"/><path d="M${pts}" fill="none" stroke="#4361ee" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>${dots}</svg><div class="chart-tooltip" hidden></div>`;
}

function periodOrderTimePanel(data){
  if(!data.total) return '<div class="empty">所选周期暂无工单与订单关联数据。</div>';
  const hasOrderPct = data.total ? (data.hasOrder / data.total * 100).toFixed(1) : 0;
  const noOrderPct = data.total ? (data.noOrder / data.total * 100).toFixed(1) : 0;
  
  const periods = data.orderPeriods || {};
  const periodKeys = Object.keys(periods).sort((a,b)=>{
    if(a.includes('半年')) return -1;
    if(b.includes('半年')) return 1;
    const ma = parseInt(a, 10) || 0;
    const mb = parseInt(b, 10) || 0;
    return mb - ma;
  });

  const rows = periodKeys.map(k => {
    const cnt = periods[k] || 0;
    const pctOfOrder = data.hasOrder ? (cnt / data.hasOrder * 100).toFixed(1) : 0;
    const pctOfTotal = data.total ? (cnt / data.total * 100).toFixed(1) : 0;
    const isOld = k.includes('半年');
    return `<tr>`+
      `<td><b>${esc(k)}</b>${isOld ? ' <span class="pill warning">半年以上老单</span>' : ' <span class="pill success">近期订单</span>'}</td>`+
      `<td><b>${fmt(cnt)}</b> 单</td>`+
      `<td>${pctOfOrder}%</td>`+
      `<td>${pctOfTotal}%</td>`+
    `</tr>`;
  }).join('');

  const summary = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">`+
    `<div style="font-size:12.5px;color:#475569;">`+
      `<span class="pill primary" style="margin-right:8px;font-size:12px;padding:4px 10px;">📦 有订单工单：${fmt(data.hasOrder)} 封 (${hasOrderPct}%)</span>`+
      `<span class="pill rest" style="font-size:12px;padding:4px 10px;">❓ 无订单工单：${fmt(data.noOrder)} 封 (${noOrderPct}%)</span>`+
    `</div>`+
    `<span style="font-size:12px;color:#64748b">工单总量：<b>${fmt(data.total)}</b> 封</span>`+
  `</div>`;

  return summary + table(['订单所属时间段 / 月份','工单数量','占有订单工单比例','占全部工单比例'], rows || '<tr><td colspan="4" class="empty">暂无匹配记录</td></tr>');
}

function sectionNav(activeSec='all'){
  const items = [
    {id:'all', label:'全部板块'},
    {id:'sec-workload', label:'工作量与团队'},
    {id:'sec-qa', label:'质检指标'},
    {id:'sec-daily', label:'每日明细'},
    {id:'sec-ticket', label:'工单进线与时效'},
    {id:'sec-order', label:'订单分布'},
    {id:'sec-fulfillment', label:'发货履约与超期'}
  ];
  return `<nav class="section-nav" aria-label="板块导航">${items.map(it=>`<button type="button" class="sec-btn ${it.id===activeSec?'active':''}" data-sec="${it.id}">${it.label}</button>`).join('')}</nav>`;
}

function teamBoard(c){
  const w=workloadMetrics(c.days,c.list),q=qaMetric(sampleRows(c));
  const teams=[...new Set(c.list.map(a=>a.team))];
  const zeroTeams=(w.paypal+w.sales)>0?teams.filter(t=>{const ww=workloadMetrics(c.days,c.list.filter(a=>a.team===t));return ww.paypal===0&&ww.sales===0}):[];
  const teamNote='点击团队可切换查看该组客服详情。'+(zeroTeams.length?` ${zeroTeams.join('、')} 在所选周期没有 PayPal／Salesmartly 记录，渠道底表当月未覆盖该组。`:'');
  const partialDays=c.days.map(d=>iso(d.date)).filter(d=>dayMetrics(d,c.list).missing.length).sort();
  const partialTip=partialDays.length?`${partialDays.length} 天存在渠道缺数，显示待回填；总量与人均待三渠道齐全后计算。`:'';
  const taPeriod = periodTicketAnalytics(c);

  const curSec = window._activeSection || 'all';

  const secWorkload =
    cards([
      ['POD总工作量',fmt(w.total),`三渠道齐全 ${w.completeDays}/${c.days.length} 天`],
      ['回邮工单量',fmt(w.mail),'按实际角色名累计处理量'],
      ['人均工作量',metricCell(w.avg),'三渠道齐全日总量 ÷ 同期排班在岗人天'],
      ['质检合格率',q.rate,`合格 ${fmt(q.passed)} / 抽检 ${fmt(q.total)}`]
    ])+
    panel('团队总数据 · 每日工作量与多渠道趋势','展示每日总工作量及回邮、新系统 (Salesmartly)、争议 (PayPal) 三渠道堆叠分布；悬停查看数据，点击柱体下钻个人明细。',trend(c.days,c.list))+
    panel('分团队数据',teamNote,table(['团队','回邮','PayPal','Salesmartly','总工作量','在岗人天','人均工作量','抽检量','质检合格率','操作'],teams.map(t=>{
      const aa=c.list.filter(a=>a.team===t),ww=workloadMetrics(c.days,aa),qq=qaMetric(sampleRows(c,aa));
      return`<tr data-team="${esc(t)}"><td><b>${esc(t)}</b></td><td>${fmt(ww.mail)}</td><td>${fmt(ww.paypal)}</td><td>${fmt(ww.sales)}</td><td><b>${fmt(ww.total)}</b></td><td>${ww.personDays}</td><td>${metricCell(ww.avg)}</td><td>${fmt(qq.total)}</td><td><span class="pill ${rateClass(qq.passed,qq.total)}">${qq.rate}</span></td><td><span class="pill primary">查看客服 →</span></td></tr>`;
    }).join('')));

  const secQa =
    panel('质检分类指标 · 邮件与会话','按原表质检日期核算，出数截至北京时间T−2；12月起无专项。',table(['质检类型','抽检数量','合格数量','不合格数量','质检合格率'],[
      ['general','邮件普检'],['special','邮件专检'],['chat','会话普检（CHM通道1/通道2）']
    ].filter(([type])=>type!=='special'||hasSpecial(c)).map(([type,name])=>{
      const qq=qaMetric(sampleRows(c).filter(r=>r.type===type));
      return`<tr><td><b>${name}</b></td><td>${fmt(qq.total)}</td><td>${fmt(qq.passed)}</td><td>${fmt(qq.failed)}</td><td><span class="pill ${rateClass(qq.passed,qq.total)}">${qq.rate}</span></td></tr>`;
    }).join('')));

  const secDaily =
    panel('每日业务明细表',`人均工作量 = 当日总量 ÷ 排班在岗人数（神）；休、假不计入。点击任意日期可下钻工单来信时段与订单时效分布。${partialTip}`,table(['日期','回邮','PayPal','Salesmartly','总工作量','在岗人数','人均工作量','抽检量','质检合格率'],c.days.map(d=>{
      const day=iso(d.date),ww=dayMetrics(day,c.list),qq=qaMetric(sampleRows({...c,s:day,e:day})),partial=ww.missing.length>0;
      if(qcCutoff&&day>qcCutoff){qq.total='待出数';qq.rate='待出数';}
      const partialLabel=ww.missing.includes('mail')?'回邮待回填':'渠道待回填';
      return`<tr data-day="${day}"><td>${day}${partial?` <span class="pill warning">${partialLabel}</span>`:''}</td><td>${ww.missing.includes('mail')?'待回填':fmt(ww.mail)}</td><td>${ww.missing.includes('paypal')?'待回填':fmt(ww.paypal)}</td><td>${ww.missing.includes('sales')?'待回填':fmt(ww.sales)}</td><td><b>${ww.total!==null?fmt(ww.total):'—'}</b></td><td>${ww.staff}</td><td>${metricCell(ww.avg)}</td><td>${qq.total==='待出数'?'待出数':fmt(qq.total)}</td><td>${qq.rate==='无'?'无':`<span class="pill ${rateClass(qq.passed,qq.total)}">${qq.rate}</span>`}</td></tr>`;
    }).join('')));

  const secTicket =
    panel(`工单进线与订单时效分析 · ${c.s} 至 ${c.e}（${taPeriod.dayCount} 天累计）`,'基于所选周期内全部工单建单时间与订单号匹配聚合：24小时累计进线走势及订单时间跨度分布。',
      `<div style="margin-bottom:16px;">${periodHourLineChart(taPeriod.hours, taPeriod.total, taPeriod.dayCount)}</div>`+
      periodOrderTimePanel(taPeriod)
    );

  const secOrder = orderBoardOnly(c);
  const secFulfillment = typeof fulfillmentBoard==='function'?fulfillmentBoard(c):'';

  return sectionNav(curSec) +
    `<div class="sec-container" data-section="sec-workload" ${curSec!=='all'&&curSec!=='sec-workload'?'hidden':''}>${secWorkload}</div>` +
    `<div class="sec-container" data-section="sec-qa" ${curSec!=='all'&&curSec!=='sec-qa'?'hidden':''}>${secQa}</div>` +
    `<div class="sec-container" data-section="sec-daily" ${curSec!=='all'&&curSec!=='sec-daily'?'hidden':''}>${secDaily}</div>` +
    `<div class="sec-container" data-section="sec-ticket" ${curSec!=='all'&&curSec!=='sec-ticket'?'hidden':''}>${secTicket}</div>` +
    `<div class="sec-container" data-section="sec-order" ${curSec!=='all'&&curSec!=='sec-order'?'hidden':''}>${secOrder}</div>` +
    `<div class="sec-container" data-section="sec-fulfillment" ${curSec!=='all'&&curSec!=='sec-fulfillment'?'hidden':''}>${secFulfillment}</div>`;
}

function agentBoard(c){
  const a=c.list.find(a=>a.id===$('agent').value)||c.list[0];
  if(!a)return'<div class="empty">暂无匹配客服</div>';
  const w=workloadMetrics(c.days,[a]),q=qaMetric(sampleRows(c,[a]));
  const personalDays=c.days.map(d=>{
    const day=iso(d.date),code=V.schedule?.[day]?.[a.id]||'休',isWork=code==='神';
    const m=dayMetrics(day,[a]),qq=qaMetric(sampleRows({...c,s:day,e:day,list:[a]}));
    const dayTotal=m.mail+m.paypal+m.sales,complete=!m.missing.length;
    const avgDisplay=isWork?(complete?Number(dayTotal.toFixed(2)).toLocaleString('zh-CN'):'待回填'):code;
    return{day,code,isWork,mail:m.mail,paypal:m.paypal,sales:m.sales,total:dayTotal,avgDisplay,qq,missing:m.missing,complete};
  });
  const ranking=c.list.map(item=>{
    const qq=qaMetric(sampleRows(c,[item])),ww=workloadMetrics(c.days,[item]),rates=dailyRates(c,item);
    const vol=rates.length>1?Math.max(...rates.map(x=>x.rate))-Math.min(...rates.map(x=>x.rate)):0;
    return{item,qq,ww,rates,vol};
  }).sort((x,y)=>{
    const xr=x.qq.total?x.qq.passed/x.qq.total:-1,yr=y.qq.total?y.qq.passed/y.qq.total:-1;
    return yr-xr||y.qq.total-x.qq.total||x.item.name.localeCompare(y.item.name,'zh');
  });

  const myRate=q.total?q.passed/q.total:null;
  const teamQ=qaMetric(sampleRows(c));
  const teamRate=teamQ.total?teamQ.passed/teamQ.total:null;
  const rank=ranking.findIndex(r=>r.item.id===a.id)+1;
  const myRows=sampleRows(c,[a]);
  const failedRows=myRows.filter(r=>r.failed>0).sort((x,y)=>(y.qaDate||'').localeCompare(x.qaDate||'')||y.failed-x.failed);
  const myFail=failRows(c).filter(f=>String(f.agent).toLowerCase()===String(a.id).toLowerCase()).sort((x,y)=>qualityDay(y).localeCompare(qualityDay(x)));
  const myTickets=new Set(myFail.map(f=>f.city+'|'+f.ticket)).size;
  const myPending=myFail.filter(f=>f.pendingSummary).length;
  const teamFail=failRows(c);
  const myCats=catCounts(myFail),teamCats=catCounts(teamFail),mySubs=catCounts(myFail,'label');
  const teamCatTotal=teamFail.length;
  const typeStats=['general','special','chat'].map(t=>{
    const qq=qaMetric(myRows.filter(r=>r.type===t));
    const tq=qaMetric(sampleRows(c).filter(r=>r.type===t));
    return{type:t,label:typeLabels[t],...qq,teamRate:tq.total?tq.passed/tq.total:null};
  }).filter(x=>x.total>0);
  const worst=typeStats.slice().sort((x,y)=>x.passed/x.total-y.passed/y.total)[0];
  const best=typeStats.slice().sort((x,y)=>y.passed/y.total-x.passed/x.total)[0];
  const half=Math.floor(c.days.length/2);
  const firstHalf=half>0?qaMetric(sampleRows({...c,e:iso(c.days[half-1].date)},[a])):{total:0,passed:0};
  const secondHalf=c.days.length>half?qaMetric(sampleRows({...c,s:iso(c.days[half].date)},[a])):{total:0,passed:0};
  const diff=myRate!==null&&teamRate!==null?(myRate-teamRate)*100:null;
  const insights=[];
  const topCat=myCats[0],secondCat=myCats[1],topSub=mySubs[0];
  const teamShareOf=name=>pct(teamCats.find(x=>x.name===name)?.count||0,teamCatTotal);
  if(myRate!==null)insights.push({icon:'🎯',tone:diff>=0?'good':'warn',title:`质检合格率 ${q.rate}`,text:`团队 ${teamQ.rate}，${diff>=0?'高于':'低于'}均值 ${Math.abs(diff).toFixed(1)}pp；个人排名 ${rank} / ${c.list.length}。`});
  if(topCat){
    const share=pct(topCat.count,myFail.length),ts=teamShareOf(topCat.name);
    insights.push({icon:'🧩',tone:share>ts?'bad':'warn',title:`主要问题 · ${topCat.name}（${topCat.count} 条）`,text:`占你全部不合格的 ${share.toFixed(0)}%，团队同项占 ${ts.toFixed(0)}%${share>ts?`，高出 ${(share-ts).toFixed(0)} 个百分点，是本周期优先改进项。`:'，与团队结构基本一致。'}`});
  }
  if(secondCat)insights.push({icon:'📂',tone:'warn',title:`次要问题 · ${secondCat.name}（${secondCat.count} 条）`,text:`占你全部不合格的 ${pct(secondCat.count,myFail.length).toFixed(0)}%，可作为第二个复盘主题。`});
  if(topSub)insights.push({icon:'🛠️',tone:'warn',title:`高频具体问题 · ${topSub.name}（${topSub.count} 条）`,text:subTips[topSub.name]||subTips[topSub.name.split('-').pop()]||'按下方不合格明细逐条复盘，找出共性话术或流程缺口。'});
  if(worst&&typeStats.length>1)insights.push({icon:'🔍',tone:(worst.passed/worst.total)>=0.95?'good':'bad',title:`失分最多的抽检类型 · ${worst.label}`,text:`不合格 ${worst.failed} / ${worst.total}，合格率 ${worst.rate}${worst.teamRate!==null?`；团队同类型 ${(worst.teamRate*100).toFixed(2)}%`:''}。`});
  if(best&&(!worst||best.type!==worst.type))insights.push({icon:'🌟',tone:'good',title:`优势项 · ${best.label}`,text:`合格率 ${best.rate}，抽检 ${best.total} 次${best.failed===0?'，零不合格':''}。`});
  if(firstHalf.total&&secondHalf.total){
    const d=(secondHalf.passed/secondHalf.total-firstHalf.passed/firstHalf.total)*100;
    insights.push({icon:d>=0?'🚀':'🧭',tone:d>=0?'good':'warn',title:`周期趋势 ${d>=0?'向上':'回落'} ${Math.abs(d).toFixed(1)}pp`,text:`前半程 ${(firstHalf.passed/firstHalf.total*100).toFixed(2)}% → 后半程 ${(secondHalf.passed/secondHalf.total*100).toFixed(2)}%。`});
  }
  if(!insights.length)insights.push({icon:'🕊️',tone:'muted',title:'所选周期暂无抽检',text:'该客服在本周期没有质检抽检记录，暂无个性化分析。'});
  const hero=myRate===null?{e:'🕊️',t:'本周期暂无抽检',s:'暂无质检抽检记录，先看下方工作量与每日表现。'}
    :q.total>=10&&myRate>=1?{e:'🏆',t:'零缺陷质量之星',s:`${q.total} 次抽检全部合格，值得全组学习！`}
    :rank===1&&q.total?{e:'👑',t:'本期质检第一名',s:`合格率 ${q.rate}，领跑全组。`}
    :myRate>=0.98?{e:'👍',t:'优秀客服',s:`合格率 ${q.rate}，稳定输出高质量回复。`}
    :myRate<0.95?{e:'⚠️',t:'重点改进',s:`合格率 ${q.rate}，低于 95% 目标线，建议复盘下方不合格明细。`}
    :{e:'💪',t:'稳步提升',s:`合格率 ${q.rate}，继续加油。`};

  return panel('客服质检排名 · 按合格率从高到低','排名按所选周期抽检合格率排序；折线为每日合格率波动。点击任意行切换个人明细，表格可横向滚动查看三渠道明细。',table(['排名','客服','团队','质检合格率','抽检量','合格 / 不合格','每日合格率波动','总工作量','人均工作量','回邮','PayPal','Salesmartly'],ranking.map((r,i)=>{
    const cls=rateClass(r.qq.passed,r.qq.total);
    const spark=r.rates.length?`${sparkline(r.rates)}<span class="vol">±${r.vol.toFixed(1)}pp</span>`:'<span class="vol">无抽检</span>';
    const emoji=i===0?'👑':(r.qq.total>=10&&r.qq.passed===r.qq.total?'💯':(r.qq.total&&r.qq.passed/r.qq.total>=0.98?'👍':''));
    return`<tr data-agent="${esc(r.item.id)}" class="${r.item.id===a.id?'selected-row':''}"><td><span class="rank ${i===0?'first':i<3?'top':''}">${i+1}</span></td><td><b>${esc(r.item.name)}</b>${emoji?` <span class="rank-emoji">${emoji}</span>`:''} <small style="color:#64748b">(${esc(r.item.id)})</small></td><td>${esc(r.item.team)}</td><td><span class="pill ${cls}">${r.qq.rate}</span></td><td>${fmt(r.qq.total)}</td><td>${fmt(r.qq.passed)} / ${fmt(r.qq.failed)}</td><td>${spark}</td><td><b>${fmt(r.ww.total)}</b></td><td>${metricCell(r.ww.avg)}</td><td>${fmt(r.ww.mail)}</td><td>${fmt(r.ww.paypal)}</td><td>${fmt(r.ww.sales)}</td></tr>`;
  }).join(''),'rank-table'))+
  `<p class="range" style="margin:0 0 12px">当前查看：<b>${esc(a.name)}</b> · 点击上方排名切换个人</p>`+
  `<div class="hero ${myRate===null?'muted':myRate<0.95?'warn':'good'}"><div class="hero-emoji">${hero.e}</div><div class="hero-copy"><h3>${hero.t} · ${esc(a.name)}</h3><p>${hero.s}</p></div><div class="hero-rate"><small>质检合格率</small><b>${q.rate}</b></div></div>`+
    panel(`质检分子与分母 · ${esc(a.name)}`,'不合格率=不合格量÷总抽检量。两源合计只包含回邮普检与CHM客服通道；历史专项独立列出。历史表的统计日期不能等同已核验的质检日期。',table(['来源','总抽检量（分母）','不合格量（分子）','不合格率','合格率','数据状态'],['mail','chat',...(hasSpecial(c)?['special']:[]),'all'].map(source=>{
     const list=source==='all'?myRows.filter(r=>r.type!=='special'):myRows.filter(r=>r.type===(source==='mail'?'general':source==='chat'?'chat':'special'));
     const metric=qaMetric(list),isDecember=c.s<='2026-12-31'&&c.e>='2026-12-01';
     const status=isDecember?(source==='mail'?'已按源日志核对':source==='chat'?'会话明细已核验':'已核对'):'已复核';
     return `<tr><td>${source==='mail'?'回邮质检日志':source==='chat'?'CHM客服通道':source==='special'?'历史专项（独立）':'两源合计（不含专项）'}</td><td>${list.length?fmt(metric.total):'未取得记录'}</td><td>${list.length?fmt(metric.failed):'未取得记录'}</td><td>${metric.failRate}</td><td>${metric.rate}</td><td>${status}</td></tr>`;
   }).join('')))+
   cards([
    ['个人总工作量',fmt(w.total),`回邮 ${fmt(w.mail)} + PP ${fmt(w.paypal)} + SS ${fmt(w.sales)}`],
    ['人均工作量',metricCell(w.avg),'在岗日总工作量 ÷ 在岗天数'],
    ['质检合格率',q.rate,`合格 ${fmt(q.passed)} / 抽检 ${fmt(q.total)}`],
    ['抽检判定总量',fmt(q.total),hasSpecial(c)?'包含历史普检、专检、会话':'邮件普检、会话普检（12月起无专项）']
  ])+
  panel(`个人质检画像 · ${esc(a.name)}`,`基于本周期 ${myFail.length} 条不合格明细与抽检记录生成：问题结构、团队对比、典型问题与趋势。`,myFail.length?`<div class="insight-grid">${insights.map(x=>`<div class="insight ${x.tone}"><div class="ic">${x.icon}</div><div><h4>${x.title}</h4><p>${x.text}</p></div></div>`).join('')}</div>`:`<div class="insight-grid">${insights.map(x=>`<div class="insight ${x.tone}"><div class="ic">${x.icon}</div><div><h4>${x.title}</h4><p>${x.text}</p></div></div>`).join('')}</div>${V.failures?'':'<p class="hint" style="margin-top:10px">该月份未接入不合格明细表，仅展示抽检汇总。</p>'}`)+
  panel(`质检问题分类 · ${esc(a.name)}`,`按不合格明细的问题大类统计，并与团队整体结构对比；右侧为具体问题标签及条数。`,myFail.length?`<div class="cat-grid">${catBars(myCats,teamCats)}<div class="cat-side">${mySubs.slice(0,12).map(x=>`<span class="chip">${esc(x.name)} <b>${x.count}</b></span>`).join('')}</div></div>`:'<div class="empty">本周期没有不合格明细记录。</div>')+
  panel(`个人不合格明细 · ${esc(a.name)} (${esc(a.id)})`,`共 ${myFail.length} 条（按工单 ${myTickets} 单；KPI 判定 ${fmt(q.failed)} 条，同一工单多封回复或复议改判不重复计入${myPending?`；${myPending} 条待汇总`:''}），含工单/会话号、问题标签、质检备注与质检人；同一工单在普检、专检被指出不同问题的会分别列出。`,myFail.length?table(['日期','质检类型','通道','工单/会话','问题分类','质检备注','质检人','复核','复议'],myFail.map(f=>{
    const st=!f.needAppeal?'<span class="pill muted">—</span>':f.result==='复议成功'?'<span class="pill success">复议成功</span>':f.result==='特殊情况'?'<span class="pill primary">特殊情况</span>':f.result==='维持原判'?'<span class="pill warning">维持原判</span>':f.leaderVerdict==='不通过'?'<span class="pill danger">组长驳回</span>':'<span class="pill muted">复议中</span>';
    const chPill=f.system==='new'?'<span class="pill primary">新系统</span>':'<span class="pill muted">回邮系统</span>';
    const rcPill=f.recheck==='incorrect'?'<span class="pill danger">复核错误·质检差错</span>':f.recheck==='correct'?'<span class="pill success">复核正确·待终审</span>':'<span class="pill muted">未复核</span>';
    return`<tr><td>${esc(qualityDay(f)||'缺少质检日期')}</td><td>${esc(typeLabels[f.type]||f.type)}</td><td>${chPill}</td><td>#${esc(f.ticket||'—')}</td><td><b>${esc(f.label)}</b></td><td class="wrap-note"><div class="note-clamp" title="${esc(f.note||'—')}">${esc(f.note||'—')}</div></td><td>${esc(f.reviewerName||f.reviewer||'—')}</td><td>${rcPill}</td><td>${st}</td></tr>`;
  }).join(''),'wide-table'):'<div class="empty">本周期没有不合格明细，保持零缺陷 🎉</div>')+
  panel(`个人每日明细 · ${esc(a.name)} (${esc(a.id)})`,`入职：${esc(a.hireDate||'—')} · 新人保护期至：${esc(a.protectUntil||'—')} · 在岗显示为“神”，休息为“休”，请假为“假”`,table(['日期','排班状态','回邮','PayPal','Salesmartly','当日工作量','人均工作量','抽检量','质检合格率'],personalDays.map(r=>{
    const codeClass = r.code==='休'?'rest':(r.code==='假'||r.code==='年假')?'leave':r.isWork?'work':'muted';
    return`<tr class="${r.isWork?'':'row-rest'}"><td>${r.day}</td><td><span class="pill ${codeClass}">${r.code}</span></td><td>${fmt(r.mail)}</td><td>${r.missing.includes('paypal')?'—':fmt(r.paypal)}</td><td>${r.missing.includes('sales')?'—':fmt(r.sales)}</td><td><b>${!r.isWork?'0':r.complete?fmt(r.total):`<span class="pill warning">回邮 ${fmt(r.mail)}</span>`}</b></td><td>${r.avgDisplay}</td><td>${qcCutoff&&r.day>qcCutoff?'待出数':fmt(r.qq.total)}</td><td>${qcCutoff&&r.day>qcCutoff?'待出数':r.qq.total===0?'未取得抽检':`<span class="pill ${rateClass(r.qq.passed,r.qq.total)}">${r.qq.rate}</span>`}</td></tr>`;
  }).join('')));
}

function reviewerBoard(c){
  const revPick=$('reviewer')?.value||'all';
  const pickRev=QC_REVS.find(r=>r.id===revPick);
  const periodLabel=c.s.slice(0,7);
  const dayRows=qcDaily(c);
  const totInspected=dayRows.reduce((n,r)=>n+r.total,0);
  const totPassed=dayRows.reduce((n,r)=>n+r.passed,0);
  const overallRate=totInspected?(totPassed/totInspected*100).toFixed(2)+'%':'—';
  const typeTotals={general:0,special:0,chat:0};
  dayRows.forEach(r=>{typeTotals.general+=r.general;typeTotals.special+=r.special;typeTotals.chat+=r.chat;});
  const qcDays=dayRows.filter(r=>r.total).map(r=>r.day);
  const lastQc=qcDays.at(-1)||'';
  const failCount=(V.failures||[]).filter(f=>qualityDay(f)>=c.s&&qualityDay(f)<=c.e).length;
  const periodNote=!qcDays.length
    ?(failCount?`抽检汇总表尚未回填，当前仅展示 ${failCount} 条不合格明细，合格率待汇总后计算。`:'本周期暂无抽检记录。')
    :`${qcDays.length} 个抽检日，最近 ${lastQc}。`;

  const roles=V.appealsReviewerRoles||{};
  const podAppeals=(V.appeals||[]).filter(r=>roles[r.reviewer]);
  const inPeriod=podAppeals.filter(r=>!r.qcDate||(r.qcDate>=c.s&&r.qcDate<=c.e));
  const hasAppeals=inPeriod.length>0;
  const appealsFallback=c.s.startsWith('2026-11')||c.e.startsWith('2026-11');
  const appealsAll=hasAppeals?inPeriod:(appealsFallback?podAppeals:[]);
  const appeals=revPick==='all'?appealsAll:appealsAll.filter(r=>r.reviewer===revPick);
  const stageCount=k=>appeals.filter(r=>appealStage(r)===k).length;
  const appealsSuccess=stageCount('success'),appealsSpecial=stageCount('special');
  const appealsMaintain=stageCount('maintain'),appealsLeaderReject=stageCount('leaderRejected');
  const appealsPending=stageCount('pending')+stageCount('awaitLeader');
  const needAll=appealsAll.filter(r=>r.needAppeal!==false).length;
  const appealsRate=needAll?(appealsSuccess/needAll*100).toFixed(1)+'%':'—';

  const suggestions=(V.suggestions||[]).filter(s=>{const d=dateKey(s.date);return!d||(d>=c.s&&d<=c.e)});
  const podSuggestions=suggestions.filter(s=>s.author==='张婷'||s.author==='刘爱');
  const mySuggestions=revPick==='all'?podSuggestions:podSuggestions.filter(s=>s.author===pickRev.name);
  const adoptedRows=mySuggestions.filter(s=>s.status==='是');
  const adopted=adoptedRows.length,hasSug=mySuggestions.length>0;

  const failAll=(V.failures||[]).filter(f=>qualityDay(f)>=c.s&&qualityDay(f)<=c.e);
  const failPending=failAll.filter(f=>f.pendingSummary);
  const failList=pickRev?failAll.filter(f=>f.reviewer===pickRev.id):failAll;
  const summaryFailed=dayRows.reduce((n,r)=>n+r.failed,0);
  const detailDiff=summaryFailed-failList.length;
  const tree=qcTree(failList);
  const failTickets=new Set(failList.map(f=>f.city+'|'+f.ticket)).size;
  const cat1=tree.map(x=>({name:x.name,total:x.total,color:CAT1_COLOR[x.name]}));
  const otherFails=Math.max(0,failAll.length-QC_REVS.reduce((n,r)=>n+failAll.filter(f=>f.reviewer===r.id).length,0));

  const revStats=QC_REVS.filter(r=>revPick==='all'||r.id===revPick).map(r=>{
    const ap=appealsAll.filter(x=>x.reviewer===r.id);
    const need=ap.filter(x=>x.needAppeal!==false).length;
    const ok=ap.filter(x=>x.result==='复议成功').length;
    const sp=ap.filter(x=>x.result==='特殊情况').length;
    const mt=ap.filter(x=>x.result==='维持原判').length;
    const lr=ap.filter(x=>x.leaderVerdict==='不通过').length;
    const pd=ap.filter(x=>['pending','awaitLeader'].includes(appealStage(x))).length;
    const fl=failAll.filter(f=>f.reviewer===r.id);
    const sug=podSuggestions.filter(s=>s.author===r.name&&s.status==='是').length;
    const inspected=dayRows.reduce((n,d)=>n+(d[r.key]||0),0);
    return{...r,need,ok,sp,mt,lr,pd,fl,sug,inspected,arate:need?(ok/need*100).toFixed(1)+'%':'—'};
  });

  const kpiRows=Object.keys(roles).map(id=>{
    const rows=appealsAll.filter(r=>r.reviewer===id),role=roles[id];
    const need=rows.filter(r=>r.needAppeal!==false).length;
    const ok=rows.filter(r=>r.result==='复议成功').length;
    const sp=rows.filter(r=>r.result==='特殊情况').length;
    const mt=rows.filter(r=>r.result==='维持原判').length;
    const lr=rows.filter(r=>r.leaderVerdict==='不通过').length;
    const pd=rows.filter(r=>['pending','awaitLeader'].includes(appealStage(r))).length;
    return{id,role,name:reviewerName(id),need,ok,sp,mt,lr,pd,rate:need?(ok/need*100).toFixed(1)+'%':'—'};
  }).filter(x=>revPick==='all'||x.id===revPick)
    .sort((a,b)=>(a.role==='质检员'?0:1)-(b.role==='质检员'?0:1)||b.need-a.need);

  const revCards=revStats.map(r=>`<article class="rev-card rev-${QC_REVS.findIndex(x=>x.id===r.id)+1}">
      <div class="rev-head"><div><span class="rev-name">${esc(r.name)}</span><span class="rev-sub">${esc(r.team)} · 质检员</span></div><span class="rev-id">${esc(r.id)}</span></div>
      <div class="rev-main">
        <div><span>抽检量（估算）</span><b>${fmt(r.inspected)}</b><em>条</em></div>
        <div><span>判定不合格</span><b>${fmt(r.fl.length)}</b><em>条</em></div>
      </div>
      <div class="rev-kpis">
        <div class="rev-kpi"><span>复议成功</span><b>${r.ok}/${r.need||0}</b></div>
        <div class="rev-kpi"><span>成功率</span><b>${r.arate}</b></div>
        <div class="rev-kpi"><span>已采纳建议</span><b>${r.sug}</b></div>
      </div>
    </article>`).join('');

  const focus=revPick==='all'?null:revStats[0];
  const inspectionRows=(V.inspectionReviews||[]).filter(r=>r.qcDate>=c.s&&r.qcDate<=c.e&&(!pickRev||r.reviewer===pickRev.name));
  const confirmedErrors=inspectionRows.filter(r=>r.finalVerdict==='incorrect'||(!r.finalVerdict&&r.qcVerdict==='incorrect')).length;
  const awaitingOwner=inspectionRows.filter(r=>r.businessBad&&r.qcVerdict==='correct'&&!r.finalVerdict).length;
  const topCards=focus?[
    [`${focus.name} 抽检量（估算）`,fmt(focus.inspected),`按各半估算 · 判定不合格 ${fmt(focus.fl.length)} 条`],
    ['复议成功',`${focus.ok}/${focus.need||0}`,`成功率 ${focus.arate}`],
    ['已采纳建议',`${focus.sug} 条`,'仅统计已采纳'],
    ['组合格率',overallRate,`全组合格 ${fmt(totPassed)} / 抽检 ${fmt(totInspected)}`]
  ]:[
    ['质检合格率',overallRate,totInspected?`合格 ${fmt(totPassed)} / 抽检 ${fmt(totInspected)}`:(failCount?'抽检汇总待回填':'暂无抽检记录')],
    ['抽检总量',fmt(totInspected),`邮件 ${fmt(typeTotals.general+typeTotals.special)} · 会话 ${fmt(typeTotals.chat)}`],
    ['复议成功',hasAppeals?`${appealsSuccess}/${needAll}`:'—',hasAppeals?`成功率 ${appealsRate}`:'复议台账仅覆盖 11 月'],
    ['已采纳建议',hasSug?`${adopted} 条`:'—',hasSug?'只统计已采纳':'建议台账仅覆盖 11 月']
  ];

  topCards.push(['复检已确认差错',fmt(confirmedErrors),`业务抽查 ${inspectionRows.length} 条 · 待你终审 ${awaitingOwner} 条`]);

  const probPeople=`<div class="qc-people">${revStats.map(r=>`<span>${esc(r.name)} <b>${r.fl.length}</b></span>`).join('')}${revPick==='all'?`<span>后备管理 <b>${otherFails}</b></span>`:''}</div>`;

  const appealNums=`<div class="qc-nums">
    <div><span>需复议</span><b>${needAll||0}</b></div>
    <div><span>复议成功</span><b>${appealsSuccess}</b></div>
    <div><span>成功率</span><b>${appealsRate}</b></div>
    <div><span>特殊情况</span><b>${appealsSpecial}</b></div>
    <div><span>维持原判</span><b>${appealsMaintain}</b></div>
    <div><span>待判定</span><b>${appealsPending}</b></div>
  </div>`;

  const appealRows=kpiRows.map(x=>`<tr><td><span class="role-tag ${x.role==='质检员'?'qa':'backup'}">${x.role}</span></td><td><b>${esc(x.name)}</b></td><td>${x.need}</td><td>${x.ok}</td><td>${x.sp}</td><td>${x.mt}</td><td>${x.lr}</td><td>${x.pd}</td><td><b>${x.rate}</b></td></tr>`).join('');

  const sugLine=revStats.map(r=>`<span>${esc(r.name)} <b>${r.sug}</b> 条</span>`).join('');

  const treeRows=tree.map(x=>`<tr class="tree-l1"><td><span class="tree-dot" style="background:${CAT1_COLOR[x.name]}"></span><b>${esc(x.name)}</b></td><td>${x.items.length} 个问题项</td><td>—</td><td><b>${x.total}</b></td><td>${pct(x.total,failList.length).toFixed(1)}%</td></tr>`+
    x.items.map(i=>`<tr class="tree-l2"><td>└ ${esc(x.name)}</td><td><b>${esc(i.name)}</b></td><td>${i.types.general||0} / ${i.types.special||0} / ${i.types.chat||0}</td><td>${i.total}</td><td>${pct(i.total,failList.length).toFixed(1)}%</td></tr>`).join('')).join('');

  return cards(topCards)+
  panel(`${periodLabel} 每日数据`,`${periodNote} 合格率与抽检量均含后备抽检。`,
    `<div class="qc-charts"><div class="qc-chart"><h3>每日合格率</h3>${qcRateChart(dayRows)}</div><div class="qc-chart"><h3>每日抽检量</h3>${qcVolumeChart(dayRows,revPick)}</div></div>`)+
  panel(`${periodLabel} 质检员`,`分人逐日抽检量源表未提供，按两位质检员各半估算（11/18 报数 272 / 277 与各半一致）；两人合计 ${fmt(totInspected)} 与汇总精确一致，不影响全组合格率。不合格判定按实际质检人统计，含后备管理。`,
    `<div class="split-grid${revPick==='all'?'':' single'}">${revCards}</div>`)+
  panel(`${periodLabel} 问题结构`,failList.length?`不合格明细 ${failList.length} 条、${failTickets} 个工单${pickRev?'（按实际质检人筛选）':`；汇总判定 ${summaryFailed} 条${failPending.length?`（其中 ${failPending.length} 条待汇总回填）`:detailDiff>0?`（明细比汇总少 ${detailDiff} 条，明细表尚未补录，回填后自动并入）`:detailDiff<0?`（明细比汇总多 ${-detailDiff} 条，为同一工单在普检/专检或多次回复中各记一条）`:''}`}。`:'',
    failList.length?`${cat1.length?hbars(cat1,failList.length,x=>x.color):''}${probPeople}<details class="tree-details"><summary>展开 一类 → 二类 → 三类 明细</summary>${table(['一类（问题大类）','二类（具体问题）','三类（普检 / 专检 / 会话）','条数','占比'],treeRows,'tree-table')}</details>`:'<div class="empty">暂无不合格明细数据。</div>')+
  (()=>{
    const ch=V.qcChannels||{};
    const sys=(ch.bySystem||[]),rc=(ch.byRecheck||[]);
    if(!sys.length&&!rc.length)return '';
    const bar=(rows)=>`<div class="qc-sug">${rows.map(x=>`<span>${esc(x.name)} <b>${x.count}</b> 条</span>`).join('')}</div>`;
    return panel('质检通道与复核',
      '通道：回邮系统质检日志 / 求索客服质检（通道1、2）。复核：复核=合格→判定成立转负责人终审；复核=不合格→判定有误计入质检差错。',
      `<div class="qc-charts" style="grid-template-columns:1fr 1fr"><div><h4 style="margin:0 0 8px;font-size:12.5px;color:#475569;font-weight:700">按通道（不合格明细）</h4>${bar(sys)}</div><div><h4 style="margin:0 0 8px;font-size:12.5px;color:#475569;font-weight:700">复核状态</h4>${bar(rc)}</div></div>`);
  })()+
  panel('复议',`成功率 = 复议成功 ÷ 需复议总数（${needAll||0}）。`,
    needAll?`${appealNums}<details class="tree-details"><summary>按复核角色展开（${kpiRows.length} 人）</summary>${table(['角色','质检人','需复议','复议成功','特殊情况','维持原判','组长驳回','待判定','成功率'],appealRows)}</details>`:'<div class="empty">所选周期暂无复议记录。</div>')+
  panel('价值贡献','只登记已采纳的优化建议；按质检 / 客服（南昌、深圳）分列。',
    (()=>{
      const g=(V.contributions||[]);
      const split=g.length?`<div class="qc-sug">${g.map(x=>`<span>${esc(x.label)} <b>${x.total}</b> 条</span>`).join('')}<span>合计 <b>${g.reduce((n,x)=>n+x.total,0)}</b> 条</span></div>`:'';
      const splitDetail=g.length?`<details class="tree-details"><summary>展开价值贡献明细（${g.reduce((n,x)=>n+x.total,0)} 条）</summary>${table(['分类','贡献人','团队','月份','建议内容','金额','积分'],g.flatMap(x=>x.rows.map(r=>`<tr><td>${esc(x.label)}</td><td><b>${esc(r.name||'—')}</b></td><td>${esc(r.team||'—')}</td><td>${esc(r.month||'—')}</td><td class="wrap-note"><div class="note-clamp" title="${esc(r.title||'—')}">${esc(r.title||'—')}</div></td><td>${r.amount?('$'+r.amount):'—'}</td><td>${r.score||'—'}</td></tr>`)),'wide-table')}</details>`:'';
      const sug=`<div class="qc-sug">${sugLine}<span>合计 <b>${adopted}</b> 条</span></div>`;
      const sugDetail=`<details class="tree-details"><summary>展开已采纳建议明细（${adoptedRows.length} 条）</summary>${table(['登记时间','登记人','建议核心内容','答复 / 处理结果','涉及系统/插件','反馈类型','相关工单'],adoptedRows.map(s=>`<tr><td>${esc(dateKey(s.date)||s.date)}</td><td><b>${esc(s.author)}</b></td><td class="wrap-note"><div class="note-clamp" title="${esc(s.content||'—')}">${esc(s.content||'—')}</div></td><td class="wrap-note"><div class="note-clamp" title="${esc(s.reason||'—')}">${esc(s.reason||'—')}</div></td><td>${esc(s.system||'—')}</td><td>${esc(s.feedbackType||'—')}</td><td>${esc(s.ticket||'—')}</td></tr>`).join(''),'wide-table')}</details>`;
      return split+splitDetail+sug+sugDetail;
    })())+
  panel(`复议明细 · ${hasAppeals?periodLabel+' '+appeals.length+' 条':appealsFallback?'11 月 '+appeals.length+' 条':'无记录'}`,'',
    `<details class="appeal-details"><summary>展开逐条记录</summary>${table(['复核角色','地区','子表','工单/会话','客服','质检日期','质检人','不合格类型','组长判定','最终判定','复议结果（质检填）','客服复议理由','组长驳回理由','质检答复'],appeals.slice().sort((x,y)=>(roles[x.reviewer]==='质检员'?0:1)-(roles[y.reviewer]==='质检员'?0:1)||(y.qcDate||'').localeCompare(x.qcDate||'')).map(r=>{
      const role=roles[r.reviewer]||'其他',stage=appealStage(r);const lv=['','未填'].includes(r.leaderVerdict)?'待填':r.leaderVerdict;const rs=['','未填'].includes(r.result)?'待填':r.result;
      return`<tr><td><span class="role-tag ${role==='质检员'?'qa':'backup'}">${role}</span></td><td>${esc(r.region)}</td><td>${esc(r.sheetType)}</td><td>#${esc(r.ticketId)}</td><td>${esc(r.agent||'—')}</td><td>${esc(r.qcDate)}</td><td>${esc(r.reviewer)}</td><td>${esc(r.failType)}</td><td><span class="pill ${r.leaderVerdict==='通过'?'success':r.leaderVerdict==='不通过'?'danger':'muted'}">${esc(lv)}</span></td><td><span class="pill ${stagePill[stage]}">${stageLabel[stage]}</span></td><td>${stage==='leaderRejected'?'—':esc(rs)}</td><td class="wrap-note"><div class="note-clamp" title="${esc(r.agentReason||'—')}">${esc(r.agentReason||'—')}</div></td><td class="wrap-note"><div class="note-clamp" title="${esc(r.leaderReason||'—')}">${esc(r.leaderReason||'—')}</div></td><td class="wrap-note"><div class="note-clamp" title="${esc(r.qcReason||'—')}">${esc(r.qcReason||'—')}</div></td></tr>`;
    }).join(''),'wide-table')}</details>`);
}


function render(){
  const c=scope();
  $('title').textContent=titles[tab][0];
  $('subtitle').textContent=titles[tab][1];
  const badgeEl = $('dashboard-badge');
  if(badgeEl){
    let targetD = '';
    const chDates = window.VERIFIED_DATA?.channelDates?.sales || window.VERIFIED_DATA?.channelDates?.paypal || [];
    if(chDates.length > 0){
      targetD = chDates[chDates.length - 1];
    } else if(window.VERIFIED_DATA?.readAt){
      targetD = window.VERIFIED_DATA.readAt.slice(0, 10);
    }
    if(targetD){
      badgeEl.textContent = `报表更新时间：${targetD}`;
    }
  }
  $('agentLabel').hidden=tab!=='agent';
  $('reviewerLabel').hidden=tab!=='qc';
  $('teamLabel').hidden=tab==='qc';
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));
  $('range').textContent=`${c.s||'未选择'} — ${c.e||'未选择'}`;
  
  if(!c.s||!c.e||c.s>c.e){
    $('content').innerHTML='<div class="empty">请填写有效的开始和结束日期，开始日期不能晚于结束日期</div>';
    return;
  }
  
  const v=$('agent').value;
  $('agent').innerHTML=c.list.map(a=>`<option value="${esc(a.id)}">${esc(a.name)} (${esc(a.id)})</option>`).join('');
  if(c.list.some(a=>a.id===v))$('agent').value=v;

  if(tab==='team'){
    $('content').innerHTML=teamBoard(c);
  }else if(tab==='agent'){
    $('content').innerHTML=agentBoard(c);
  }else{
    $('content').innerHTML=reviewerBoard(c);
  }

}

const timeSwitch = document.querySelector('.time-switch');
if(timeSwitch) timeSwitch.onclick=e=>{
  const b=e.target.closest('[data-mode]');
  if(b){
    $('mode').value=b.dataset.mode;
    tagFilter=null;
    periods();
  }
};
if($('weekRule')) $('weekRule').onchange=periods;

const navEl = document.querySelector('.ps-nav, nav');
if(navEl) navEl.onclick=e=>{
  const b=e.target.closest('[data-tab]');
  if(b){
    tab=b.dataset.tab;
    tagFilter=null;
    if(tab==='qc')$('team').value='all';
    render();
  }
};

if($('mode')) $('mode').onchange=periods;
['period','team','agent','reviewer','start','end'].forEach(id=>{
  const el=$(id);
  if(el) el.onchange=()=>{
    tagFilter=null;
    render();
  };
});

if($('reset')) $('reset').onclick=()=>{
  $('mode').value='month';
  $('team').value='all';
  $('reviewer').value='all';
  tagFilter=null;
  periods();
};

if($('content')) $('content').onclick=e=>{
  const secBtn=e.target.closest('.sec-btn');
  if(secBtn){
    const targetSec = secBtn.dataset.sec;
    window._activeSection = targetSec;
    document.querySelectorAll('.sec-btn').forEach(b => b.classList.toggle('active', b.dataset.sec === targetSec));
    document.querySelectorAll('.sec-container').forEach(c => {
      if(targetSec === 'all'){
        c.hidden = false;
      } else {
        c.hidden = (c.dataset.section !== targetSec);
      }
    });
    return;
  }
  const a=e.target.closest('[data-agent]'),t=e.target.closest('[data-team]');
  if(a){
    tab='agent';
    $('agent').value=a.dataset.agent;
    render();
    window.scrollTo({top:0,behavior:'smooth'});
  }else if(t){
    $('team').value=t.dataset.team;
    render();
  }
};

if($('close')) $('close').onclick=()=>$('detail')?.close();

function renderTooltipContent(rawText){
  if(!rawText) return '';
  const lines = rawText.split('\n').map(l => l.trim()).filter(Boolean);
  if(!lines.length) return '';
  
  let html = '<div class="tip-card">';
  lines.forEach((line, idx) => {
    if(idx === 0 && (line.includes('日期') || line.includes('202') || line.includes('月') || line.includes('时') || !line.includes('：'))){
      html += `<div class="tip-title">${esc(line)}</div>`;
    } else if(line.startsWith('💡') || line.startsWith('📌')){
      html += `<div class="tip-foot">${esc(line)}</div>`;
    } else if(line.includes('：')){
      const parts = line.split('：');
      const label = parts[0];
      const val = parts.slice(1).join('：');
      html += `<div class="tip-row"><span class="tip-lbl">${esc(label)}</span><span class="tip-val">${esc(val)}</span></div>`;
    } else {
      html += `<div class="tip-row"><span class="tip-val">${esc(line)}</span></div>`;
    }
  });
  html += '</div>';
  return html;
}

document.addEventListener('pointerover',e=>{
  const el=e.target.closest('.day-bar,.qa-bar,.qc-bar');
  if(!el)return;
  const box=el.closest('.rev-card')||el.closest('.panel');
  const tip=box?.querySelector('.chart-tooltip');
  if(tip&&el.dataset.tip){
    tip.hidden=false;
    tip.innerHTML=renderTooltipContent(el.dataset.tip);
  }
});

document.addEventListener('pointerout',e=>{
  if(e.target.closest('.day-bar,.qa-bar,.qc-bar')){
    document.querySelectorAll('.chart-tooltip').forEach(t=>t.hidden=true);
  }
});

function openQaDay(day){
  if(qcCutoff&&day>qcCutoff){$('detailTitle').textContent=day+' · 质检待出数';$('detailBody').innerHTML='<p>尚未到质检出数日，不记作零抽检或零合格率。</p>';$('detail').showModal();return;}
  const c=scope(),revPick=$('reviewer')?.value||'all',revTeam={Antigone:'深圳3组',Heloise:'南昌组'}[revPick];
  const rows=(V.samples||[]).filter(r=>r.qaDate===day&&c.ids.has(String(r.agent).toLowerCase())&&(!revTeam||r.team===revTeam));
  const list=revTeam?c.list.filter(a=>a.team===revTeam):c.list;
  $('detailTitle').textContent=day+' · 每日质检抽检明细';
  const special=day<'2026-12-01';
  $('detailBody').innerHTML=table(['客服','团队','邮件普检',...(special?['邮件专检']:[]),'会话普检','抽检合计','合格','合格率'],list.map(a=>{
    const mine=rows.filter(r=>r.agent===a.id),
      g=qaMetric(mine.filter(r=>r.type==='general')),
      s=qaMetric(mine.filter(r=>r.type==='special')),
      ch=qaMetric(mine.filter(r=>r.type==='chat')),
      q=qaMetric(mine);
    return`<tr><td><b>${esc(a.name)}</b> <small>(${esc(a.id)})</small></td><td>${esc(a.team)}</td><td>${fmt(g.total)}</td>${special?`<td>${fmt(s.total)}</td>`:''}<td>${fmt(ch.total)}</td><td><b>${fmt(q.total)}</b></td><td>${fmt(q.passed)}</td><td>${q.rate==='无'?'无':`<span class="pill ${rateClass(q.passed,q.total)}">${q.rate}</span>`}</td></tr>`;
  }).join(''));
  $('detail').showModal();
}

function renderTicketTimeDist(dayData){
  if(!dayData) return '<div class="empty">暂无当日工单时效与订单匹配数据</div>';
  const hours = dayData.hours || [];
  const maxH = Math.max(1, ...hours);
  const totalTickets = dayData.total || 0;
  const hasOrder = dayData.hasOrder || 0;
  const noOrder = dayData.noOrder || 0;
  const hasOrderPct = totalTickets ? (hasOrder / totalTickets * 100).toFixed(1) : 0;
  const noOrderPct = totalTickets ? (noOrder / totalTickets * 100).toFixed(1) : 0;

  // 1. 24小时柱状分布图
  const slot = 800 / 24, w = Math.max(3, slot - 6), x0 = 50;
  const bars = hours.map((cnt, h) => {
    const x = x0 + h * slot;
    const hPx = (cnt / maxH) * 140;
    const y = 160 - hPx;
    const tip = `${String(h).padStart(2,'0')}:00 ~ ${String(h).padStart(2,'0')}:59\n创建工单量：${cnt} 封\n占全天工单：${totalTickets ? (cnt/totalTickets*100).toFixed(1) : 0}%`;
    return `<g class="day-bar" tabindex="0" data-tip="${esc(tip)}" style="cursor:pointer">`+
      `<title>${esc(tip)}</title>`+
      `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${hPx.toFixed(1)}" fill="#4361ee" rx="2"/>`+
      `<rect x="${x.toFixed(1)}" y="10" width="${slot.toFixed(1)}" height="155" fill="transparent"/>`+
      (h % 2 === 0 ? `<text x="${(x + w/2).toFixed(1)}" y="180" text-anchor="middle" font-size="10" fill="#64748b">${h}点</text>` : '')+
    `</g>`;
  }).join('');

  const hourSvg = `<div style="position:relative;background:#fafcff;padding:12px;border-radius:8px;border:1px solid #f1f5f9;margin-bottom:16px;">`+
    `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">`+
      `<h4 style="margin:0;font-size:13.5px;color:#1e293b;font-weight:600">📊 每日工单来信时间（24小时分布）</h4>`+
      `<span style="font-size:12px;color:#64748b">全天工单量合计：<b>${fmt(totalTickets)}</b> 封 · 峰值时段：${hours.indexOf(maxH)}:00 (${maxH}封)</span>`+
    `</div>`+
    `<svg viewBox="0 0 900 200" style="width:100%;height:auto;display:block;">${gridLines(maxH)}${bars}</svg>`+
  `</div>`;

  // 2. 订单时间分布（有单 / 无单 / 出单月份）
  const periods = dayData.orderPeriods || {};
  const periodKeys = Object.keys(periods).sort((a,b)=>{
    if(a.includes('半年')) return -1;
    if(b.includes('半年')) return 1;
    const ma = parseInt(a, 10) || 0;
    const mb = parseInt(b, 10) || 0;
    return mb - ma; // recent months first
  });

  const periodRows = periodKeys.map(k => {
    const cnt = periods[k] || 0;
    const pctOfOrder = hasOrder ? (cnt / hasOrder * 100).toFixed(1) : 0;
    const pctOfTotal = totalTickets ? (cnt / totalTickets * 100).toFixed(1) : 0;
    const isOld = k.includes('半年');
    return `<tr>`+
      `<td><b>${esc(k)}</b>${isOld ? ' <span class="pill warning">半年以上老单</span>' : ' <span class="pill success">近期订单</span>'}</td>`+
      `<td><b>${fmt(cnt)}</b> 单</td>`+
      `<td>${pctOfOrder}%</td>`+
      `<td>${pctOfTotal}%</td>`+
    `</tr>`;
  }).join('');

  const orderDistHtml = `<div style="background:#fafcff;padding:12px;border-radius:8px;border:1px solid #f1f5f9;">`+
    `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">`+
      `<h4 style="margin:0;font-size:13.5px;color:#1e293b;font-weight:600">📦 每日工单关联订单时间分布</h4>`+
      `<div style="font-size:12px;color:#475569;">`+
        `<span class="pill primary" style="margin-right:6px">有订单：${fmt(hasOrder)} (${hasOrderPct}%)</span>`+
        `<span class="pill rest">无订单：${fmt(noOrder)} (${noOrderPct}%)</span>`+
      `</div>`+
    `</div>`+
    `<p class="hint" style="margin:0 0 8px;font-size:12px;color:#64748b">口径说明：7月及以后的订单全量匹配入库；7月之前（6月及更早）或匹配不上的判定为半年以上历史老单。</p>`+
    table(['订单所属时间段 / 月份','工单数量','占有订单比例','占当日全部工单比例'], periodRows || '<tr><td colspan="4" class="empty">暂无关联订单数据</td></tr>')+
  `</div>`;

  return hourSvg + orderDistHtml;
}

function openDayBreakdown(day){
  const ticketData = (V.ticketAnalytics || {})[day];
  $('detailTitle').textContent = `${day} · 每日工单时间分布与来信时段下钻`;
  
  const tabs = `<div class="legend" style="margin-bottom:14px">`+
    `<button class="btn btn-sm btn-primary" style="margin-right:6px;padding:5px 12px;cursor:pointer" data-day-tab="ticket" data-target-day="${day}">📅 工单时间与订单时效分布</button>`+
    `<button class="btn btn-sm" style="margin-right:6px;padding:5px 12px;cursor:pointer" data-day-tab="workload" data-target-day="${day}">👥 客服工作量与排班下钻</button>`+
    `<button class="btn btn-sm" style="margin-right:6px;padding:5px 12px;cursor:pointer" data-day-tab="qc" data-target-day="${day}">🎯 质检抽检明细下钻</button>`+
  `</div>`;

  const content = renderTicketTimeDist(ticketData);
  $('detailBody').innerHTML = tabs + content;
  if(!$('detail').open) $('detail').showModal();
}

function openWorkloadDay(day,channel='all'){
  const c=scope(),labels={mail:'回邮系统',paypal:'争议 (PayPal)',sales:'新系统 (Salesmartly)'},keys=channel==='all'?Object.keys(labels):[channel];
  $('detailTitle').textContent=day+' · '+(labels[channel]||'三渠道')+' 工作量日维度下钻';
  const tabs='<div class="legend" style="margin-bottom:12px">'+
    `<button class="btn btn-sm" style="margin-right:6px;padding:4px 10px;cursor:pointer" data-day-tab="ticket" data-target-day="${day}">📅 查看工单与订单时间分布</button>`+
    ['all',...Object.keys(labels)].map(k=>`<button class="btn btn-sm ${channel===k?'btn-primary':''}" style="margin-right:6px;padding:4px 10px;cursor:pointer" data-workload-day="${day}" data-channel="${k}">${labels[k]||'全部三渠道'}</button>`).join('')+'</div>';
  const totals=keys.map(k=>`<b>${labels[k]}</b>：${c.list.some(a=>amount(day,a,k)===null)?'<span class="muted">数据未完整回填</span>':`<span class="pill primary">${fmt(c.list.reduce((s,a)=>s+num(amount(day,a,k)),0))} 封/单</span>`}`).join(' &nbsp;·&nbsp; ');
  const rows=c.list.map(a=>{
    const vList=keys.map(k=>`<td>${amount(day,a,k)===null?'<span class="muted">待回填</span>':fmt(amount(day,a,k))}</td>`).join('');
    const sch=V.schedule?.[day]?.[a.id]||'未提供';
    const schPill=sch==='神'?'<span class="pill work">在岗 (神)</span>':(sch==='假'||sch==='年假')?'<span class="pill leave">请假/年假</span>':sch==='休'?'<span class="pill rest">休息 (休)</span>':`<span class="pill muted">${esc(sch)}</span>`;
    return`<tr><td><b>${esc(a.name)}</b> <small style="color:#64748b">(${esc(a.id)})</small></td><td>${esc(a.team)}</td>${vList}<td>${schPill}</td></tr>`;
  }).join('');
  const records=(V.channelRecords||[]).filter(r=>iso(r.date)===day&&c.ids.has(String(r.agent||'').toLowerCase())&&(channel==='all'||r.channel===channel));
  const source='<p class="hint" style="margin:8px 0 12px;color:#64748b;font-size:12px">💡 <b>数据来源说明</b>：回邮数据源自回邮系统客服处理日志汇总；争议 (PayPal) 与 新系统 (Salesmartly) 源自对应原始业务台账与会话座席对账记录。真实数据，未出数时不记零。</p>';
  const detail=channel==='mail'?'':panel('原始业务台账明细',`${records.length} 条记录；逐条对账明细`,table(['业务渠道','客服账号','原系统座席/账号','处理工作量','数据源','原表行号'],records.map(r=>`<tr><td><span class="pill ${r.channel==='sales'?'primary':'warning'}">${esc(labels[r.channel]||r.channel)}</span></td><td><b>${esc(r.agent)}</b></td><td><code>${esc(r.account||'未提供')}</code></td><td><b>${esc(r.count)}</b></td><td>${esc(r.source||'未提供')}</td><td>${esc(r.row||'未提供')}</td></tr>`).join('')));
  $('detailBody').innerHTML=tabs+'<p style="font-size:13.5px;margin:4px 0 10px">'+totals+'</p>'+source+table(['客服姓名','归属团队',...keys.map(k=>labels[k]),'排班状态'],rows)+detail;
  if(!$('detail').open)$('detail').showModal();
}

document.addEventListener('click',e=>{
  const dayTab=e.target.closest('[data-day-tab]');
  if(dayTab){
    const d=dayTab.dataset.targetDay, tabType=dayTab.dataset.dayTab;
    if(tabType==='ticket') openDayBreakdown(d);
    else if(tabType==='workload') openWorkloadDay(d,'all');
    else if(tabType==='qc') openQaDay(d);
    return;
  }
  const work=e.target.closest('[data-workload-day]');
  if(work){openWorkloadDay(work.dataset.workloadDay,work.dataset.channel);return;}
  const qa=e.target.closest('[data-qc-day]');
  if(qa){openQaDay(qa.dataset.qcDay);return;}
  const el=e.target.closest('[data-day]');
  if(!el)return;
  openDayBreakdown(el.dataset.day);
});

$('start').value='2026-11-01';
$('end').value='2026-11-30';
periods();
})();
