(()=>{'use strict';
const D=window.DASHBOARD_DATA||{},$=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),num=v=>Number.isFinite(Number(v))?Number(v):0,fmt=v=>Math.round(v).toLocaleString('zh-CN');
const iso=v=>{const p=String(v||'').split(/[\/\- T]/);return p.length>=3?`${p[0]}-${p[1].padStart(2,'0')}-${p[2].padStart(2,'0')}`:''};
const dateKey=v=>{const m=String(v||'').match(/(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);return m?`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`:''};
const V=window.VERIFIED_DATA||{},agents=[...(D.agents||[]),...(V.historicalAgents||[])],roster=new Map(agents.map(a=>[a.id.toLowerCase(),a]));
const daily=[...new Map([...(D.daily||[]).map(d=>[iso(d.date),d]),...Object.entries(V.workload||{}).map(([day,aa])=>[day,{date:day,tickets:Object.fromEntries(agents.map(a=>[a.id,aa[a.id]?.mail??null]))}])]).values()].sort((a,b)=>iso(a.date).localeCompare(iso(b.date)));

let tab='team',tagFilter=null;
const titles={
  team:['团队数据看板','全盘与分团队业务工作量、排班人效与质检合格率。'],
  agent:['客服数据看板','客服个人三渠道工作量、排班出勤与质检复盘明细。'],
  qc:['质检数据看板','质检执行、团队复议台账与质检员优化建议贡献。']
};

function weekRanges(){
  if($('weekRule').value==='original')return D.meta?.weeks||{};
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
  const [s,e]=bounds(),list=agents.filter(a=>(!a.historicalMonths||a.historicalMonths.some(m=>m<=e.slice(0,7)&&m>=s.slice(0,7)))&&($('team').value==='all'||a.team===$('team').value)),ids=new Set(list.map(a=>a.id.toLowerCase()));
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
  const ids=new Set(list.map(a=>a.id));
  return(V.samples||[]).filter(r=>ids.has(r.agent)&&r.replyDate>=c.s&&r.replyDate<=c.e);
}

function qaMetric(rows){
  const total=rows.reduce((n,r)=>n+r.total,0),passed=rows.reduce((n,r)=>n+r.passed,0);
  return{total,passed,failed:total-passed,rate:total?(passed/total*100).toFixed(2)+'%':'无'};
}

const failRows=c=>(V.failures||[]).filter(f=>f.replyDate>=c.s&&f.replyDate<=c.e&&(!c.ids||c.ids.has(String(f.agent).toLowerCase())));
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
const CAT1_COLOR={'回应质量':'#4361ee','操作与流程':'#06b6d4','服务与态度':'#f59e0b','其他':'#94a3b8'};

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
  {id:'Heloise',name:'刘爱',team:'南昌组',key:'h',color:'#06b6d4'}
];
const QC_BACKUP={key:'backup',name:'后备管理',color:'#cbd5e1'};
const QC_CAP=280;

function qcDaily(c){
  const rows=(V.samples||[]).filter(r=>r.replyDate>=c.s&&r.replyDate<=c.e);
  const map=new Map();
  rows.forEach(r=>{
    const d0=r.qaDate||r.replyDate;
    // 11/30 回复、12/01 抽检的行：质检日已跨月，但业务量归属 11 月。
    // 质检日落在周期外时回退到回复日，避免月底抽检被边界丢掉。
    let d=d0,cross=false;
    if(d<c.s||d>c.e){d=(r.replyDate>=c.s&&r.replyDate<=c.e)?r.replyDate:c.e;cross=true;}
    const x=map.get(d)||{total:0,passed:0,failed:0,general:0,special:0,chat:0,cross:0};
    x.total+=r.total;x.passed+=r.passed;x.failed+=r.failed;
    if(cross)x.cross+=r.total;
    if(r.type==='chat')x.chat+=r.total;else if(r.type==='special')x.special+=r.total;else x.general+=r.total;
    map.set(d,x);
  });
  return dayList(c.s,c.e).map(day=>{
    const x=map.get(day)||{total:0,passed:0,failed:0,general:0,special:0,chat:0};
    // 源表没有逐日分人抽检量，只给了全组合计；11/18 的质检报数为 272 / 277，
    // 与各半几乎一致，因此按 50/50 展示分人估算，合计始终等于精确总量。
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
  return'<div class="cards">'+items.map(([k,v,n])=>`<div class="card"><div class="label">${k}</div><div class="value">${v}</div><p>${n}</p></div>`).join('')+'</div>';
}

function panel(title,note,html){
  return`<section class="panel"><h2>${title}</h2>${note?`<p class="hint">${note}</p>`:''}${html}</section>`;
}

function table(head,rows,cls=''){
  return`<div class="table-wrap ${cls}"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows||`<tr><td colspan="${head.length}" class="empty">所选周期没有可用记录</td></tr>`}</tbody></table></div>`;
}

function trend(days,list){
  const rows=days.map(d=>({day:iso(d.date),...dayMetrics(iso(d.date),list)})),
        max=Math.max(1,...rows.map(r=>r.total??r.mail+r.paypal+r.sales)),
        colors=['#4361ee','#06b6d4','#8b5cf6'],
        keys=['mail','paypal','sales'],
        labels=['回邮','PayPal','Salesmartly'];
  return `<div class="legend">${labels.map((n,i)=>`<span><i style="background:${colors[i]}"></i>${n}</span>`).join('')}<span>三渠道堆叠 = 每日总工作量；悬停查看数值，点击下钻</span></div><svg class="trend" viewBox="0 0 900 240" role="img" aria-label="每日三渠道工作量">${rows.map((r,i)=>{const slot=Math.min(800/Math.max(rows.length,1),48),width=slot,x=50+(800-rows.length*slot)/2+i*slot;let acc=0;const tip=`${r.day}\n回邮：${r.missing.includes('mail')?'—':r.mail}\nPayPal：${r.missing.includes('paypal')?'—':r.paypal}\nSalesmartly：${r.missing.includes('sales')?'—':r.sales}\n总工作量：${r.total??'—'}\n排班在岗：${r.staff}\n人均工作量：${r.avg?.toFixed(2)??'—'}`;return`<g class="day-bar" tabindex="0" data-day="${r.day}" data-tip="${esc(tip)}"><title>${esc(tip)}</title>${keys.map((key,j)=>{const h=r[key]/max*160,y=190-acc-h;acc+=h;return`<rect x="${x}" y="${y}" width="${Math.max(3,width-5)}" height="${h}" fill="${colors[j]}" rx="1"/>`}).join('')}<rect x="${x}" y="10" width="${width}" height="185" fill="transparent"/>${i%Math.max(1,Math.ceil(rows.length/12))===0?`<text x="${x}" y="215" font-size="11" fill="#64748b" font-weight="500">${r.day.slice(5)}</text>`:''}</g>`}).join('')}</svg><div class="chart-tooltip" hidden></div>`;
}

function qaTrend(c,rows){
  const days=dayList(c.s,c.e),byDay=new Map(days.map(d=>[d,[]]));
  rows.forEach(r=>{const d=r.qaDate||r.replyDate;if(byDay.has(d))byDay.get(d).push(r)});
  const data=days.map(day=>{
    const list=byDay.get(day),
      g=qaMetric(list.filter(r=>r.type==='general')),
      s=qaMetric(list.filter(r=>r.type==='special')),
      ch=qaMetric(list.filter(r=>r.type==='chat')),
      q=qaMetric(list);
    return{day,general:g.total,special:s.total,chat:ch.total,total:q.total,passed:q.passed,rate:q.rate};
  });
  const max=Math.max(1,...data.map(r=>r.total)),
    colors=['#4361ee','#06b6d4','#8b5cf6'],
    keys=['general','special','chat'],
    labels=['邮件普检','邮件专检','会话普检'];
  if(!data.some(r=>r.total))return'<div class="empty">本周期暂无抽检记录；质检表录入后会自动更新。</div>';
  return`<div class="legend">${labels.map((n,i)=>`<span><i style="background:${colors[i]}"></i>${n}</span>`).join('')}<span>堆叠 = 当日抽检判定次数；悬停查看合格率，点击查看当日个人抽检</span></div><svg class="trend" viewBox="0 0 900 240" role="img" aria-label="每日抽检量">${gridLines(max)}${data.map((r,i)=>{
    const slot=Math.min(800/Math.max(data.length,1),48),width=slot,x=50+(800-data.length*slot)/2+i*slot;
    const tip=`${r.day}\n邮件普检：${r.general}\n邮件专检：${r.special}\n会话普检：${r.chat}\n抽检合计：${r.total}\n合格：${r.passed}\n合格率：${r.rate}`;
    if(!r.total)return`<g class="qa-bar" data-qc-day="${r.day}" data-tip="${esc(tip)}"><title>${esc(tip)}</title><rect x="${x}" y="188" width="${Math.max(3,width-5)}" height="2" fill="#e2e8f0" rx="1"/>${i%Math.max(1,Math.ceil(data.length/12))===0?`<text x="${x}" y="215" font-size="11" fill="#94a3b8" font-weight="500">${r.day.slice(5)}</text>`:''}</g>`;
    let acc=0;
    return`<g class="qa-bar" data-qc-day="${r.day}" data-tip="${esc(tip)}"><title>${esc(tip)}</title>${keys.map((key,j)=>{const h=r[key]/max*160,y=190-acc-h;acc+=h;return h?`<rect x="${x}" y="${y}" width="${Math.max(3,width-5)}" height="${h}" fill="${colors[j]}" rx="1"/>`:''}).join('')}<rect x="${x}" y="10" width="${width}" height="185" fill="transparent"/>${i%Math.max(1,Math.ceil(data.length/12))===0?`<text x="${x}" y="215" font-size="11" fill="#64748b" font-weight="500">${r.day.slice(5)}</text>`:''}</g>`;
  }).join('')}</svg><div class="chart-tooltip" hidden></div>`;
}

function teamBoard(c){
  const w=workloadMetrics(c.days,c.list),q=qaMetric(sampleRows(c));
  const teams=[...new Set(c.list.map(a=>a.team))];
  const zeroTeams=(w.paypal+w.sales)>0?teams.filter(t=>{const ww=workloadMetrics(c.days,c.list.filter(a=>a.team===t));return ww.paypal===0&&ww.sales===0}):[];
  const teamNote='点击团队可切换查看该组客服详情。'+(zeroTeams.length?` ${zeroTeams.join('、')} 在所选周期没有 PayPal／Salesmartly 记录，渠道底表当月未覆盖该组。`:'');
  const partialDays=Object.keys(V.workloadNotes||{}).filter(d=>V.workloadNotes[d].partial).sort();
  const partialTip=partialDays.length?`${partialDays.at(-1)} 为回邮系统实时数据，PayPal／Salesmartly 次日回填，当日总量与人均待三渠道齐全后计算。`:'';
  return cards([
    ['POD总工作量',fmt(w.total),`三渠道齐全 ${w.completeDays}/${c.days.length} 天`],
    ['回邮工单量',fmt(w.mail),'按实际角色名累计处理量'],
    ['人均工作量',metricCell(w.avg),'三渠道齐全日总量 ÷ 同期排班在岗人天'],
    ['质检合格率',q.rate,`合格 ${fmt(q.passed)} / 抽检 ${fmt(q.total)}`]
  ])+
  panel('团队总数据 · 每日工作量趋势','图表展示回邮、PayPal、Salesmartly三渠道堆叠总量；悬停查看每日明细，点击下钻个人。',trend(c.days,c.list))+
  panel('分团队数据',teamNote,table(['团队','回邮','PayPal','Salesmartly','总工作量','在岗人天','人均工作量','抽检量','质检合格率','操作'],teams.map(t=>{
    const aa=c.list.filter(a=>a.team===t),ww=workloadMetrics(c.days,aa),qq=qaMetric(sampleRows(c,aa));
    return`<tr data-team="${esc(t)}"><td><b>${esc(t)}</b></td><td>${fmt(ww.mail)}</td><td>${fmt(ww.paypal)}</td><td>${fmt(ww.sales)}</td><td><b>${fmt(ww.total)}</b></td><td>${ww.personDays}</td><td>${metricCell(ww.avg)}</td><td>${fmt(qq.total)}</td><td><span class="pill ${rateClass(qq.passed,qq.total)}">${qq.rate}</span></td><td><span class="pill primary">查看客服 →</span></td></tr>`;
  }).join('')))+
  panel('质检分类指标 · 邮件与会话','普检、专检与会话抽检独立统计。',table(['质检类型','抽检数量','合格数量','不合格数量','质检合格率'],[
    ['general','邮件普检'],['special','邮件专检'],['chat','会话普检（CHM通道1/通道2）']
  ].map(([type,name])=>{
    const qq=qaMetric(sampleRows(c).filter(r=>r.type===type));
    return`<tr><td><b>${name}</b></td><td>${fmt(qq.total)}</td><td>${fmt(qq.passed)}</td><td>${fmt(qq.failed)}</td><td><span class="pill ${rateClass(qq.passed,qq.total)}">${qq.rate}</span></td></tr>`;
  }).join('')))+
  panel('每日业务明细表',`人均工作量 = 当日总量 ÷ 排班在岗人数（神）；休、假不计入。${partialTip}`,table(['日期','回邮','PayPal','Salesmartly','总工作量','在岗人数','人均工作量','抽检量','质检合格率'],c.days.map(d=>{
    const day=iso(d.date),ww=dayMetrics(day,c.list),qq=qaMetric(sampleRows({...c,s:day,e:day})),partial=V.workloadNotes?.[day]?.partial;
    const partialLabel=partial&&!V.workloadNotes[day].missing?.includes('mail')?'渠道待回填':'回邮进行中';
    return`<tr data-day="${day}"><td>${day}${partial?` <span class="pill warning">${partialLabel}</span>`:''}</td><td>${fmt(ww.mail)}</td><td>${ww.missing.includes('paypal')?'—':fmt(ww.paypal)}</td><td>${ww.missing.includes('sales')?'—':fmt(ww.sales)}</td><td><b>${ww.total!==null?fmt(ww.total):'—'}</b></td><td>${ww.staff}</td><td>${metricCell(ww.avg)}</td><td>${fmt(qq.total)}</td><td>${qq.rate==='无'?'无':`<span class="pill ${rateClass(qq.passed,qq.total)}">${qq.rate}</span>`}</td></tr>`;
  }).join('')));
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
  const failedRows=myRows.filter(r=>r.failed>0).sort((x,y)=>y.replyDate.localeCompare(x.replyDate)||y.failed-x.failed);
  const myFail=failRows(c).filter(f=>f.agent===a.id).sort((x,y)=>y.replyDate.localeCompare(x.replyDate));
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
  const firstHalf=half>0?qaMetric(sampleRows({...c,e:iso(c.days[half-1].date)})):{total:0,passed:0};
  const secondHalf=c.days.length>half?qaMetric(sampleRows({...c,s:iso(c.days[half].date)})):{total:0,passed:0};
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
  cards([
    ['个人总工作量',fmt(w.total),`回邮 ${fmt(w.mail)} + PP ${fmt(w.paypal)} + SS ${fmt(w.sales)}`],
    ['人均工作量',metricCell(w.avg),'在岗日总工作量 ÷ 在岗天数'],
    ['质检合格率',q.rate,`合格 ${fmt(q.passed)} / 抽检 ${fmt(q.total)}`],
    ['抽检判定总量',fmt(q.total),'包含普检、专检、会话']
  ])+
  panel(`个人质检画像 · ${esc(a.name)}`,`基于本周期 ${myFail.length} 条不合格明细与抽检记录生成：问题结构、团队对比、典型问题与趋势。`,myFail.length?`<div class="insight-grid">${insights.map(x=>`<div class="insight ${x.tone}"><div class="ic">${x.icon}</div><div><h4>${x.title}</h4><p>${x.text}</p></div></div>`).join('')}</div>`:`<div class="insight-grid">${insights.map(x=>`<div class="insight ${x.tone}"><div class="ic">${x.icon}</div><div><h4>${x.title}</h4><p>${x.text}</p></div></div>`).join('')}</div>${V.failures?'':'<p class="hint" style="margin-top:10px">该月份未接入不合格明细表，仅展示抽检汇总。</p>'}`)+
  panel(`质检问题分类 · ${esc(a.name)}`,`按不合格明细的问题大类统计，并与团队整体结构对比；右侧为具体问题标签及条数。`,myFail.length?`<div class="cat-grid">${catBars(myCats,teamCats)}<div class="cat-side">${mySubs.slice(0,12).map(x=>`<span class="chip">${esc(x.name)} <b>${x.count}</b></span>`).join('')}</div></div>`:'<div class="empty">本周期没有不合格明细记录。</div>')+
  panel(`个人不合格明细 · ${esc(a.name)} (${esc(a.id)})`,`共 ${myFail.length} 条（按工单 ${myTickets} 单；KPI 判定 ${fmt(q.failed)} 条，同一工单多封回复或复议改判不重复计入${myPending?`；${myPending} 条待汇总`:''}），含工单/会话号、问题标签、质检备注与质检人；同一工单在普检、专检被指出不同问题的会分别列出。`,myFail.length?table(['日期','质检类型','工单/会话','问题分类','质检备注','质检人','复议'],myFail.map(f=>{
    const st=!f.needAppeal?'<span class="pill muted">—</span>':f.result==='复议成功'?'<span class="pill success">复议成功</span>':f.result==='特殊情况'?'<span class="pill primary">特殊情况</span>':f.result==='维持原判'?'<span class="pill warning">维持原判</span>':f.leaderVerdict==='不通过'?'<span class="pill danger">组长驳回</span>':'<span class="pill muted">复议中</span>';
    return`<tr><td>${esc(f.replyDate)}</td><td>${esc(typeLabels[f.type]||f.type)}</td><td>#${esc(f.ticket||'—')}</td><td><b>${esc(f.label)}</b></td><td class="wrap-note"><div class="note-clamp" title="${esc(f.note||'—')}">${esc(f.note||'—')}</div></td><td>${esc(f.reviewerName||f.reviewer||'—')}</td><td>${st}</td></tr>`;
  }).join(''),'wide-table'):'<div class="empty">本周期没有不合格明细，保持零缺陷 🎉</div>')+
  panel(`个人每日明细 · ${esc(a.name)} (${esc(a.id)})`,`入职：${esc(a.hireDate||'—')} · 新人保护期至：${esc(a.protectUntil||'—')} · 在岗显示为“神”，休息为“休”，请假为“假”`,table(['日期','排班状态','回邮','PayPal','Salesmartly','当日工作量','人均工作量','抽检量','质检合格率'],personalDays.map(r=>{
    return`<tr class="${r.isWork?'':'row-rest'}"><td>${r.day}</td><td><span class="pill ${r.isWork?'primary':r.code==='假'?'warning':'rest'}">${r.code}</span></td><td>${fmt(r.mail)}</td><td>${r.missing.includes('paypal')?'—':fmt(r.paypal)}</td><td>${r.missing.includes('sales')?'—':fmt(r.sales)}</td><td><b>${!r.isWork?'0':r.complete?fmt(r.total):`<span class="pill warning">回邮 ${fmt(r.mail)}</span>`}</b></td><td>${r.avgDisplay}</td><td>${fmt(r.qq.total)}</td><td>${r.qq.rate==='无'?'无':`<span class="pill ${rateClass(r.qq.passed,r.qq.total)}">${r.qq.rate}</span>`}</td></tr>`;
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
  const failCount=(V.failures||[]).filter(f=>f.replyDate>=c.s&&f.replyDate<=c.e).length;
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

  const failAll=(V.failures||[]).filter(f=>f.replyDate>=c.s&&f.replyDate<=c.e);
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
  panel('复议',`成功率 = 复议成功 ÷ 需复议总数（${needAll||0}）。`,
    needAll?`${appealNums}<details class="tree-details"><summary>按复核角色展开（${kpiRows.length} 人）</summary>${table(['角色','质检人','需复议','复议成功','特殊情况','维持原判','组长驳回','待判定','成功率'],appealRows)}</details>`:'<div class="empty">所选周期暂无复议记录。</div>')+
  panel('价值贡献','只登记已采纳的优化建议。',
    `<div class="qc-sug">${sugLine}<span>合计 <b>${adopted}</b> 条</span></div><details class="tree-details"><summary>展开已采纳建议明细（${adoptedRows.length} 条）</summary>${table(['登记时间','登记人','建议核心内容','答复 / 处理结果','涉及系统/插件','反馈类型','相关工单'],adoptedRows.map(s=>`<tr><td>${esc(dateKey(s.date)||s.date)}</td><td><b>${esc(s.author)}</b></td><td class="wrap-note"><div class="note-clamp" title="${esc(s.content||'—')}">${esc(s.content||'—')}</div></td><td class="wrap-note"><div class="note-clamp" title="${esc(s.reason||'—')}">${esc(s.reason||'—')}</div></td><td>${esc(s.system||'—')}</td><td>${esc(s.feedbackType||'—')}</td><td>${esc(s.ticket||'—')}</td></tr>`).join(''),'wide-table')}</details>`)+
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
  $('agentLabel').hidden=tab!=='agent';
  $('reviewerLabel').hidden=tab!=='qc';
  $('teamLabel').hidden=tab==='qc';
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));
  $('range').textContent=`统计周期：${c.s||'未选择'} — ${c.e||'未选择'} · ${tab==='qc'?'质检数据按抽检日期统计':'每日工作量按处理日期，质检数据按回复日期统计'}`;
  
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

document.querySelector('.time-switch').onclick=e=>{
  const b=e.target.closest('[data-mode]');
  if(b){
    $('mode').value=b.dataset.mode;
    tagFilter=null;
    periods();
  }
};
$('weekRule').onchange=periods;

document.querySelector('nav').onclick=e=>{
  const b=e.target.closest('[data-tab]');
  if(b){
    tab=b.dataset.tab;
    tagFilter=null;
    if(tab==='qc')$('team').value='all';
    render();
  }
};

$('mode').onchange=periods;
['period','team','agent','reviewer','start','end'].forEach(id=>$(id).onchange=()=>{
  tagFilter=null;
  render();
});

$('reset').onclick=()=>{
  $('mode').value='month';
  $('team').value='all';
  $('reviewer').value='all';
  tagFilter=null;
  periods();
};

$('content').onclick=e=>{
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

$('close').onclick=()=>$('detail').close();

document.addEventListener('pointerover',e=>{
  const el=e.target.closest('.day-bar,.qa-bar,.qc-bar');
  if(!el)return;
  const box=el.closest('.rev-card')||el.closest('.panel');
  const tip=box?.querySelector('.chart-tooltip');
  if(tip&&el.dataset.tip){
    tip.hidden=false;
    tip.textContent=el.dataset.tip;
  }
});

document.addEventListener('pointerout',e=>{
  if(e.target.closest('.day-bar,.qa-bar,.qc-bar')){
    document.querySelectorAll('.chart-tooltip').forEach(t=>t.hidden=true);
  }
});

function openQaDay(day){
  const c=scope(),revPick=$('reviewer')?.value||'all',revTeam={Antigone:'深圳3组',Heloise:'南昌组'}[revPick];
  const rows=(V.samples||[]).filter(r=>(r.qaDate||r.replyDate)===day&&c.ids.has(String(r.agent).toLowerCase())&&(!revTeam||r.team===revTeam));
  const list=revTeam?c.list.filter(a=>a.team===revTeam):c.list;
  $('detailTitle').textContent=day+' · 每日质检抽检明细';
  $('detailBody').innerHTML=table(['客服','团队','邮件普检','邮件专检','会话普检','抽检合计','合格','合格率'],list.map(a=>{
    const mine=rows.filter(r=>r.agent===a.id),
      g=qaMetric(mine.filter(r=>r.type==='general')),
      s=qaMetric(mine.filter(r=>r.type==='special')),
      ch=qaMetric(mine.filter(r=>r.type==='chat')),
      q=qaMetric(mine);
    return`<tr><td><b>${esc(a.name)}</b> <small>(${esc(a.id)})</small></td><td>${esc(a.team)}</td><td>${fmt(g.total)}</td><td>${fmt(s.total)}</td><td>${fmt(ch.total)}</td><td><b>${fmt(q.total)}</b></td><td>${fmt(q.passed)}</td><td>${q.rate==='无'?'无':`<span class="pill ${rateClass(q.passed,q.total)}">${q.rate}</span>`}</td></tr>`;
  }).join(''));
  $('detail').showModal();
}

document.addEventListener('click',e=>{
  const qa=e.target.closest('[data-qc-day]');
  if(qa){openQaDay(qa.dataset.qcDay);return;}
  const el=e.target.closest('[data-day]');
  if(!el)return;
  const day=el.dataset.day,c=scope();
  $('detailTitle').textContent=day+' · 每日人员明细';
  $('detailBody').innerHTML=table(['客服','团队','回邮','PayPal','Salesmartly','总工作量','排班在岗'],c.list.map(a=>{
    const m=dayMetrics(day,[a]);
    const code=V.schedule?.[day]?.[a.id]||'休';
    return`<tr><td><b>${esc(a.name)}</b> <small>(${esc(a.id)})</small></td><td>${esc(a.team)}</td><td>${fmt(m.mail)}</td><td>${fmt(m.paypal)}</td><td>${fmt(m.sales)}</td><td><b>${m.total!==null?fmt(m.total):'—'}</b></td><td><span class="pill ${code==='神'?'primary':code==='假'?'warning':'rest'}">${code}</span></td></tr>`;
  }).join(''));
  $('detail').showModal();
});

$('start').value='2026-11-01';
$('end').value='2026-11-30';
periods();
})();
