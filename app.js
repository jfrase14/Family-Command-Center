"use strict";
(() => {
const $ = (s, root=document) => root.querySelector(s);
const app = $("#app"), dialog = $("#modal"), toastEl = $("#toast");
const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = x => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(Number(x)||0);
const dateKey = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const today = () => dateKey(new Date());
const dateObj = s => new Date(s+"T12:00:00");
const fmtDate = (s,opts={weekday:"short",month:"short",day:"numeric",year:"numeric"}) => s ? dateObj(s).toLocaleDateString("en-US",opts) : "Date TBD";
const shortDate = s => fmtDate(s,{month:"short",day:"numeric"});
const addDays=(s,n)=>{let d=dateObj(s);d.setDate(d.getDate()+n);return dateKey(d)};
const duration=d=>Math.min(60,Math.max(1,Number(d.duration)||1));
const endDate=d=>d.date?addDays(d.date,duration(d)-1):"";
const dateRange=(d,start=d.date)=>!start?"Date TBD":duration(d)>1?shortDate(start)+" – "+fmtDate(addDays(start,duration(d)-1),{month:"short",day:"numeric",year:"numeric"}):fmtDate(start);
const upcoming=d=>d.date&&endDate(d)>=today();
const offset = n => {const d=new Date();d.setDate(d.getDate()+n);return dateKey(d)};
const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
const initials = n => String(n||"?").trim().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()).join("");
const timeText = s => {if(!s)return ""; const [h,m]=s.split(":").map(Number);return (h%12||12)+":"+String(m).padStart(2,"0")+(h<12?" AM":" PM")};
const safeUrl = v => {try {let u=new URL(v);return ["http:","https:"].includes(u.protocol)?u.href:""}catch{return ""}};
const types = {"Trip":"🧳","Vacation":"🏖️","Birthday":"🎂","Holiday":"🎄","Gathering":"🍽️","Other":"📌"};
const views = [["home","Overview","⌂"],["events","Plans","◫"],["calendar","Calendar","▦"],["care","Childcare","♡"],["gifts","Gifts","🎁"],["family","Family","☻"]];
const config = window.FAMILY_CONFIG || {};
const online = !!(config.supabaseUrl?.trim() && config.supabaseKey?.trim());
const DEMO_KEY="family-command-center-demo-v1";
const demoMembers=[{user_id:"jordan",name:"Jordan",role:"admin"},{user_id:"alex",name:"Alex",role:"member"},{user_id:"morgan",name:"Morgan",role:"member"},{user_id:"sam",name:"Sam",role:"member"}];
let state={view:"home",eventId:null,filter:"all",group:null,groups:[],members:[],records:[],user:null,authMode:"signin",month:new Date(new Date().getFullYear(),new Date().getMonth(),1),loading:false};
let sb, refreshing=false, toastTimer, modalHandler, initialized=false;
const notify=(msg,err=false)=>{toastEl.textContent=msg;toastEl.className="show"+(err?" error-toast":"");clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.className="",4200)};
const nameOf=id=>state.members.find(m=>m.user_id===id)?.name||"Family member";
const me=()=>state.members.find(m=>m.user_id===state.user?.id);
const myName=()=>me()?.name||state.user?.email?.split("@")[0]||"family";
const admin=()=>me()?.role==="admin";
const own=r=>r?.owner_id===state.user?.id;
const canEdit=r=>own(r)||admin();
const records=t=>state.records.filter(r=>r.type===t);
const get=id=>state.records.find(r=>r.id===id);
const related=(type,key,id)=>records(type).filter(r=>r.data[key]===id);
const button=(label,action,id="",cls="",extra="")=>'<button type="button" class="btn '+cls+'" data-action="'+action+'" data-id="'+esc(id)+'" '+extra+'>'+label+'</button>';
const status=(label,cls="")=>'<span class="status '+cls+'">'+esc(label)+'</span>';
const empty=(title,body)=>'<div class="empty"><strong>'+esc(title)+'</strong>'+esc(body)+'</div>';
const avatar=n=>'<span class="avatar" aria-hidden="true">'+esc(initials(n))+'</span>';
const eventSort=(a,b)=>(a.data.date||a.data.dates?.[0]||"9999").localeCompare(b.data.date||b.data.dates?.[0]||"9999");
const voteLabel={yes:"Yes",maybe:"Maybe",no:"No"};
const actLabel={yes:"Interested",maybe:"Maybe",no:"Pass"};
const rsvpLabel={yes:"Going",maybe:"Maybe",no:"Can't go"};
const eventDates=e=>e.data.date?[e.data.date]:e.data.dates||[];
const careClaim=id=>get("careclaim:"+id);
const giftClaim=id=>get("giftclaim:"+id);
const localRecord=(id,type,owner_id,data)=>({id,type,owner_id,group_id:"demo",data,created_at:new Date().toISOString()});
function seed(){
 const day=offset(16), opt=[offset(9),offset(10),offset(17)], vacation=[offset(70),offset(77),offset(84)];
 const rs=[
 localRecord("demo-gather","event","jordan",{title:"Family game night",kind:"Gathering",date:day,dates:[day],location:"At Grandma's",description:"Bring a snack and your favorite game. Everyone is welcome."}),
 localRecord("demo-birth","event","alex",{title:"Birthday get-together",kind:"Birthday",date:"",dates:opt,location:"TBD",description:"Let's find a day that works for the whole crew."}),
 localRecord("demo-trip","event","jordan",{title:"Summer family getaway",kind:"Vacation",date:"",dates:vacation,location:"Somewhere with a view",description:"Pick a starting date for a long weekend away. Ideas welcome once we settle on dates."}),
 localRecord("demo-act1","activity","alex",{event:"demo-gather",title:"Pizza for everyone",description:"Order a few pies and wings instead of cooking.",cost:96,basis:"total"}),
 localRecord("demo-act2","activity","sam",{event:"demo-gather",title:"Family trivia tournament",description:"Each household brings five ridiculous questions.",cost:0,basis:"total"}),
 localRecord("demo-care","care","alex",{title:"Saturday babysitting",child:"The little ones",date:offset(7),start:"14:00",end:"17:00",location:"Our house",description:"Looking for help for a few hours in the afternoon."}),
 localRecord("demo-gift1","gift","jordan",{recipient:"Little ones",occasion:"Birthday",title:"Wooden building blocks",cost:28,url:"",description:"Natural wood or colorful blocks."}),
 localRecord("demo-gift2","gift","sam",{recipient:"Little ones",occasion:"Holiday",title:"Picture books",cost:20,url:"",description:"A couple of new bedtime favorites."}),
 localRecord("giftclaim:demo-gift2","giftclaim","morgan",{ref:"demo-gift2",status:"reserved"}),
 ];
 const addVote=(e,d,u,v)=>rs.push(localRecord("datevote:"+e+":"+d+":"+u,"datevote",u,{event:e,date:d,value:v}));
 addVote("demo-birth",opt[0],"alex","yes");addVote("demo-birth",opt[0],"sam","maybe");addVote("demo-birth",opt[1],"alex","yes");addVote("demo-birth",opt[1],"morgan","yes");addVote("demo-birth",opt[2],"sam","no");
 for(const u of ["alex","morgan"])rs.push(localRecord("activityvote:demo-act1:"+u,"activityvote",u,{ref:"demo-act1",value:"yes"}));
 rs.push(localRecord("rsvp:demo-gather:alex","rsvp","alex",{ref:"demo-gather",value:"yes"}));
 return {user:"jordan",records:rs};
}
let demo;
function readDemo(){try{const d=JSON.parse(localStorage.getItem(DEMO_KEY));if(d&&Array.isArray(d.records))return d;}catch{}return seed();}
function persistDemo(){try{localStorage.setItem(DEMO_KEY,JSON.stringify(demo))}catch(e){notify("Browser storage is unavailable; changes will last only until refresh.",true)}}
function loadDemo(){demo=readDemo();state.user={id:demoMembers.some(m=>m.user_id===demo.user)?demo.user:"jordan"};state.group={id:"demo",name:"The Family",invite_code:"DEMO"};state.members=demoMembers;state.records=demo.records;persistDemo();}
async function result(p){const {data,error}=await p;if(error)throw new Error(error.message||"Request failed");return data}
async function loadSDK(){if(window.supabase?.createClient)return;await new Promise((resolve,reject)=>{let s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";s.onload=resolve;s.onerror=()=>reject(new Error("Cannot load Supabase. Check your internet connection."));document.head.appendChild(s)});if(!window.supabase?.createClient)throw Error("Supabase client unavailable.")}
async function readAllRecords(group){
 const rows=[];for(let start=0;;start+=500){const batch=await result(sb.from("family_records").select("*").eq("group_id",group).order("created_at").order("id").range(start,start+499));rows.push(...batch);if(batch.length<500)return rows}
}
async function loadOnline(preferred){
 const memberships=await result(sb.from("family_memberships").select("group_id, role, family_groups(id,name,invite_code)").eq("user_id",state.user.id));
 state.groups=memberships.map(m=>({...m.family_groups,role:m.role}));
 const want=preferred||state.group?.id||localStorage.getItem("fcc-active-group-"+state.user.id);
 state.group=state.groups.find(g=>g.id===want)||state.groups[0]||null;
 if(!state.group){state.members=[];state.records=[];return}
 localStorage.setItem("fcc-active-group-"+state.user.id,state.group.id);
 const [members,rs]=await Promise.all([
 result(sb.from("family_memberships").select("user_id, name, role").eq("group_id",state.group.id).order("name")),
 readAllRecords(state.group.id)
 ]);
 state.members=members;state.records=rs;
}
async function refresh(quiet=false){
 if(refreshing||!state.user||!online)return;
 refreshing=true;try{await loadOnline();if(!dialog.open)render();if(!quiet)notify("Family plans are up to date.");}catch(e){if(!quiet)notify(e.message,true)}finally{refreshing=false}
}
async function writeRecord(type,data,id=uid(),options={}){
 if(!state.group||!state.user)throw Error("Please sign in and join a family first.");
 const old=get(id);
 if(options.claim&&old)throw Error("Someone already reserved this. Refresh and check the current status.");
 const row={id,group_id:state.group.id,type,owner_id:old?.owner_id||state.user.id,data};
 if(online){
 if(old){await result(sb.from("family_records").update({data}).eq("group_id",state.group.id).eq("id",id).select("id").single())}
 else {await result(sb.from("family_records").insert(row))}
 await loadOnline();
 }else{
 if(old){if(!canEdit(old))throw Error("Only the owner or family admin can change this.");Object.assign(old,{data});}
 else state.records.push({...row,created_at:new Date().toISOString()});
 demo.records=state.records;persistDemo();
 }
 return id;
}
async function removeRecord(id){
 const old=get(id);if(!old)return;if(!canEdit(old))throw Error("Only the owner or family admin can remove this.");
 if(online){
 await result(sb.from("family_records").delete().eq("group_id",state.group.id).eq("id",id).select("id").single());await loadOnline();
 }else{let removed=new Set([id]);let changed=true;
 while(changed){changed=false;for(const r of state.records){if(removed.has(r.id))continue;if((r.data.ref&&removed.has(r.data.ref))||(r.data.event&&removed.has(r.data.event))){removed.add(r.id);changed=true}}}
 state.records=state.records.filter(r=>!removed.has(r.id));demo.records=state.records;persistDemo()}
}
function nav(view,id=null){
 state.view=view;state.eventId=id;state.filter="all";render();window.scrollTo({top:0,behavior:"instant"});
}
function navHtml(mobile=false){return views.map(([key,label,icon])=>'<button type="button" data-action="nav" data-id="'+key+'" class="'+(state.view===key||(key==="events"&&state.view==="event")?"active":"")+'" aria-label="'+esc(label)+'"><span class="nav-icon" aria-hidden="true">'+icon+'</span>'+ (mobile&&key==="home"?"Home":label)+'</button>').join("")}
function shell(content){
 const n=myName();
 return '<div class="shell"><aside class="sidebar"><div class="brand"><div class="brand-mark">F</div><div><strong>Family Command Center</strong><small>'+esc(state.group?.name)+'</small></div></div><nav class="nav" aria-label="Main navigation">'+navHtml()+'</nav><div class="sidebar-bottom"><div class="mode-note">'+(online?'Private family workspace<br>Changes are saved to your shared database.':'<strong>Demo mode</strong><br>Changes stay in this browser. Switch profiles to try voting as different family members.')+'</div><div class="profile">'+avatar(n)+'<div class="profile-text"><strong>'+esc(n)+'</strong>'+(online?'<small>'+esc(me()?.role||"Member")+'</small>':'<select id="demo-user" aria-label="Demo family member">'+demoMembers.map(m=>'<option value="'+m.user_id+'" '+(state.user.id===m.user_id?"selected":"")+'>'+esc(m.name)+'</option>').join("")+'</select>')+'</div></div></div></aside><main class="main"><div class="topbar"><div class="topline"><span class="dot '+(!online?"demo":"")+'"></span>'+ (online?"Shared family workspace":"Local demo")+' · '+esc(state.group?.name)+'</div><div class="top-actions">'+(online?button("↻ Refresh","refresh","","small"):"")+button("+ New plan","new-event","","primary")+'</div></div>'+content+'</main></div><nav class="mobile-nav" aria-label="Mobile navigation">'+navHtml(true)+'</nav>';
}
function pageHead(title,desc,action=""){return '<div class="page-head"><div><h1>'+esc(title)+'</h1><p>'+esc(desc)+'</p></div>'+action+'</div>'}
function panel(title,body,action="",sub=""){return '<section class="panel"><div class="panel-head"><div><h2>'+esc(title)+'</h2>'+(sub?'<p class="muted">'+esc(sub)+'</p>':"")+'</div>'+action+'</div>'+body+'</section>'}
function pollTally(e,d){const vs=related("datevote","event",e.id).filter(v=>v.data.date===d);return {yes:vs.filter(v=>v.data.value==="yes"),maybe:vs.filter(v=>v.data.value==="maybe"),no:vs.filter(v=>v.data.value==="no"),all:vs}}
function eventRow(e){
 const d=e.data, day=d.date||d.dates?.[0];return '<div class="event-row"><div class="date-tile"><span>'+esc(day?fmtDate(day,{month:"short"}):"TBD")+'</span><strong>'+esc(day?dateObj(day).getDate():"—")+'</strong></div><div class="grow"><h3>'+esc(d.title)+'</h3><p>'+esc(d.date?d.kind+(duration(d)>1?" · "+dateRange(d):"")+(d.time?" · "+timeText(d.time):"")+(d.location?" · "+d.location:""):d.kind+" · "+(d.dates?.length||0)+" proposed dates")+'</p></div>'+status(d.date?"Scheduled":"Date poll",d.date?"":"poll")+button("View →","open-event",e.id,"small")+'</div>'
}
function actionItem(icon,title,desc,a,id=""){return '<button class="action-item" data-action="'+a+'" data-id="'+esc(id)+'"><span class="symbol">'+icon+'</span><span class="grow"><strong>'+esc(title)+'</strong><small>'+esc(desc)+'</small></span><span class="chevron">›</span></button>'}
function overview(){
 let es=records("event").sort(eventSort),confirmed=es.filter(e=>upcoming(e.data)),polls=es.filter(e=>!e.data.date),cares=records("care").filter(c=>c.data.date>=today()&&!careClaim(c.id)),gifts=records("gift").filter(g=>!giftClaim(g.id));
 let unanswered=polls.filter(e=>e.data.dates.some(d=>!get("datevote:"+e.id+":"+d+":"+state.user.id)));
 let missingRsvp=confirmed.filter(e=>!get("rsvp:"+e.id+":"+state.user.id));
 const now=new Date();
 const stat=(label,num,sub,icon,view)=>'<button class="stat" data-action="nav" data-id="'+view+'"><span class="stat-top"><span>'+label+'</span><span class="stat-icon">'+icon+'</span></span><strong>'+num+'</strong><small>'+sub+'</small></button>';
 let tasks=unanswered.slice(0,3).map(e=>actionItem("◷","Vote on "+e.data.title,"Availability needed","open-event",e.id));
 tasks.push(...missingRsvp.slice(0,2).map(e=>actionItem("✓","RSVP · "+e.data.title,"Scheduled "+shortDate(e.data.date),"open-event",e.id)));
 if(cares.length)tasks.push(actionItem("♡",cares.length+" childcare request"+(cares.length===1?"":"s"),"Help still needed","nav","care"));
 if(gifts.length)tasks.push(actionItem("🎁",gifts.length+" unclaimed gift"+(gifts.length===1?"":"s"),"Reserve something before shopping","nav","gifts"));
 return '<section class="hero"><div><span class="eyebrow">'+esc(now.toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"}))+'</span><h1>Hi, '+esc(myName().split(" ")[0])+'!</h1><p>Keep the whole family on the same page, from birthdays and weekends away to the little everyday things.</p>'+button("+ Plan something together","new-event")+'</div><div class="hero-date"><span>'+esc(now.toLocaleDateString("en-US",{month:"long"}))+'</span><strong>'+now.getDate()+'</strong><span>'+esc(now.toLocaleDateString("en-US",{weekday:"short"}))+'</span></div></section><div class="stats">'+stat("Scheduled plans",confirmed.length,"Coming up","▦","events")+stat("Active date polls",polls.length,unanswered.length+" need your vote","◷","events")+stat("Childcare needed",cares.length,"Open requests","♡","care")+stat("Gift ideas",gifts.length,"Not yet reserved","🎁","gifts")+'</div><div class="dashboard-grid"><div class="stack">'+panel("Coming up",confirmed.length?confirmed.slice(0,5).map(eventRow).join(""):empty("Nothing scheduled yet","Create a plan or settle a date poll."),button("All plans →","nav","events","subtle small"))+panel("Still finding a date",polls.length?polls.slice(0,5).map(eventRow).join(""):empty("No active polls","Start a plan to ask when everyone is free."))+'</div><div class="stack">'+panel("Needs your attention",tasks.length?'<div class="action-list">'+tasks.join("")+'</div>':empty("All caught up!","Check back when new plans appear."))+panel("Quick actions",'<div class="action-list">'+actionItem("◫","Start a date poll","Birthdays, holidays, trips","new-event")+actionItem("♡","Request childcare","Coordinate a helping hand","new-care")+actionItem("🎁","Add a wish list item","Avoid buying the same gift twice","new-gift")+'</div>')+'</div></div>';
}
function planCard(e){
 const d=e.data, vs=related("datevote","event",e.id), respondents=new Set(vs.map(v=>v.owner_id)).size, rsvps=related("rsvp","ref",e.id).filter(r=>r.data.value==="yes").length;
 return '<article class="plan-card"><div class="card-top"><div class="type-icon">'+(types[d.kind]||"📌")+'</div><div class="grow"><div class="eyebrow">'+esc(d.kind)+'</div><h2>'+esc(d.title)+'</h2><div class="meta">'+(d.date?esc(dateRange(d)+(d.time?" · "+timeText(d.time):"")):esc((d.dates||[]).length+" date options"))+(d.location?" · "+esc(d.location):"")+'</div></div>'+status(d.date?"Scheduled":"Polling",d.date?"":"poll")+'</div>'+(d.description?'<p>'+esc(d.description)+'</p>':"")+'<div class="card-footer"><span class="meta">'+esc(d.date?rsvps+" going · "+related("activity","event",e.id).length+" activities":respondents+" of "+state.members.length+" responded")+'</span>'+button("Open plan →","open-event",e.id,"primary small")+'</div></article>'
}
function plans(){
 let all=records("event").sort(eventSort);
 const f=state.filter;
 const shown=all.filter(e=>f==="all"||(f==="poll"&&!e.data.date)||(f==="scheduled"&&upcoming(e.data))||(f==="past"&&e.data.date&&!upcoming(e.data)));
 return pageHead("Family plans","Create an event, find a date that works, and build the plan together.")+'<div class="tabs">'+[["all","All plans"],["poll","Date polls"],["scheduled","Upcoming"],["past","Past"]].map(([v,l])=>'<button class="tab '+(v===f?"active":"")+'" data-action="filter" data-id="'+v+'">'+l+'</button>').join("")+'</div>'+(shown.length?'<div class="cards">'+shown.map(planCard).join("")+'</div>':empty("No plans here yet","Create a new plan or try a different tab."));
}
function voteButtons(type,id,current,labels,date=""){
 return '<div class="vote-buttons">'+Object.entries(labels).map(([value,l])=>'<button type="button" class="vote '+value+(value===current?" selected":"")+'" aria-pressed="'+(value===current)+'" data-action="vote" data-kind="'+type+'" data-id="'+esc(id)+'" data-date="'+esc(date)+'" data-value="'+value+'">'+esc(l)+'</button>').join("")+'</div>'
}
function voterLines(vs,labels){return Object.keys(labels).map(k=>{const arr=vs.filter(v=>v.data.value===k).map(v=>nameOf(v.owner_id));return arr.length?'<div class="name-line"><strong>'+esc(labels[k])+':</strong> '+esc(arr.join(", "))+'</div>':""}).join("")}
function tallyBar(yes,maybe,no,total){return '<div class="bar" aria-hidden="true"><span style="background:#71a47d;width:'+100*yes/Math.max(1,total)+'%"></span><span style="background:#e0b765;width:'+100*maybe/Math.max(1,total)+'%"></span><span style="background:#cf8585;width:'+100*no/Math.max(1,total)+'%"></span></div>'}
function pollOption(e,d,best){
 let t=pollTally(e,d),mine=get("datevote:"+e.id+":"+d+":"+state.user.id)?.data.value;
 return '<article class="poll-option"><header><strong>'+esc(dateRange(e.data,d))+'</strong>'+(best&&t.yes.length+ t.maybe.length>0?status("Most support"):"")+'</header>'+tallyBar(t.yes.length,t.maybe.length,t.no.length,state.members.length)+'<div class="poll-summary">'+status(t.yes.length+" yes")+status(t.maybe.length+" maybe","poll")+status(t.no.length+" no","no")+status(Math.max(0,state.members.length-t.all.length)+" pending","neutral")+'</div>'+voterLines(t.all,voteLabel)+'<div class="card-footer">'+voteButtons("datevote",e.id,mine,voteLabel,d)+(canEdit(e)?button("Set this date","finalize",e.id,"small primary",'data-date="'+esc(d)+'"'):"")+'</div></article>'
}
function activityCard(a){
 const d=a.data, vs=related("activityvote","ref",a.id),yes=vs.filter(r=>r.data.value==="yes"),mine=get("activityvote:"+a.id+":"+state.user.id)?.data.value, n=yes.length;
 const estimate=d.basis==="person" ? (n?money(d.cost)+" per interested person · "+money(d.cost*n)+" estimated total":money(d.cost)+" per person") : (n?money(d.cost/n)+" estimated per interested person":"No one interested yet — share calculated once someone votes.");
 return '<article class="activity"><div class="card-top"><div class="grow"><h3>'+esc(d.title)+'</h3><div class="meta">Suggested by '+esc(nameOf(a.owner_id))+'</div></div><div class="money">'+money(d.cost)+'<small>'+ (d.basis==="person"?"per person":"group total")+'</small></div></div>'+(d.description?'<p>'+esc(d.description)+'</p>':"")+'<div class="split">'+esc(estimate)+'</div><div class="poll-summary">'+status(n+" interested")+status(vs.filter(v=>v.data.value==="maybe").length+" maybe","poll")+status(vs.filter(v=>v.data.value==="no").length+" passed","neutral")+'</div>'+voterLines(vs,actLabel)+'<div class="card-footer">'+voteButtons("activityvote",a.id,mine,actLabel)+(canEdit(a)?button("Edit","edit-activity",a.id,"small"): "")+'</div></article>'
}
function eventDetail(){
 const e=get(state.eventId);if(!e||e.type!=="event"){return pageHead("Plan unavailable","This plan may have been removed.")+button("Back to plans","nav","events","primary")}
 const d=e.data, dates=d.dates||[], activities=related("activity","event",e.id), rsvps=related("rsvp","ref",e.id),mine=get("rsvp:"+e.id+":"+state.user.id)?.data.value;
 let content='<div class="breadcrumb">'+button("← Family plans","nav","events","subtle small")+'</div><section class="detail-hero"><div class="card-top"><div class="grow"><div class="eyebrow">'+esc(d.kind)+'</div><h1>'+esc(d.title)+'</h1><div class="meta">'+status(d.date?"Scheduled":"Date poll open",d.date?"":"poll")+(d.date?'<strong>'+esc(dateRange(d)+(d.time?' · '+timeText(d.time):''))+'</strong>':"")+(d.location?" · "+esc(d.location):"")+' · Organized by '+esc(nameOf(e.owner_id))+'</div></div>'+(canEdit(e)?button("Edit plan","edit-event",e.id):"")+'</div>'+(d.description?'<p>'+esc(d.description)+'</p>':"")+'</section>';
 if(!d.date){
 let max=Math.max(0,...dates.map(x=>{const t=pollTally(e,x);return t.yes.length*2+t.maybe.length}));
 return content+'<div class="detail-grid"><div>'+panel("Find a date",'<p class="muted" style="margin-bottom:14px">Vote on every option. The organizer can choose a date when the family is ready.</p><div class="poll-options">'+dates.map(x=>{const t=pollTally(e,x);return pollOption(e,x,t.yes.length*2+t.maybe.length===max)}).join("")+'</div>','','Yes = available · Maybe = uncertain · No = unavailable')+'</div><div class="stack">'+panel("Family responses",state.members.map(m=>{let n=related("datevote","event",e.id).filter(v=>v.owner_id===m.user_id&&dates.includes(v.data.date)).length;return '<div class="person">'+avatar(m.name)+'<div class="grow"><strong>'+esc(m.name)+'</strong><small>'+n+' of '+dates.length+' answered</small></div>'+status(n===dates.length?"Done":n?"Partial":"Pending",n===dates.length?"":"wait")+'</div>'}).join(""))+panel("Next step",'<p class="muted">After a date is confirmed, family members can RSVP, nominate activities, vote on them and estimate shared costs.</p>')+'</div></div>';
 }
 let interested=0;activities.forEach(a=>{if(get("activityvote:"+a.id+":"+state.user.id)?.data.value==="yes"){let n=related("activityvote","ref",a.id).filter(v=>v.data.value==="yes").length;interested+=a.data.basis==="person"?Number(a.data.cost):Number(a.data.cost)/Math.max(1,n)}});
 return content+'<div class="detail-grid"><div class="stack">'+panel("Activities & ideas",activities.length?'<div class="activity-list">'+activities.map(activityCard).join("")+'</div>':empty("No activities yet","Nominate the first idea, with a cost estimate if there is one."),button("+ Suggest","new-activity",e.id,"primary small"),"Vote for what you would actually join.")+'</div><div class="stack">'+panel("Your RSVP",voteButtons("rsvp",e.id,mine,rsvpLabel)+ '<div style="margin-top:13px">'+voterLines(rsvps,rsvpLabel)+'</div>',"",dateRange(d))+panel("Your estimated share",'<div class="money" style="text-align:left;font-size:2rem">'+money(interested)+'</div><p class="muted" style="margin-top:7px">Only includes activities you marked Interested. Estimates change as people vote; no payments are collected.</p>')+'</div></div>';
}
function calendar(){
 const month=state.month,y=month.getFullYear(),m=month.getMonth(),first=new Date(y,m,1),start=new Date(y,m,1-first.getDay()),days=new Date(y,m+1,0).getDate(),cells=Math.ceil((first.getDay()+days)/7)*7;
 let items=[];records("event").forEach(e=>(e.data.date?Array.from({length:duration(e.data)},(_,i)=>addDays(e.data.date,i)):eventDates(e)).forEach(d=>items.push({date:d,title:e.data.title,id:e.id,action:"open-event",cls:e.data.date?"":"poll"})));
 records("care").forEach(c=>items.push({date:c.data.date,title:c.data.title,id:c.id,action:"nav",cls:"care"}));
 let html='<div class="calendar"><div class="cal-head"><h2>'+esc(month.toLocaleDateString("en-US",{month:"long",year:"numeric"}))+'</h2><div class="top-actions">'+button("‹","month-prev","","icon",'aria-label="Previous month"')+button("Today","month-today","","small")+button("›","month-next","","icon",'aria-label="Next month"')+'</div></div><div class="calendar-grid">'+["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(s=>'<div class="weekday">'+s+'</div>').join("");
 for(let i=0;i<cells;i++){let d=new Date(start);d.setDate(start.getDate()+i);let key=dateKey(d);html+='<div class="cal-cell '+(d.getMonth()!==m?"outside ":"")+(key===today()?"today":"")+'"><span class="day">'+d.getDate()+'</span>'+items.filter(e=>e.date===key).map(e=>'<button class="cal-event '+e.cls+'" data-action="'+e.action+'" data-id="'+(e.cls==="care"?"care":esc(e.id))+'" title="'+esc(e.title)+'" aria-label="'+esc(e.title)+'">'+esc(e.title)+'</button>').join("")+'</div>'}html+='</div></div>';
 const inMonth=items.filter(i=>i.date?.startsWith(y+"-"+String(m+1).padStart(2,"0"))).sort((a,b)=>a.date.localeCompare(b.date));
 return pageHead("Family calendar","Confirmed plans, tentative dates and childcare at a glance.")+html+'<div class="legend">'+status("Scheduled")+status("Proposed date","poll")+'<span class="status" style="background:#e6e8f7;color:#4e5386">Childcare</span></div><div class="calendar-agenda">'+panel("This month",inMonth.length?inMonth.map(e=>actionItem(e.cls==="care"?"♡":"▦",e.title,fmtDate(e.date),e.action,e.cls==="care"?"care":e.id)).join(""):empty("No plans this month","Try another month or start a new plan."))+'</div>';
}
function care(){
 const cs=records("care").sort((a,b)=>a.data.date.localeCompare(b.data.date)),shown=state.filter==="open"?cs.filter(c=>!careClaim(c.id)):state.filter==="covered"?cs.filter(c=>careClaim(c.id)):cs;
 return pageHead("Childcare","Ask for a helping hand and see who has volunteered.",button("+ Request help","new-care","","primary"))+'<div class="tabs">'+[["all","All requests"],["open","Open"],["covered","Covered"]].map(([id,l])=>'<button class="tab '+(state.filter===id?"active":"")+'" data-action="filter" data-id="'+id+'">'+l+'</button>').join("")+'</div>'+(shown.length?'<div class="cards">'+shown.map(c=>{
 let d=c.data,claim=careClaim(c.id);return '<article class="plan-card"><div class="card-top"><div class="type-icon">♡</div><div class="grow"><div class="eyebrow">'+esc(fmtDate(d.date))+'</div><h2>'+esc(d.title)+'</h2><div class="meta">'+esc(d.child)+" · "+esc(timeText(d.start))+" – "+esc(timeText(d.end))+'</div></div>'+status(claim?"Covered":"Help needed",claim?"":"wait")+'</div><p>'+esc(d.description||"")+'</p><div class="meta">'+esc(d.location||"Location TBD")+' · Requested by '+esc(nameOf(c.owner_id))+'</div>'+(claim?'<div class="split">Covered by '+esc(nameOf(claim.owner_id))+'</div>':"")+'<div class="card-footer">'+(!claim?button("I can help","claim-care",c.id,"primary small"):canEdit(claim)?button("Release","release-care",c.id,"small"):"<span></span>")+(canEdit(c)?button("Edit","edit-care",c.id,"small"):"")+'</div></article>'}).join("")+'</div>':empty("No childcare requests","Add a request so the family can volunteer."));
}
function gifts(){
 const gs=records("gift"),shown=gs.filter(g=>state.filter==="all"||(state.filter==="available"&&!giftClaim(g.id))||(state.filter==="reserved"&&giftClaim(g.id)?.data.status==="reserved")||(state.filter==="purchased"&&giftClaim(g.id)?.data.status==="purchased"));
 const grouped=Object.groupBy?Object.groupBy(shown,g=>g.data.recipient):shown.reduce((a,g)=>{(a[g.data.recipient]??=[]).push(g);return a},Object.create(null));
 return pageHead("Gift wish lists","Share ideas for the little ones and reserve gifts before buying them.",button("+ Add gift idea","new-gift","","primary"))+'<div class="tabs">'+[["all","All ideas"],["available","Unclaimed"],["reserved","Reserved"],["purchased","Purchased"]].map(([id,l])=>'<button class="tab '+(state.filter===id?"active":"")+'" data-action="filter" data-id="'+id+'">'+l+'</button>').join("")+'</div>'+(shown.length?Object.entries(grouped).map(([recipient,list])=>'<section style="margin-bottom:23px"><div class="panel-head"><h2>'+esc(recipient)+'</h2><small>'+list.length+' idea'+(list.length===1?"":"s")+'</small></div><div class="cards">'+list.map(g=>{
 let d=g.data,claim=giftClaim(g.id),purchased=claim?.data.status==="purchased",link=safeUrl(d.url);
 return '<article class="plan-card"><div class="card-top"><div class="type-icon">🎁</div><div class="grow"><div class="eyebrow">'+esc(d.occasion)+'</div><h2>'+esc(d.title)+'</h2><div class="meta">'+(Number(d.cost)>0?money(d.cost):"Price not set")+'</div></div>'+status(purchased?"Purchased":claim?"Reserved":"Unclaimed",claim?(purchased?"":"wait"):"neutral")+'</div>'+(d.description?'<p>'+esc(d.description)+'</p>':"")+(link?'<a class="btn subtle small" style="justify-self:start;padding-left:0" href="'+esc(link)+'" target="_blank" rel="noopener noreferrer">View gift ↗</a>':"")+(claim?'<div class="split">'+(purchased?"Purchased by ":"Reserved by ")+esc(nameOf(claim.owner_id))+'</div>':"")+'<div class="card-footer">'+(!claim?button("Reserve gift","claim-gift",g.id,"primary small"):canEdit(claim)?'<div class="top-actions">'+button(purchased?"Mark reserved":"Mark purchased","gift-purchase",g.id,"primary small")+button("Release","release-gift",g.id,"small")+'</div>':"<span></span>")+(canEdit(g)?button("Edit","edit-gift",g.id,"small"):"")+'</div></article>'
 }).join("")+'</div></section>').join(""):empty("No matching gifts","Add a gift idea or try another filter."));
}
function family(){
 return pageHead("Your family","Manage members and the shared workspace.")+'<div class="dashboard-grid"><div class="stack">'+panel("Family members",state.members.map(m=>'<div class="person">'+avatar(m.name)+'<div class="grow"><strong>'+esc(m.name)+(m.user_id===state.user.id?" (you)":"")+'</strong><small>'+esc(m.role==="admin"?"Family admin":"Family member")+'</small></div></div>').join("")+(online?button("Edit my name","edit-name","","small"):""))+'</div><div class="stack">'+(online?panel("Invite family members",'<p class="muted">Have them create an account at this site, choose Join a family, and enter this invite code. Keep it private.</p><div class="code-box"><code>'+esc(state.group.invite_code)+'</code>'+button("Copy","copy-code","","small")+'</div>'+(admin()?button("Rotate invite code","rotate-code","","small"):""))+panel("Workspace",'<div class="field"><label for="select-group">Active family</label><select id="select-group">'+state.groups.map(g=>'<option value="'+esc(g.id)+'" '+(g.id===state.group.id?"selected":"")+'>'+esc(g.name)+'</option>').join("")+'</select></div><div class="form-actions">'+button("Join another","join-group") + button("Create family","create-group")+'</div><div style="margin-top:15px">'+button("Sign out","signout","","danger")+'</div>'):panel("Try different perspectives",'<p class="muted">Demo mode is not shared between devices. Switch demo profiles to see how individual votes and reservations work.</p><div class="field" style="margin-top:12px"><label for="demo-profile">Act as</label><select id="demo-profile">'+demoMembers.map(m=>'<option value="'+m.user_id+'" '+(m.user_id===state.user.id?"selected":"")+'>'+esc(m.name)+'</option>').join("")+'</select></div><div style="margin-top:13px">'+button("Reset demo","reset-demo","","danger small")+'</div>'))+'</div></div>';
}
function render(){
 if(online&&!state.user){renderAuth();return}
 if(online&&!state.group){renderOnboard();return}
 let content=({home:overview,events:plans,event:eventDetail,calendar,care,gifts,family}[state.view]||overview)();
 app.innerHTML=shell(content);
}
function renderAuth(message=""){
 app.innerHTML='<div class="auth-layout"><section class="auth-card"><div class="brand"><div class="brand-mark">F</div><div><strong>Family Command Center</strong><small>Plan together</small></div></div><h1>'+ (state.authMode==="signup"?"Create your account":"Welcome back")+'</h1><p>Sign in to your private family workspace.</p><div class="tabs"><button class="tab '+(state.authMode==="signin"?"active":"")+'" data-action="auth-mode" data-id="signin">Sign in</button><button class="tab '+(state.authMode==="signup"?"active":"")+'" data-action="auth-mode" data-id="signup">Create account</button></div><form id="auth-form" class="form-grid"><div class="field"><label for="email">Email</label><input id="email" name="email" type="email" required autocomplete="email"></div><div class="field"><label for="password">Password</label><input id="password" name="password" type="password" minlength="6" required autocomplete="'+(state.authMode==="signup"?"new-password":"current-password")+'"></div><p class="error" id="auth-error">'+esc(message)+'</p><button class="btn primary" type="submit">'+(state.authMode==="signup"?"Create account":"Sign in")+'</button>'+(state.authMode==="signin"?button("Forgot password?","reset-password","","subtle small"):"")+'</form></section></div>';
}
function renderOnboard(){
 app.innerHTML='<div class="auth-layout"><section class="auth-card"><div class="brand"><div class="brand-mark">F</div><div><strong>Family Command Center</strong><small>Plan together</small></div></div><h1>Bring everyone together.</h1><p>Create a new family workspace, or join one using an invite code.</p><div class="form-grid">'+button("Create a family","create-group","","primary")+button("Join a family","join-group")+button("Sign out","signout","","subtle")+'</div></section></div>';
}
function modal(title,body,handler){
 modalHandler=handler;dialog.innerHTML='<div class="modal-head"><h2 id="modal-title">'+esc(title)+'</h2><button class="close" type="button" data-action="close-modal" aria-label="Close dialog">×</button></div><div class="modal-body"><form id="modal-form" class="form-grid">'+body+'<p class="error" id="form-error"></p><div class="form-actions">'+button("Cancel","close-modal")+'<button class="btn primary" type="submit">Save</button></div></form></div>';
 if(!dialog.open)dialog.showModal();else dialog.querySelector("input,select,textarea")?.focus();
}
const input=(label,name,value="",type="text",attr="")=>'<div class="field"><label for="f-'+name+'">'+esc(label)+'</label><input id="f-'+name+'" name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attr+'></div>';
const textarea=(label,name,value="",attr="")=>'<div class="field"><label for="f-'+name+'">'+esc(label)+'</label><textarea id="f-'+name+'" name="'+name+'" '+attr+'>'+esc(value)+'</textarea></div>';
const select=(label,name,values,value)=>'<div class="field"><label for="f-'+name+'">'+esc(label)+'</label><select id="f-'+name+'" name="'+name+'">'+values.map(([v,l])=>'<option value="'+esc(v)+'" '+(v===value?"selected":"")+'>'+esc(l)+'</option>').join("")+'</select></div>';
const formData=f=>Object.fromEntries(new FormData(f));
const dateRow=(v="")=>'<div class="date-row"><input type="date" name="dates" value="'+esc(v)+'" required aria-label="Proposed date">'+button("×","remove-date","","icon",'aria-label="Remove date"')+'</div>';
function eventForm(e){
 const d=e?.data||{}, edit=!!e;
 const confirmed=!!d.date;
 let form=input("Plan name","title",d.title,"text","required maxlength=100 placeholder='e.g. Family lake weekend'")+select("Type","kind",Object.keys(types).map(k=>[k,k]),d.kind||"Gathering")+input("Location (optional)","location",d.location,"text","maxlength=140 placeholder='TBD or a place'")+textarea("Details","description",d.description,"maxlength=2000 placeholder='What should everyone know?'")+'<div class="two">'+input("Duration in days","duration",duration(d),"number",'required min="1" max="60" step="1"')+input("Start time (optional)","time",d.time,"time")+'</div><p class="muted">For a multi-day plan, proposed dates are possible starting dates.</p>';
 if(confirmed)form+=input("Confirmed date","date",d.date,"date","required");
 else form+=select("Scheduling","schedule",[["poll","Poll for availability"],["fixed","Use a confirmed date"]],"poll")+'<div id="poll-fields" class="field"><span>Proposed dates</span><p class="muted">Add every date the family could consider.</p><div class="date-inputs" id="date-inputs">'+(d.dates?.length?d.dates:["",""]).map(dateRow).join("")+'</div>'+button("+ Add another date","add-date","","small")+'</div><div id="fixed-fields" class="hidden">'+input("Confirmed date","date","","date")+'</div>';
 if(edit)form+='<div class="meta">'+button("Delete plan","delete-record",e.id,"danger small")+'</div>';
 modal(edit?"Edit plan":"Create a family plan",form,async f=>{
 const v=formData(f);let date=confirmed||v.schedule==="fixed"?v.date:"";let dates=date?[date]:[...new Set(new FormData(f).getAll("dates").filter(Boolean))].sort();
 if(!v.title.trim()||!dates.length)throw Error("Enter a name and at least one date.");
 const id=await writeRecord("event",{title:v.title.trim(),kind:v.kind,location:v.location.trim(),description:v.description.trim(),duration:Number(v.duration)||1,time:v.time||"",date,dates:confirmed?d.dates||[date]:dates},e?.id);state.view="event";state.eventId=id;notify(edit?"Plan updated.":"Family plan created.");
 });
}
function activityForm(eventId,a){
 const d=a?.data||{};
 modal(a?"Edit activity":"Suggest an activity",input("Activity name","title",d.title,"text","required maxlength=100 placeholder='e.g. Kayaking'")+textarea("Description","description",d.description,"maxlength=2000")+ '<div class="two">'+input("Estimated cost (USD)","cost",d.cost??0,"number",'required min="0" max="1000000" step="0.01"')+select("Cost applies to","basis",[["total","Whole group"],["person","Each participant"]],d.basis||"total")+'</div><p class="muted">Only people who vote Interested are included in shared-cost estimates.</p>'+(a?button("Delete suggestion","delete-record",a.id,"danger small"):""),async f=>{
 const v=formData(f);if(!v.title.trim())throw Error("Enter an activity name.");
 await writeRecord("activity",{event:eventId,title:v.title.trim(),description:v.description.trim(),cost:Number(v.cost),basis:v.basis},a?.id);notify(a?"Activity updated.":"Activity suggested.");
 });
}
function careForm(c){
 const d=c?.data||{};
 modal(c?"Edit childcare request":"Request childcare",input("Request title","title",d.title,"text","required maxlength=100 placeholder='e.g. Saturday afternoon'")+input("Child or children","child",d.child,"text","required maxlength=100")+input("Date","date",d.date||today(),"date","required")+'<div class="two">'+input("Start time","start",d.start||"09:00","time","required")+input("End time","end",d.end||"12:00","time","required")+'</div>'+input("Location","location",d.location,"text","maxlength=140")+textarea("Notes","description",d.description,"maxlength=2000")+(c?button("Delete request","delete-record",c.id,"danger small"):""),async f=>{
 let v=formData(f);if(!v.title.trim()||!v.child.trim())throw Error("Enter a title and child name.");if(v.end<=v.start)throw Error("End time must be after the start time (same-day requests).");
 await writeRecord("care",{...v,title:v.title.trim(),child:v.child.trim()},c?.id);state.view="care";state.filter="all";notify(c?"Request updated.":"Childcare request added.");
 });
}
function giftForm(g){
 const d=g?.data||{};
 modal(g?"Edit gift idea":"Add a wish list item",input("Gift recipient","recipient",d.recipient,"text","required maxlength=80 placeholder='e.g. Emma'")+input("Occasion","occasion",d.occasion,"text","required maxlength=80 placeholder='e.g. Christmas'")+input("Gift name","title",d.title,"text","required maxlength=120")+input("Estimated price (USD)","cost",d.cost??0,"number",'min="0" max="1000000" step="0.01"')+input("Product URL (optional)","url",d.url,"url","maxlength=1500")+textarea("Notes (size, color, preferences)","description",d.description,"maxlength=2000")+(g?button("Delete idea","delete-record",g.id,"danger small"):""),async f=>{
 const v=formData(f);if(!v.recipient.trim()||!v.occasion.trim()||!v.title.trim())throw Error("Enter a recipient, occasion and item name.");if(v.url&&!safeUrl(v.url))throw Error("Use a valid http or https product link.");
 await writeRecord("gift",{...v,title:v.title.trim(),recipient:v.recipient.trim(),occasion:v.occasion.trim(),cost:Number(v.cost||0)},g?.id);state.view="gifts";state.filter="all";notify(g?"Gift updated.":"Gift idea added.");
 });
}
function groupForm(join){
 modal(join?"Join a family":"Create a family",input("Your display name","person","", "text","required maxlength=80")+ (join?input("Invite code","code","","text","required maxlength=80 autocomplete=off"):input("Family workspace name","name","","text","required maxlength=100")),async f=>{
 const v=formData(f);const id=await result(sb.rpc(join?"fcc_join_family":"fcc_create_family",join?{p_code:v.code.trim(),p_person:v.person.trim()}:{p_name:v.name.trim(),p_person:v.person.trim()}));await loadOnline(id);state.view="home";state.eventId=null;notify("Welcome to "+state.group?.name+"!");
 });
}
function closeModal(){if(dialog.open)dialog.close();modalHandler=null}
async function onVote(b){
 const {id,kind,date,value}=b.dataset;
 const ref=get(id);if(!ref)throw Error("This item no longer exists.");
 if(kind==="datevote"&&(ref.data.date||!ref.data.dates.includes(date)))throw Error("This poll has changed. Refresh it.");
 const voteId=kind==="datevote"?"datevote:"+id+":"+date+":"+state.user.id:kind+":"+id+":"+state.user.id;
 const existing=get(voteId);
 if(existing?.data.value===value){await removeRecord(voteId);notify("Vote cleared.");}
 else{await writeRecord(kind,kind==="datevote"?{event:id,date,value}:{ref:id,value},voteId);notify("Response saved.");}
 render();
}
async function login(f){
 let v=formData(f);$("#auth-error").textContent="";
 const submit=f.querySelector('button[type="submit"]');submit.disabled=true;
 try{
 let data=await result(state.authMode==="signup"?sb.auth.signUp({email:v.email,password:v.password,options:{emailRedirectTo:location.origin+location.pathname}}):sb.auth.signInWithPassword({email:v.email,password:v.password}));
 if(!data.session){renderAuth("Check your email to confirm your account, then sign in.");return}
 state.user=data.session.user;await loadOnline();render();
 }catch(e){$("#auth-error").textContent=e.message}finally{submit.disabled=false}
}
async function action(b){
 let a=b.dataset.action,id=b.dataset.id;
 switch(a){
 case "nav": nav(id);return;
 case "open-event":nav("event",id);return;
 case "filter":state.filter=id;render();return;
 case "refresh":await refresh();return;
 case "new-event":eventForm();return;
 case "edit-event":eventForm(get(id));return;
 case "new-activity":activityForm(id);return;
 case "edit-activity":{let r=get(id);activityForm(r.data.event,r);return}
 case "new-care":careForm();return;
 case "edit-care":careForm(get(id));return;
 case "new-gift":giftForm();return;
 case "edit-gift":giftForm(get(id));return;
 case "close-modal":closeModal();return;
 case "add-date":$("#date-inputs").insertAdjacentHTML("beforeend",dateRow());return;
 case "remove-date":if($("#date-inputs").children.length>1)b.closest(".date-row").remove();else notify("At least one date is required.",true);return;
 case "vote":await onVote(b);return;
 case "finalize":{const e=get(id),d=b.dataset.date;if(!e||!canEdit(e))throw Error("Only the organizer or family admin can confirm the date.");if(!confirm("Confirm "+dateRange(e.data,d)+" for "+e.data.title+"? This closes the date poll."))return;await writeRecord("event",{...e.data,date:d},id);notify("Date confirmed!");render();return}
 case "claim-care":await writeRecord("careclaim",{ref:id},"careclaim:"+id,{claim:true});notify("Childcare request covered.");render();return;
 case "release-care":if(confirm("Release this childcare commitment?")){await removeRecord("careclaim:"+id);notify("Request reopened.");render()}return;
 case "claim-gift":await writeRecord("giftclaim",{ref:id,status:"reserved"},"giftclaim:"+id,{claim:true});notify("Gift reserved!");render();return;
 case "release-gift":if(confirm("Release this gift so someone else can reserve it?")){await removeRecord("giftclaim:"+id);notify("Gift released.");render()}return;
 case "gift-purchase":{const r=giftClaim(id);await writeRecord("giftclaim",{ref:id,status:r.data.status==="purchased"?"reserved":"purchased"},r.id);notify("Gift status updated.");render();return}
 case "delete-record":{let r=get(id);if(!r||!canEdit(r))throw Error("You cannot remove this item.");if(!confirm("Delete this item? This cannot be undone."))return;await removeRecord(id);closeModal();if(r.type==="event")nav("events");else render();notify("Item removed.");return}
 case "month-prev":state.month=new Date(state.month.getFullYear(),state.month.getMonth()-1,1);render();return;
 case "month-next":state.month=new Date(state.month.getFullYear(),state.month.getMonth()+1,1);render();return;
 case "month-today":state.month=new Date(new Date().getFullYear(),new Date().getMonth(),1);render();return;
 case "auth-mode":state.authMode=id;renderAuth();return;
 case "reset-password":{let email=$("#email")?.value;if(!email||!$("#email").checkValidity())throw Error("Enter your email first.");await result(sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname}));notify("If an account exists, check your email for a reset link.");return}
 case "create-group":groupForm(false);return;
 case "join-group":groupForm(true);return;
 case "edit-name":modal("Edit your name",input("Display name","name",myName(),"text","required maxlength=80"),async f=>{let n=formData(f).name.trim();if(!n)throw Error("Name cannot be blank.");await result(sb.from("family_memberships").update({name:n}).eq("group_id",state.group.id).eq("user_id",state.user.id).select("user_id").single());await loadOnline();notify("Name updated.")});return;
 case "copy-code":try{await navigator.clipboard.writeText(state.group.invite_code);notify("Invite code copied.")}catch{notify("Select and copy the displayed code manually.",true)}return;
 case "rotate-code":if(confirm("Replace the invite code? Existing members remain in the family; old codes stop working.")){await result(sb.rpc("fcc_rotate_invite",{p_group:state.group.id}));await loadOnline();render();notify("New invite code created.")}return;
 case "signout":await result(sb.auth.signOut());state.user=null;state.group=null;state.groups=[];state.records=[];state.members=[];state.view="home";render();return;
 case "reset-demo":if(confirm("Reset all local demo data?")){localStorage.removeItem(DEMO_KEY);loadDemo();nav("home");notify("Demo reset.")}return;
 }
}
document.addEventListener("click",async event=>{
 let b=event.target.closest("[data-action]");if(!b||b.disabled)return;
 let a=b.dataset.action;if(["vote","finalize","claim-care","release-care","claim-gift","release-gift","gift-purchase","delete-record","rotate-code","refresh","signout"].includes(a))b.disabled=true;
 try{await action(b)}catch(e){notify(e.message||"Something went wrong.",true);if(online&&["claim-care","claim-gift"].includes(a))await refresh(true)}finally{b.disabled=false}
});
document.addEventListener("change",async event=>{
 const el=event.target;
 if(el.id==="demo-user"||el.id==="demo-profile"){demo.user=el.value;state.user={id:el.value};persistDemo();render();notify("Now acting as "+myName());}
 if(el.id==="select-group"){try{await loadOnline(el.value);nav("home")}catch(e){notify(e.message,true)}}
 if(el.name==="schedule"){
 const poll=el.value==="poll";$("#poll-fields").classList.toggle("hidden",!poll);$("#fixed-fields").classList.toggle("hidden",poll);$("#poll-fields").querySelectorAll("input").forEach(i=>{i.required=poll;i.disabled=!poll});$("#fixed-fields input").required=!poll;$("#fixed-fields input").disabled=poll;
 }
});
document.addEventListener("submit",async event=>{
 const f=event.target;if(f.id==="auth-form"){event.preventDefault();await login(f);return}
 if(f.id!=="modal-form")return;event.preventDefault();const submit=f.querySelector('button[type="submit"]');submit.disabled=true;$("#form-error").textContent="";
 try{await modalHandler(f);closeModal();render()}catch(e){$("#form-error").textContent=e.message||"Could not save."}finally{submit.disabled=false}
});
dialog.addEventListener("close",()=>{modalHandler=null});
window.addEventListener("storage",e=>{if(!online&&e.key===DEMO_KEY&&!dialog.open){let old=state.user.id;demo=readDemo();state.records=demo.records;state.user={id:old};render()}});
async function boot(){
 if(!online){loadDemo();render();return}
 try{
 await loadSDK();sb=window.supabase.createClient(config.supabaseUrl.trim(),config.supabaseKey.trim());
 const recovery=location.hash.includes("type=recovery");
 const {session}=await result(sb.auth.getSession());state.user=session?.user||null;if(state.user)await loadOnline();render();initialized=true;
 if(recovery&&session)modal("Set a new password",input("New password","password","","password","required minlength=6 autocomplete=new-password"),async f=>{await result(sb.auth.updateUser({password:formData(f).password}));notify("Password updated.")});
 sb.auth.onAuthStateChange((event,session)=>{setTimeout(async()=>{
 try{
 if(event==="PASSWORD_RECOVERY"){state.user=session?.user;modal("Set a new password",input("New password","password","","password","required minlength=6 autocomplete=new-password"),async f=>{await result(sb.auth.updateUser({password:formData(f).password}));await loadOnline();notify("Password updated.")});return}
 if(event==="SIGNED_OUT"&&state.user){closeModal();state.user=null;state.group=null;state.records=[];state.members=[];state.groups=[];render()}
 if(event==="SIGNED_IN"&&session?.user&&state.user?.id!==session.user.id){state.user=session.user;await loadOnline();render()}
 }catch(e){notify(e.message,true)}
 },0)});
 setInterval(()=>{if(!document.hidden&&!dialog.open)refresh(true)},20000);window.addEventListener("focus",()=>{if(!dialog.open)refresh(true)});
 }catch(e){app.innerHTML='<div class="auth-layout"><div class="auth-card"><h1>Could not connect</h1><p>'+esc(e.message)+'</p><button class="btn primary" onclick="location.reload()">Retry</button><p class="muted" style="margin-top:12px">Check config.js and your Supabase setup. To use the local demo, clear both configuration values.</p></div></div>';}
}
boot();
})();
