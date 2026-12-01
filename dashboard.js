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

// 质检员每日抽检量（按抽检日；邮件＝普检+专检，会话＝会话普检）
function revTrend(c,rows,revPick){
  const revs=[
    {id:'Antigone',name:'张婷',team:'深圳3组',mail:'#4361ee',chat:'#8b5cf6'},
    {id:'Heloise',name:'刘爱',team:'南昌组',mail:'#06b6d4',chat:'#f59e0b'}
  ].filter(r=>!revPick||revPick==='all'||revPick===r.id);
  const days=dayList(c.s,c.e);
  const agg=new Map();
  rows.forEach(r=>{
    const d=r.qaDate||r.replyDate,rev=revs.find(x=>x.team===r.team);
    if(!rev||!days.includes(d))return;
    const key=d+'|'+rev.id;
    const cur=agg.get(key)||{d,rev,mail:0,chat:0,passed:0,total:0,mailSeen:false,chatSeen:false};
    if(r.type==='chat'){cur.chat+=r.total;cur.chatSeen=true}else{cur.mail+=r.total;cur.mailSeen=true}
    cur.total+=r.total;cur.passed+=r.passed;
    agg.set(key,cur);
  });
  const max=Math.max(1,...[...agg.values()].map(x=>x.total));
  const slot=800/days.length,barW=Math.max(3,slot/revs.length-4);
  const legend=revs.map(r=>`<span><i style="background:${r.mail}"></i>${r.name}·邮件</span><span><i style="background:${r.chat}"></i>${r.name}·会话</span>`).join('');
  const bars=days.map((day,i)=>{
    const x0=50+i*slot;
    const g=revs.map((rev,j)=>{
      const a=agg.get(day+'|'+rev.id),x=x0+j*(barW+4);
      if(!a||!a.total)return`<rect x="${x}" y="188" width="${barW}" height="2" fill="#e2e8f0" rx="1"/>`;
      const hm=a.mail/max*160,hc=a.chat/max*160,rate=(a.passed/a.total*100).toFixed(2);
      const tip=`${day} ${rev.name}\n邮件抽检：${a.mailSeen?a.mail:'—'}\n会话抽检：${a.chatSeen?a.chat:'—'}\n当日合计：${a.total}\n合格率：${rate}%`;
      return`<g class="qc-bar" data-tip="${esc(tip)}"><title>${esc(tip)}</title>${hc?`<rect x="${x}" y="${190-hc}" width="${barW}" height="${hc}" fill="${rev.chat}" rx="1"/>`:''}${hm?`<rect x="${x}" y="${190-hm}" width="${barW}" height="${hm}" fill="${rev.mail}" rx="1"/>`:''}<rect x="${x}" y="10" width="${barW}" height="185" fill="transparent"/></g>`;
    }).join('');
    return`<g class="day-bar">${g}${i%Math.max(1,Math.ceil(days.length/12))===0?`<text x="${x0}" y="215" font-size="11" fill="#64748b" font-weight="500">${day.slice(5)}</text>`:''}</g>`;
  }).join('');
  return`<div class="legend">${legend}<span>柱高 = 当日抽检量；悬停查看邮件／会话拆分与合格率</span></div><svg class="trend" viewBox="0 0 900 240" role="img" aria-label="质检员每日抽检量">${gridLines(max)}${bars}</svg><div class="chart-tooltip" hidden></div>`;
}

// 单人迷你走势（卡片内用）：邮件在下、会话在上
function revSpark(c,rows,revId,mailColor,chatColor){
  const team={Antigone:'深圳3组',Heloise:'南昌组'}[revId];
  const days=dayList(c.s,c.e),agg=new Map();
  rows.filter(r=>r.team===team).forEach(r=>{
    const d=r.qaDate||r.replyDate;
    if(!days.includes(d))return;
    const cur=agg.get(d)||{mail:0,chat:0,total:0,passed:0};
    if(r.type==='chat')cur.chat+=r.total;else cur.mail+=r.total;
    cur.total+=r.total;cur.passed+=r.passed;agg.set(d,cur);
  });
  const max=Math.max(1,...[...agg.values()].map(x=>x.total));
  const W=460,H=104,slot=W/days.length,bw=Math.max(2,slot-1.6);
  const bars=days.map((day,i)=>{
    const a=agg.get(day),x=i*slot;
    if(!a||!a.total)return`<rect x="${x.toFixed(1)}" y="${H-2}" width="${bw.toFixed(1)}" height="2" fill="#e2e8f0" rx="1"/>`;
    const hc=a.chat/max*(H-6),hm=a.mail/max*(H-6);
    const tip=`${day}\n邮件 ${a.mail} · 会话 ${a.chat}\n合计 ${a.total} · 合格率 ${(a.passed/a.total*100).toFixed(2)}%`;
    return`<g class="qc-bar" data-tip="${esc(tip)}"><title>${esc(tip)}</title>${hc?`<rect x="${x.toFixed(1)}" y="${(H-hc).toFixed(1)}" width="${bw.toFixed(1)}" height="${hc.toFixed(1)}" fill="${chatColor}" rx="1"/>`:''}${hm?`<rect x="${x.toFixed(1)}" y="${(H-hc-hm).toFixed(1)}" width="${bw.toFixed(1)}" height="${hm.toFixed(1)}" fill="${mailColor}" rx="1"/>`:''}</g>`;
  }).join('');
  const ticks=[0,Math.floor((days.length-1)/2),days.length-1].filter((v,i,a)=>a.indexOf(v)===i);
  const labels=ticks.map(i=>`<text x="${(i*slot+slot/2).toFixed(1)}" y="${H+12}" text-anchor="middle" font-size="9" fill="#94a3b8">${days[i].slice(5)}</text>`).join('');
  return`<svg class="spark" viewBox="0 0 ${W} ${H+16}" role="img" aria-label="${revId} 每日抽检量"><line x1="0" y1="${H}" x2="${W}" y2="${H}" stroke="#e2e8f0"/>${bars}${labels}</svg><div class="chart-tooltip" hidden></div>`;
}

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
  return`<section class="panel"><h2>${title}</h2><p class="hint">${note}</p>${html}</section>`;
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
  panel(`个人不合格明细 · ${esc(a.name)} (${esc(a.id)})`,`共 ${myFail.length} 条，含工单/会话号、问题标签、质检备注与质检人；同一工单在普检、专检被指出不同问题的会分别列出。`,myFail.length?table(['日期','质检类型','工单/会话','问题分类','质检备注','质检人','复议'],myFail.map(f=>{
    const st=!f.needAppeal?'<span class="pill muted">—</span>':f.result==='复议成功'?'<span class="pill success">复议成功</span>':f.result==='特殊情况'?'<span class="pill primary">特殊情况</span>':f.result==='维持原判'?'<span class="pill warning">维持原判</span>':f.leaderVerdict==='不通过'?'<span class="pill danger">组长驳回</span>':'<span class="pill muted">复议中</span>';
    return`<tr><td>${esc(f.replyDate)}</td><td>${esc(typeLabels[f.type]||f.type)}</td><td>#${esc(f.ticket||'—')}</td><td><b>${esc(f.label)}</b></td><td class="wrap-note"><div class="note-clamp" title="${esc(f.note||'—')}">${esc(f.note||'—')}</div></td><td>${esc(f.reviewerName||f.reviewer||'—')}</td><td>${st}</td></tr>`;
  }).join(''),'wide-table'):'<div class="empty">本周期没有不合格明细，保持零缺陷 🎉</div>')+
  panel(`个人每日明细 · ${esc(a.name)} (${esc(a.id)})`,`入职：${esc(a.hireDate||'—')} · 新人保护期至：${esc(a.protectUntil||'—')} · 在岗显示为“神”，休息为“休”，请假为“假”`,table(['日期','排班状态','回邮','PayPal','Salesmartly','当日工作量','人均工作量','抽检量','质检合格率'],personalDays.map(r=>{
    return`<tr class="${r.isWork?'':'row-rest'}"><td>${r.day}</td><td><span class="pill ${r.isWork?'primary':r.code==='假'?'warning':'rest'}">${r.code}</span></td><td>${fmt(r.mail)}</td><td>${r.missing.includes('paypal')?'—':fmt(r.paypal)}</td><td>${r.missing.includes('sales')?'—':fmt(r.sales)}</td><td><b>${!r.isWork?'0':r.complete?fmt(r.total):`<span class="pill warning">回邮 ${fmt(r.mail)}</span>`}</b></td><td>${r.avgDisplay}</td><td>${fmt(r.qq.total)}</td><td>${r.qq.rate==='无'?'无':`<span class="pill ${rateClass(r.qq.passed,r.qq.total)}">${r.qq.rate}</span>`}</td></tr>`;
  }).join('')));
}

function reviewerBoard(c){
  const revPick=$('reviewer')?.value||'all';
  const revMeta={Antigone:{name:'张婷',team:'深圳3组'},Heloise:{name:'刘爱',team:'南昌组'}};
  const revTeam=revMeta[revPick]?.team;
  const scopeLabel=revPick==='all'?'全部质检人':revMeta[revPick].name;
  const samplesAll=sampleRows(c);
  const samples=revTeam?samplesAll.filter(r=>r.team===revTeam):samplesAll;
  const totInspected=samples.reduce((n,r)=>n+r.total,0);
  const totPassed=samples.reduce((n,r)=>n+r.passed,0);
  const overallRate=totInspected?(totPassed/totInspected*100).toFixed(2)+'%':'—';
  const typeTotals={general:0,special:0,chat:0};
  samples.forEach(r=>{typeTotals[r.type]=(typeTotals[r.type]||0)+r.total});

  const roles=V.appealsReviewerRoles||{};
  const podAppeals=(V.appeals||[]).filter(r=>roles[r.reviewer]);
  const inPeriod=podAppeals.filter(r=>!r.qcDate||(r.qcDate>=c.s&&r.qcDate<=c.e));
  const hasAppeals=inPeriod.length>0;
  const appealsFallback=c.s.startsWith('2026-11')||c.e.startsWith('2026-11');
  const appealsAll=hasAppeals?inPeriod:(appealsFallback?podAppeals:[]);
  const appeals=revPick==='all'?appealsAll:appealsAll.filter(r=>r.reviewer===revPick);
  const stageCount=k=>appeals.filter(r=>appealStage(r)===k).length;
  const appealsSuccess=stageCount('success');
  const appealsSpecial=stageCount('special');
  const appealsMaintain=stageCount('maintain');
  const appealsLeaderReject=stageCount('leaderRejected');
  const appealsPending=stageCount('pending')+stageCount('awaitLeader');
  const appealsPassed=appealsSuccess+appealsSpecial;
  const appealsFailed=appealsMaintain+appealsLeaderReject;
  const needAll=appealsAll.filter(r=>r.needAppeal!==false).length;
  const appealsRate=needAll?(appealsSuccess/needAll*100).toFixed(1)+'%':'—';

  const suggestions=(V.suggestions||[]).filter(s=>{const d=dateKey(s.date);return!d||(d>=c.s&&d<=c.e)});
  const podSuggestions=suggestions.filter(s=>s.author==='张婷'||s.author==='刘爱');
  const mySuggestions=revPick==='all'?podSuggestions:podSuggestions.filter(s=>s.author===revMeta[revPick].name);
  const adoptedRows=mySuggestions.filter(s=>s.status==='是');
  const adopted=adoptedRows.length;
  const hasSug=mySuggestions.length>0;
  const sugTotal=(V.suggestions||[]).length;

  const periodLabel=c.s.slice(0,7);
  const readLabel=(V.readAt||'').replace('T',' ').slice(0,16);
  const qcDays=[...new Set(samples.map(r=>r.qaDate||r.replyDate))].sort();
  const lastQc=qcDays.at(-1)||'';
  const coverage=!qcDays.length?'所选周期暂无抽检记录。':`已覆盖 ${qcDays.length} 个抽检日，最近一次抽检 ${lastQc}${lastQc<c.e?`；${lastQc} 之后源表暂无记录`:''}。`;
  const coverageExtra=lastQc?` 图表按抽检日统计，${lastQc} 的抽检已计入。`:'';
  const sourceNote=periodLabel==='2026-11'?' 11/30 深圳质检表已归档且无访问权限，当日只统计到南昌抽检。':'';

  const revDefs=[
    {id:'Antigone',name:'张婷',team:'深圳3组',module:'深圳3组 邮件/会话质检'},
    {id:'Heloise',name:'刘爱',team:'南昌组',module:'南昌组 邮件/会话质检'}
  ].filter(r=>revPick==='all'||revPick===r.id);
  const revRows=revDefs.map(rev=>{
    const sRows=podSuggestions.filter(s=>s.author===rev.name&&s.status==='是');
    return`<tr><td><b>${rev.id}</b></td><td><b>${rev.name}</b></td><td><b>${sRows.length} 条</b></td><td>${rev.module}</td></tr>`;
  }).join('');

  const kpiRows=Object.keys(roles).map(id=>{
    const rows=appealsAll.filter(r=>r.reviewer===id),role=roles[id];
    const need=rows.filter(r=>r.needAppeal!==false).length;
    const ok=rows.filter(r=>r.result==='复议成功').length;
    const sp=rows.filter(r=>r.result==='特殊情况').length;
    const mt=rows.filter(r=>r.result==='维持原判').length;
    const lr=rows.filter(r=>r.leaderVerdict==='不通过').length;
    const pd=rows.filter(r=>['pending','awaitLeader'].includes(appealStage(r))).length;
    const pass=ok+sp,fail=mt+lr;
    const rate=needAll?(ok/needAll*100).toFixed(1)+'%':'—';
    return{id,role,name:reviewerName(id),need,ok,sp,mt,lr,pd,pass,fail,rate};
  }).filter(x=>revPick==='all'||x.id===revPick)
    .sort((a,b)=>(a.role==='质检员'?0:1)-(b.role==='质检员'?0:1)||b.need-a.need);
  const kpiTableRows=appeals.length?kpiRows.map(x=>`<tr><td><span class="role-tag ${x.role==='质检员'?'qa':'backup'}">${x.role}</span></td><td><b>${esc(x.name)}</b> <small style="color:#94a3b8">(${esc(x.id)})</small></td><td>${x.need}</td><td>${x.ok}</td><td>${x.sp}</td><td>${x.mt}</td><td>${x.lr}</td><td>${x.pd}</td><td><span class="pill ${x.pass?'success':'muted'}">${x.pass}</span></td><td><span class="pill ${x.fail?'danger':'muted'}">${x.fail}</span></td><td><span class="pill ${x.ok?'success':'muted'}">${x.ok} / ${needAll} · ${x.rate}</span></td></tr>`).join(''):'<tr><td colspan="11" class="empty">复议台账覆盖 2026-11，所选周期无记录</td></tr>';

  // ---- 问题结构：一类 → 二类 → 三类 ----
  const failList=failRows(c).filter(f=>revPick==='all'||f.reviewer===revPick);
  const tree=qcTree(failList);
  const cat1=tree.map(x=>({name:x.name,count:x.total,color:CAT1_COLOR[x.name]}));
  const topSubs=tree.flatMap(x=>x.items.map(i=>({...i,cat1:x.name,color:CAT1_COLOR[x.name]}))).sort((a,b)=>b.total-a.total).slice(0,10);
  const treeRows=tree.map(x=>{
    const head=`<tr class="tree-l1"><td><span class="tree-dot" style="background:${CAT1_COLOR[x.name]}"></span><b>${esc(x.name)}</b></td><td>${x.items.length} 个问题项</td><td>—</td><td><b>${x.total}</b></td><td>${pct(x.total,failList.length).toFixed(1)}%</td></tr>`;
    const subs=x.items.map(i=>`<tr class="tree-l2"><td>└ ${esc(x.name)}</td><td><b>${esc(i.name)}</b></td><td>${i.types.general||0} / ${i.types.special||0} / ${i.types.chat||0}</td><td>${i.total}</td><td>${pct(i.total,failList.length).toFixed(1)}%</td></tr>`).join('');
    return head+subs;
  }).join('');
  const catLegend=cat1.map(x=>`<div class="cat-leg"><span class="tree-dot" style="background:${x.color}"></span><b>${esc(x.name)}</b><span>${x.count} 条 · ${pct(x.count,failList.length).toFixed(1)}%</span></div>`).join('');

  // ---- 质检员每日抽检量（按抽检日） ----
  const regRows=(V.reviewerDaily||[]).filter(r=>r.date>=c.s&&r.date<=c.e&&(revPick==='all'||r.reviewer===revPick)).map(r=>{
    const rate=r.inspected?(r.passed/r.inspected*100).toFixed(2)+'%':'—';
    return`<tr><td>${r.date}</td><td><b>${r.name}</b></td><td>${fmt(r.inspected)}</td><td><span class="pill ${rateClass(r.passed,r.inspected)}">${rate}</span></td></tr>`;
  }).join('');

// ---- 总—分：两位质检员的抽检、复议与贡献 ----
  const revStats=revDefs.map((rev,i)=>{
    const rs=samples.filter(r=>r.team===rev.team);
    const inspected=rs.reduce((n,r)=>n+r.total,0),passed=rs.reduce((n,r)=>n+r.passed,0);
    const mail=rs.filter(r=>r.type!=='chat').reduce((n,r)=>n+r.total,0);
    const chat=rs.filter(r=>r.type==='chat').reduce((n,r)=>n+r.total,0);
    const ap=appealsAll.filter(r=>r.reviewer===rev.id);
    const need=ap.filter(r=>r.needAppeal!==false).length;
    const ok=ap.filter(r=>r.result==='复议成功').length;
    const sp=ap.filter(r=>r.result==='特殊情况').length;
    const mt=ap.filter(r=>r.result==='维持原判').length;
    const lr=ap.filter(r=>r.leaderVerdict==='不通过').length;
    const pd=ap.filter(r=>['pending','awaitLeader'].includes(appealStage(r))).length;
    const sug=podSuggestions.filter(s=>s.author===rev.name&&s.status==='是').length;
    const fl=failList.filter(f=>f.reviewer===rev.id);
    return{...rev,idx:i,inspected,passed,mail,chat,need,ok,sp,mt,lr,pd,pass:ok+sp,fail:mt+lr,
      rate:inspected?(passed/inspected*100).toFixed(2)+'%':'—',
      arate:needAll?(ok/needAll*100).toFixed(1)+'%':'—',sug,fl,
      cats:catCounts(fl).slice(0,3)};
  });

  const stackHtml=(segs,total)=>{
    const sum=total||segs.reduce((n,s)=>n+s.n,0)||1;
    return`<div class="stack">${segs.filter(s=>s.n).map(s=>`<i style="width:${(s.n/sum*100).toFixed(2)}%;background:${s.c}" title="${esc(s.label)} ${s.n}"></i>`).join('')}</div>
    <div class="stack-legend">${segs.map(s=>`<span><i style="background:${s.c}"></i>${esc(s.label)} <b>${s.n}</b></span>`).join('')}</div>`;
  };

  const totalStrip=`<div class="rev-total">${[
    ['总抽检',fmt(totInspected)],['总合格',fmt(totPassed)],['总不合格',fmt(totInspected-totPassed)],
    ['总合格率',overallRate],['复议成功',`${appealsSuccess}/${needAll||0}`],['已采纳建议',adopted]
  ].map(([k,v])=>`<div class="rev-total-item"><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;

  const revCards=revStats.map(r=>{
    const tone=rateClass(r.passed,r.inspected);
    const mailColor=r.idx===0?'#4361ee':'#06b6d4',chatColor=r.idx===0?'#8b5cf6':'#f59e0b';
    return`<article class="rev-card rev-${r.idx+1}">
      <div class="rev-head"><div><span class="rev-name">${esc(r.name)}</span><span class="rev-sub">${esc(r.team)} · 质检员</span></div><span class="rev-id">${esc(r.id)}</span></div>
      <div class="rev-rate ${tone}">${r.rate}</div>
      <div class="rev-meta">抽检 <b>${fmt(r.inspected)}</b> · 合格 <b>${fmt(r.passed)}</b> · 不合格 <b>${fmt(r.inspected-r.passed)}</b></div>
      <div class="rev-kpis">
        <div class="rev-kpi"><span>邮件抽检</span><b>${fmt(r.mail)}</b></div>
        <div class="rev-kpi"><span>会话抽检</span><b>${fmt(r.chat)}</b></div>
        <div class="rev-kpi"><span>复议成功</span><b>${r.ok}/${needAll||0}</b></div>
      </div>
      <div class="rev-chart">${revSpark(c,samples,r.id,mailColor,chatColor)}</div>
      <div class="rev-foot"><span>复议成功率 <b>${r.arate}</b></span><span>已采纳建议 <b>${r.sug}</b></span><span>明细表不合格 <b>${r.fl.length}</b></span></div>
      <div class="rev-tags">${r.cats.length?r.cats.map(x=>`<span class="chip">${esc(x.name)} <b>${x.count}</b></span>`).join(''):'<span class="hint">本周期无不合格记录</span>'}</div>
    </article>`;
  }).join('');

  const revProbs=revStats.map(r=>{
    const tree=qcTree(r.fl);
    const cat1r=tree.map(x=>({name:x.name,total:x.total,color:CAT1_COLOR[x.name]}));
    const subs=tree.flatMap(x=>x.items).sort((a,b)=>b.total-a.total).slice(0,5);
    return`<div class="rev-prob">
      <div class="rev-prob-head"><b>${esc(r.name)}</b><span>${r.fl.length} 条不合格</span></div>
      ${cat1r.length?hbars(cat1r,r.fl.length,x=>x.color):'<div class="hint">本周期无不合格记录</div>'}
      <div class="rev-tags">${subs.map(s=>`<span class="chip">${esc(s.name)} <b>${s.total}</b></span>`).join('')}</div>
    </div>`;
  }).join('');

  const appealSegs=[
    {label:'复议成功',n:appealsSuccess,c:'#059669'},
    {label:'特殊情况',n:appealsSpecial,c:'#0ea5e9'},
    {label:'维持原判',n:appealsMaintain,c:'#f59e0b'},
    {label:'组长驳回',n:appealsLeaderReject,c:'#dc2626'},
    {label:'待判定',n:appealsPending,c:'#94a3b8'}
  ];
  const appealCards=revStats.map(r=>{
    const segs=[
      {label:'复议成功',n:r.ok,c:'#059669'},{label:'特殊情况',n:r.sp,c:'#0ea5e9'},
      {label:'维持原判',n:r.mt,c:'#f59e0b'},{label:'组长驳回',n:r.lr,c:'#dc2626'},{label:'待判定',n:r.pd,c:'#94a3b8'}
    ];
    return`<div class="ap-card">
      <div class="ap-head"><b>${esc(r.name)}</b><span class="pill ${r.ok?'success':'muted'}">${r.ok} / ${needAll||0} · ${r.arate}</span></div>
      <div class="ap-meta">需复议 ${r.need} · 最终通过 ${r.pass} · 最终不通过 ${r.fail} · 待判定 ${r.pd}</div>
      ${stackHtml(segs,r.need)}
    </div>`;
  }).join('');

  const backupRows=kpiRows.filter(x=>x.role!=='质检员');
  const backupHtml=backupRows.length?`<details class="backup-details"><summary>后备管理复议复核（${backupRows.length} 人，点击展开）</summary><div class="bk-list">${backupRows.map(x=>`<div class="bk-row"><b>${esc(x.name)}</b><span>需复议 ${x.need}</span><span>成功 ${x.ok}</span><span>最终通过 ${x.pass}</span><span>成功率 ${x.rate}</span></div>`).join('')}</div></details>`:'';

  const sugCards=revStats.map(r=>{
    const written=podSuggestions.filter(s=>s.author===r.name).length;
    return`<div class="sug-card">
      <div class="sug-head"><b>${esc(r.name)}</b><span class="pill ${r.sug?'success':'muted'}">${r.sug} 条已采纳</span></div>
      <div class="sug-meta">负责 ${esc(r.team)} 邮件/会话质检 · 共填写 ${written} 条 · 仅统计已采纳</div>
    </div>`;
  }).join('');

  return cards([
    [`${periodLabel} 质检合格率`,overallRate,`${scopeLabel} · 合格 ${fmt(totPassed)} / 抽检 ${fmt(totInspected)}`],
    [revPick==='all'?'团队复议总量':`${scopeLabel} 复议量`,hasAppeals?appeals.length+' 条':'—',hasAppeals?`需复议（是）${needAll} · 最终通过 ${appealsPassed} · 最终不通过 ${appealsFailed} · 待判定 ${appealsPending}；成功率 ${appealsRate}`:'复议台账仅覆盖 11 月'],
    ['质检优化建议（已采纳）',hasSug?`${adopted} 条`:'—',hasSug?`${scopeLabel} · 共填写 ${mySuggestions.length} 条 · 仅统计已采纳`:'建议台账仅覆盖 11 月'],
    [`${periodLabel} 抽检总量`,fmt(totInspected),`普检 ${fmt(typeTotals.general)} · 专检 ${fmt(typeTotals.special)} · 会话 ${fmt(typeTotals.chat)}`]
  ])+
  panel(`${periodLabel} 总体 · 每日抽检量与合格率`,`${scopeLabel}；${coverage}${coverageExtra}${sourceNote} 柱高＝当日抽检量（按抽检日堆叠），悬停查看结构与合格率，点击查看当日个人抽检。`,qaTrend(c,samples))+
  panel(`${periodLabel} 质检员对比 · 总—分`,!totInspected?'本周期暂无抽检记录，质检表录入后这里会显示团队总量与两位质检员的对比卡片。':revPick==='all'?'上方是团队总量，下方两张卡分别是张婷、刘爱：负责组的抽检量、合格率、邮件/会话构成、每日走势，以及个人复议与建议贡献。抽检量按负责组统计，不合格明细按质检人归属，两者口径不同。':'当前只显示所选质检员。',totInspected?totalStrip+`<div class="split-grid">${revCards}</div>`+
    `<details class="reg-details"><summary>金山「质检报数」交叉核对（仅 3 天有登记）</summary>${regRows?table(['抽检日','质检员','报数登记量','登记合格率'],regRows):'<div class="empty">该周期没有报数记录</div>'}<p class="hint" style="margin:10px 0 0">报数为质检员自行登记的总量，与明细表口径略有差异，仅作核对参考。</p></details>`:'<div class="empty">本周期暂无抽检记录；质检表录入后会自动生成两位质检员的对比数据。</div>')+
  panel(`${periodLabel} 问题结构 · 总—分`,failList.length?(()=>{const byRev=revDefs.map(r=>[r.name,failList.filter(f=>f.reviewer===r.id).length]);const other=failList.length-byRev.reduce((n,x)=>n+x[1],0);const failedTotal=totInspected-totPassed;return`${scopeLabel} 判定不合格共 ${failList.length} 条：${byRev.map(([n,c])=>`${n} ${c} 条`).join('、')}${other>0?`、后备管理 ${other} 条`:''}；合格率表按客服汇总不合格 ${fmt(failedTotal)} 条，两表登记口径略有差异。一类＝问题大类，二类＝具体问题，三类＝抽检类型（普检 / 专检 / 会话）。`})():'所选周期没有不合格明细（该月份未接入明细表）。',failList.length?`<div class="qc-split"><div class="qc-donut">${donut(cat1,failList.length)}<div class="cat-legend">${catLegend}</div></div><div class="qc-top"><h4>二类问题 TOP 10（总体）</h4>${hbars(topSubs,failList.length,r=>r.color)}</div></div><div class="split-grid">${revProbs}</div><details class="tree-details"><summary>展开 一类 → 二类 → 三类 完整明细</summary>${table(['一类（问题大类）','二类（具体问题）','三类（普检 / 专检 / 会话）','条数','占比'],treeRows,'tree-table')}</details>`:'<div class="empty">暂无不合格明细数据。</div>')+
  panel('复议 · 总—分',`复议成功率 = 个人复议成功数 ÷ 全部需复议总数（${needAll||0} 条，不随筛选变化）；特殊情况计入分母、不计入分子；组长不通过不进入质检判定，未判定案件单列。数据源：深圳／南昌 11 月不合格明细表，快照 ${V.appealsMeta?.snapshot||readLabel}。`,needAll?`<div class="ap-total"><div class="ap-total-head"><span>团队合计</span><b>${appealsSuccess} / ${needAll} · ${appealsRate}</b></div>${stackHtml(appealSegs,needAll)}</div><div class="split-grid">${appealCards}</div>${backupHtml}`:'<div class="empty">所选周期暂无复议记录（复议台账覆盖 2026-11）。</div>')+
  panel('价值贡献 · 总—分','价值贡献与复议 KPI 分开考核；只登记已采纳（状态=是）的优化建议，未采纳的不计入。',`<div class="split-grid">${sugCards}</div><details class="tree-details"><summary>展开已采纳建议明细（${adoptedRows.length} 条）</summary>${table(['登记时间','登记人','建议核心内容','答复 / 处理结果','涉及系统/插件','反馈类型','相关工单'],adoptedRows.map(s=>`<tr><td>${esc(dateKey(s.date)||s.date)}</td><td><b>${esc(s.author)}</b></td><td class="wrap-note"><div class="note-clamp" title="${esc(s.content||'—')}">${esc(s.content||'—')}</div></td><td class="wrap-note"><div class="note-clamp" title="${esc(s.reason||'—')}">${esc(s.reason||'—')}</div></td><td>${esc(s.system||'—')}</td><td>${esc(s.feedbackType||'—')}</td><td>${esc(s.ticket||'—')}</td></tr>`).join(''),'wide-table')}</details>`)+
  panel(`复议明细 · ${hasAppeals?periodLabel+' 共 '+appeals.length+' 条':appealsFallback?'11 月 POD 共 '+appeals.length+' 条':'所选周期无记录'}（点击展开）`,`仅列 POD 业务复议（2 名质检员＋4 名后备管理）；普货复核人已排除。${hasAppeals?'':appealsFallback?'当前周期无记录，展示 11 月 POD 全量。':'复议台账覆盖 2026-11，所选周期无记录。'}`, `<details class="appeal-details"><summary>展开查看逐条复议记录与判定依据</summary>${table(['复核角色','地区','子表','工单/会话','客服','质检日期','质检人','不合格类型','组长判定','最终判定','复议结果（质检填）','客服复议理由','组长驳回理由','质检答复'],appeals.slice().sort((x,y)=>(roles[x.reviewer]==='质检员'?0:1)-(roles[y.reviewer]==='质检员'?0:1)||(y.qcDate||'').localeCompare(x.qcDate||'')).map(r=>{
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
