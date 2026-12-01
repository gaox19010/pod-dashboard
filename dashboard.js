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
  return `<div class="legend">${labels.map((n,i)=>`<span><i style="background:${colors[i]}"></i>${n}</span>`).join('')}<span>三渠道堆叠 = 每日总工作量；悬停查看数值，点击下钻</span></div><svg class="trend" viewBox="0 0 900 240" role="img" aria-label="每日三渠道工作量">${rows.map((r,i)=>{const width=800/Math.max(rows.length,1),x=50+i*width;let acc=0;const tip=`${r.day}\n回邮：${r.missing.includes('mail')?'—':r.mail}\nPayPal：${r.missing.includes('paypal')?'—':r.paypal}\nSalesmartly：${r.missing.includes('sales')?'—':r.sales}\n总工作量：${r.total??'—'}\n排班在岗：${r.staff}\n人均工作量：${r.avg?.toFixed(2)??'—'}`;return`<g class="day-bar" tabindex="0" data-day="${r.day}" data-tip="${esc(tip)}"><title>${esc(tip)}</title>${keys.map((key,j)=>{const h=r[key]/max*160,y=190-acc-h;acc+=h;return`<rect x="${x}" y="${y}" width="${Math.max(3,width-5)}" height="${h}" fill="${colors[j]}" rx="1"/>`}).join('')}<rect x="${x}" y="10" width="${width}" height="185" fill="transparent"/>${i%Math.max(1,Math.ceil(rows.length/12))===0?`<text x="${x}" y="215" font-size="11" fill="#64748b" font-weight="500">${r.day.slice(5)}</text>`:''}</g>`}).join('')}</svg><div class="chart-tooltip" hidden></div>`;
}

function qaTrend(c){
  const days=[];
  for(let t=new Date(c.s+'T00:00:00'),end=new Date(c.e+'T00:00:00');t<=end;t.setDate(t.getDate()+1)){
    days.push({date:`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`});
  }
  const rows=days.map(d=>{
    const day=iso(d.date),list=sampleRows({...c,s:day,e:day}),
      g=qaMetric(list.filter(r=>r.type==='general')),
      s=qaMetric(list.filter(r=>r.type==='special')),
      ch=qaMetric(list.filter(r=>r.type==='chat')),
      q=qaMetric(list);
    return{day,general:g.total,special:s.total,chat:ch.total,total:q.total,passed:q.passed,rate:q.rate};
  });
  const max=Math.max(1,...rows.map(r=>r.total)),
    colors=['#4361ee','#06b6d4','#8b5cf6'],
    keys=['general','special','chat'],
    labels=['邮件普检','邮件专检','会话普检'];
  return`<div class="legend">${labels.map((n,i)=>`<span><i style="background:${colors[i]}"></i>${n}</span>`).join('')}<span>堆叠 = 当日抽检判定次数；悬停查看合格率，点击查看当日个人抽检</span></div><svg class="trend" viewBox="0 0 900 240" role="img" aria-label="每日抽检量">${rows.map((r,i)=>{
    const width=800/Math.max(rows.length,1),x=50+i*width;
    const tip=`${r.day}\n邮件普检：${r.general}\n邮件专检：${r.special}\n会话普检：${r.chat}\n抽检合计：${r.total}\n合格：${r.passed}\n合格率：${r.rate}`;
    if(!r.total)return`<g class="qa-bar" data-qc-day="${r.day}" data-tip="${esc(tip)}"><title>${esc(tip)}</title><rect x="${x}" y="188" width="${Math.max(3,width-5)}" height="2" fill="#e2e8f0" rx="1"/>${i%Math.max(1,Math.ceil(rows.length/12))===0?`<text x="${x}" y="215" font-size="11" fill="#94a3b8" font-weight="500">${r.day.slice(5)}</text>`:''}</g>`;
    let acc=0;
    return`<g class="qa-bar" data-qc-day="${r.day}" data-tip="${esc(tip)}"><title>${esc(tip)}</title>${keys.map((key,j)=>{const h=r[key]/max*160,y=190-acc-h;acc+=h;return h?`<rect x="${x}" y="${y}" width="${Math.max(3,width-5)}" height="${h}" fill="${colors[j]}" rx="1"/>`:''}).join('')}<rect x="${x}" y="10" width="${width}" height="185" fill="transparent"/>${i%Math.max(1,Math.ceil(rows.length/12))===0?`<text x="${x}" y="215" font-size="11" fill="#64748b" font-weight="500">${r.day.slice(5)}</text>`:''}</g>`;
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
  const samples=sampleRows(c);
  const totInspected=samples.reduce((n,r)=>n+r.total,0);
  const totPassed=samples.reduce((n,r)=>n+r.passed,0);
  const totFailed=totInspected-totPassed;
  const overallRate=totInspected?(totPassed/totInspected*100).toFixed(2)+'%':'—';
  const typeTotals={general:0,special:0,chat:0};
  samples.forEach(r=>{typeTotals[r.type]=(typeTotals[r.type]||0)+r.total});

  const roles=V.appealsReviewerRoles||{};
  const podAppeals=(V.appeals||[]).filter(r=>roles[r.reviewer]);
  const inPeriod=podAppeals.filter(r=>!r.qcDate||(r.qcDate>=c.s&&r.qcDate<=c.e));
  const hasAppeals=inPeriod.length>0;
  const appealsFallback=c.s.startsWith('2026-11')||c.e.startsWith('2026-11');
  const appeals=hasAppeals?inPeriod:(appealsFallback?podAppeals:[]);
  const qaAppeals=appeals.filter(r=>roles[r.reviewer]==='质检员');
  const backupAppeals=appeals.filter(r=>roles[r.reviewer]==='后备管理');
  const stageCount=k=>appeals.filter(r=>appealStage(r)===k).length;
  const appealsSuccess=stageCount('success');
  const appealsSpecial=stageCount('special');
  const appealsMaintain=stageCount('maintain');
  const appealsLeaderReject=stageCount('leaderRejected');
  const appealsPending=stageCount('pending')+stageCount('awaitLeader');
  const appealsPassed=appealsSuccess+appealsSpecial;
  const appealsFailed=appealsMaintain+appealsLeaderReject;
  const needAppeals=appeals.filter(r=>r.needAppeal!==false);
  const needAll=needAppeals.length;
  const appealsRate=needAll?(appealsSuccess/needAll*100).toFixed(1)+'%':'—';

  const suggestions=(V.suggestions||[]).filter(s=>{const d=dateKey(s.date);return!d||(d>=c.s&&d<=c.e)});
  const podSuggestions=suggestions.filter(s=>s.author==='张婷'||s.author==='刘爱');
  const sugTotal=(V.suggestions||[]).length;
  const sugStats=V.suggestionsStats?.pod_reviewers||{};
  const adopted=(sugStats['张婷']?.adopted||0)+(sugStats['刘爱']?.adopted||0);
  const hasSug=suggestions.length>0;

  const periodLabel=c.s.slice(0,7);
  const readLabel=(V.readAt||'').replace('T',' ').slice(0,16);
  const sampleDays=[...new Set(samples.map(r=>r.replyDate))].sort();
  const lastSample=sampleDays.at(-1)||'';
  const coverage=!sampleDays.length?'所选周期暂无抽检记录。':`已覆盖 ${sampleDays.length} 个有抽检记录的日期${lastSample<c.e?`；源表抽检记录截至 ${lastSample}，之后日期暂无记录`:''}。`;
  const coverageExtra=c.s.startsWith('2026-11')&&lastSample?' 11/29 源表无抽检记录；11/30 当日数据尚未回填，故图表末两日为空白占位。':'';

  const revDefs=[
    {id:'Antigone',name:'张婷',team:'深圳3组',module:'深圳3组 邮件/会话质检'},
    {id:'Heloise',name:'刘爱',team:'南昌组',module:'南昌组 邮件/会话质检'}
  ];
  const revRows=revDefs.map(rev=>{
    const sRows=podSuggestions.filter(s=>s.author===rev.name&&s.status==='是');
    return`<tr><td><b>${rev.id}</b></td><td><b>${rev.name}</b></td><td><b>${sRows.length} 条</b></td><td>${rev.module}</td></tr>`;
  }).join('');

  const kpiRows=Object.keys(roles).map(id=>{
    const rows=appeals.filter(r=>r.reviewer===id),role=roles[id];
    const need=rows.filter(r=>r.needAppeal!==false).length;
    const ok=rows.filter(r=>r.result==='复议成功').length;
    const sp=rows.filter(r=>r.result==='特殊情况').length;
    const mt=rows.filter(r=>r.result==='维持原判').length;
    const lr=rows.filter(r=>r.leaderVerdict==='不通过').length;
    const pd=rows.filter(r=>['pending','awaitLeader'].includes(appealStage(r))).length;
    const pass=ok+sp,fail=mt+lr;
    const rate=needAll?(ok/needAll*100).toFixed(1)+'%':'—';
    return{id,role,name:reviewerName(id),need,ok,sp,mt,lr,pd,pass,fail,rate};
  }).sort((a,b)=>(a.role==='质检员'?0:1)-(b.role==='质检员'?0:1)||b.need-a.need);
  const kpiTableRows=appeals.length?kpiRows.map(x=>`<tr><td><span class="role-tag ${x.role==='质检员'?'qa':'backup'}">${x.role}</span></td><td><b>${esc(x.name)}</b> <small style="color:#94a3b8">(${esc(x.id)})</small></td><td>${x.need}</td><td>${x.ok}</td><td>${x.sp}</td><td>${x.mt}</td><td>${x.lr}</td><td>${x.pd}</td><td><span class="pill ${x.pass?'success':'muted'}">${x.pass}</span></td><td><span class="pill ${x.fail?'danger':'muted'}">${x.fail}</span></td><td><span class="pill ${x.ok?'success':'muted'}">${x.ok} / ${needAll} · ${x.rate}</span></td></tr>`).join(''):'<tr><td colspan="11" class="empty">复议台账覆盖 2026-11，所选周期无记录</td></tr>';

  const failList=failRows(c);
  const failCats=catCounts(failList);
  const failEmail=failList.filter(f=>f.type!=='chat'),failChat=failList.filter(f=>f.type==='chat');
  const failCatRows=failCats.map(x=>{
    const e=failEmail.filter(f=>(f.category||'未分类')===x.name).length,ch=failChat.filter(f=>(f.category||'未分类')===x.name).length;
    return`<tr><td><b>${esc(x.name)}</b></td><td>${e}</td><td>${ch}</td><td><b>${x.count}</b></td><td>${pct(x.count,failList.length).toFixed(1)}%</td></tr>`;
  }).join('');
  // 质检员每日抽检量：按「抽检日」把明细表的抽检量拆成邮件（普检+专检）与会话
  const revTeams=[{id:'Antigone',name:'张婷',team:'深圳3组'},{id:'Heloise',name:'刘爱',team:'南昌组'}];
  const byDayRev=new Map();
  samples.forEach(r=>{
    const d=r.qaDate||r.replyDate;
    if(!d||d<c.s||d>c.e)return;
    const rev=revTeams.find(t=>t.team===r.team);
    if(!rev)return;
    const key=d+'|'+rev.id;
    const cur=byDayRev.get(key)||{date:d,rev,mail:0,chat:0,total:0,passed:0,mailSeen:false,chatSeen:false};
    if(r.type==='chat'){cur.chat+=r.total;cur.chatSeen=true;}else{cur.mail+=r.total;cur.mailSeen=true;}
    cur.total+=r.total;
    cur.passed+=r.passed;
    byDayRev.set(key,cur);
  });
  const rdList=[...byDayRev.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.rev.id.localeCompare(b.rev.id));
  const rdRows=rdList.map(x=>{
    const reg=(V.reviewerDaily||[]).find(r=>r.date===x.date&&r.reviewer===x.rev.id);
    const rate=x.total?(x.passed/x.total*100).toFixed(2)+'%':'—';
    return`<tr><td>${x.date}</td><td><b>${x.rev.name}</b></td><td>${x.mailSeen?fmt(x.mail):'—'}</td><td>${x.chatSeen?fmt(x.chat):'—'}</td><td><b>${fmt(x.total)}</b></td><td><span class="pill ${rateClass(x.passed,x.total)}">${rate}</span></td><td>${reg?fmt(reg.inspected):'—'}</td></tr>`;
  }).join('');
  const adoptedRows=podSuggestions.filter(s=>s.status==='是');

  return cards([
    [`${periodLabel} 质检合格率`,overallRate,`合格 ${fmt(totPassed)} / 抽检 ${fmt(totInspected)} · 仅 POD`],
    ['团队复议总量',hasAppeals?appeals.length+' 条':'—',hasAppeals?`需复议（是）${needAppeals.length} · 最终通过 ${appealsPassed} · 最终不通过 ${appealsFailed} · 待判定 ${appealsPending}；成功率 ${appealsRate}`:'复议台账仅覆盖 11 月'],
    ['质检优化建议',hasSug?`${adopted} 条已采纳`:'—',hasSug?`张婷 ${sugStats['张婷']?.adopted||0} · 刘爱 ${sugStats['刘爱']?.adopted||0} · 仅统计已采纳`:'建议台账仅覆盖 11 月'],
    [`${periodLabel} 抽检总量`,fmt(totInspected),`普检 ${fmt(typeTotals.general)} · 专检 ${fmt(typeTotals.special)} · 会话 ${fmt(typeTotals.chat)}`]
  ])+
  panel(`${periodLabel} 每日抽检量与合格率`,coverage+coverageExtra+' 悬停查看当日抽检结构与合格率，点击查看当日个人抽检明细。',qaTrend(c))+
  panel(`${periodLabel} 质检问题分类分布`,failList.length?`基于 ${failList.length} 条不合格明细按问题大类统计，区分邮件抽检与会话抽检；下方标签为具体问题及条数。`:'所选周期没有不合格明细（该月份未接入明细表）。',failList.length?table(['问题大类','邮件抽检不合格','会话抽检不合格','合计','占比'],failCatRows)+`<div class="cat-side" style="margin-top:12px">${catCounts(failList,'label').slice(0,14).map(x=>`<span class="chip">${esc(x.name)} <b>${x.count}</b></span>`).join('')}</div>`:'<div class="empty">暂无不合格明细数据。</div>')+
  panel(`${periodLabel} 质检员每日抽检量 · 邮件 / 会话拆分`,'按抽检日统计：邮件抽检＝普检＋专检，会话抽检＝会话抽检；“—”表示源表当日没有该类型记录（会话抽检表按城市分区段，深圳仅覆盖 11/01–11/15、南昌仅 11/16–11/29）。最后一列「报数登记」为金山「质检报数」独立登记的当日总量，仅 3 天有值，用于交叉核对（两表统计口径略有差异）。',rdRows?table(['抽检日','质检员','邮件抽检','会话抽检','当日合计','合格率','报数登记（参考）'],rdRows):'<div class="empty">所选周期没有质检员日抽检数据。</div>')+
  panel(`${periodLabel} 质检员价值贡献 · 仅统计已采纳`,'价值贡献与复议 KPI 分开考核；本表只登记已采纳（状态=是）的优化建议，未采纳的不计入。',table(['质检员','姓名','已采纳建议','负责模块'],revRows))+
  panel('质检复议成功率 · KPI 考核',`复议成功率 = 个人复议成功数 ÷ 全部需复议总数（${needAll} 条）；特殊情况计入分母、不计入分子；组长不通过不进入质检判定，未判定案件单列。数据源：深圳／南昌 11 月不合格明细表，快照 ${V.appealsMeta?.snapshot||readLabel}。`,table(['角色','人员','需复议','复议成功','特殊情况','维持原判','组长驳回','待判定','最终通过','最终不通过','成功率（成功 / 全部需复议）'],kpiTableRows,'kpi-table'))+
  panel(`复议明细 · ${hasAppeals?periodLabel+' 共 '+appeals.length+' 条':appealsFallback?'11 月 POD 共 '+appeals.length+' 条':'所选周期无记录'}（点击展开）`,`仅列 POD 业务复议（2 名质检员＋4 名后备管理）；普货复核人 16 条已排除。${hasAppeals?'':appealsFallback?'当前周期无记录，展示 11 月 POD 全量。':'复议台账覆盖 2026-11，所选周期无记录。'}`, `<details class="appeal-details"><summary>展开查看逐条复议记录与判定依据</summary>${table(['复核角色','地区','子表','工单/会话','客服','质检日期','质检人','不合格类型','组长判定','最终判定','复议结果（质检填）','客服复议理由','组长驳回理由','质检答复'],appeals.slice().sort((x,y)=>(roles[x.reviewer]==='质检员'?0:1)-(roles[y.reviewer]==='质检员'?0:1)||(y.qcDate||'').localeCompare(x.qcDate||'')).map(r=>{
    const role=roles[r.reviewer]||'其他',stage=appealStage(r);const lv=['','未填'].includes(r.leaderVerdict)?'待填':r.leaderVerdict;const rs=['','未填'].includes(r.result)?'待填':r.result;
    return`<tr><td><span class="role-tag ${role==='质检员'?'qa':'backup'}">${role}</span></td><td>${esc(r.region)}</td><td>${esc(r.sheetType)}</td><td>#${esc(r.ticketId)}</td><td>${esc(r.agent||'—')}</td><td>${esc(r.qcDate)}</td><td>${esc(r.reviewer)}</td><td>${esc(r.failType)}</td><td><span class="pill ${r.leaderVerdict==='通过'?'success':r.leaderVerdict==='不通过'?'danger':'muted'}">${esc(lv)}</span></td><td><span class="pill ${stagePill[stage]}">${stageLabel[stage]}</span></td><td>${stage==='leaderRejected'?'—':esc(rs)}</td><td class="wrap-note"><div class="note-clamp" title="${esc(r.agentReason||'—')}">${esc(r.agentReason||'—')}</div></td><td class="wrap-note"><div class="note-clamp" title="${esc(r.leaderReason||'—')}">${esc(r.leaderReason||'—')}</div></td><td class="wrap-note"><div class="note-clamp" title="${esc(r.qcReason||'—')}">${esc(r.qcReason||'—')}</div></td></tr>`;
  }).join(''),'wide-table')}</details>`)+
  panel('已采纳的质检优化建议 · 腾讯在线文档同步',`源表共 ${sugTotal} 条；本表只列 POD 质检员（张婷／刘爱）已采纳的 ${adoptedRows.length} 条，未采纳的不登记。`,table(['登记时间','登记人','建议核心内容','答复 / 处理结果','涉及系统/插件','反馈类型','相关工单'],adoptedRows.map(s=>{
    return`<tr><td>${esc(dateKey(s.date)||s.date)}</td><td><b>${esc(s.author)}</b></td><td class="wrap-note"><div class="note-clamp" title="${esc(s.content||'—')}">${esc(s.content||'—')}</div></td><td class="wrap-note"><div class="note-clamp" title="${esc(s.reason||'—')}">${esc(s.reason||'—')}</div></td><td>${esc(s.system||'—')}</td><td>${esc(s.feedbackType||'—')}</td><td>${esc(s.ticket||'—')}</td></tr>`;
  }).join(''),'wide-table'));
}

function render(){
  const c=scope();
  $('title').textContent=titles[tab][0];
  $('subtitle').textContent=titles[tab][1];
  $('agentLabel').hidden=tab!=='agent';
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));
  $('range').textContent=`统计周期：${c.s||'未选择'} — ${c.e||'未选择'} · 每日工作量按处理日期，质检数据按回复日期统计`;
  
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
    render();
  }
};

$('mode').onchange=periods;
['period','team','agent','start','end'].forEach(id=>$(id).onchange=()=>{
  tagFilter=null;
  render();
});

$('reset').onclick=()=>{
  $('mode').value='month';
  $('team').value='all';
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
  const el=e.target.closest('.day-bar,.qa-bar');
  if(!el)return;
  const tip=el.closest('.panel').querySelector('.chart-tooltip');
  if(tip){
    tip.hidden=false;
    tip.textContent=el.dataset.tip;
  }
});

document.addEventListener('pointerout',e=>{
  if(e.target.closest('.day-bar,.qa-bar')){
    document.querySelectorAll('.chart-tooltip').forEach(t=>t.hidden=true);
  }
});

function openQaDay(day){
  const c=scope(),rows=sampleRows({...c,s:day,e:day});
  $('detailTitle').textContent=day+' · 每日质检抽检明细';
  $('detailBody').innerHTML=table(['客服','团队','邮件普检','邮件专检','会话普检','抽检合计','合格','合格率'],c.list.map(a=>{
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
