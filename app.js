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

const views = [["home","Overview","⌂"],["family","Families","☻"],["events","Plans","◫"],["calendar","Calendar","▦"],["gifts","Gifts","🎁"],["care","Childcare","♡"]];
const config = window.FAMILY_CONFIG || {};
const online = !!(config.supabaseUrl?.trim() && config.supabaseKey?.trim());
const DEMO_KEY="family-command-center-demo-v2";
const demoMembers=[{user_id:"jordan",name:"Jordan Frase",role:"admin"},{user_id:"alex",name:"Alex Frase",role:"member"},{user_id:"morgan",name:"Morgan Frase",role:"member"},{user_id:"sam",name:"Sam Frase",role:"member"}];
let state={view:"home",eventId:null,detailGroup:null,filter:"all",scope:"all",occasionFilter:"all",groups:[],members:[],records:[],user:null,authMode:"signin",month:new Date(new Date().getFullYear(),new Date().getMonth(),1),loading:false};
let sb, refreshing=false, toastTimer, modalHandler, initialized=false, loadVersion=0;
const notify=(msg,err=false)=>{toastEl.textContent=msg;toastEl.className="show"+(err?" error-toast":"");clearTimeout(toastTimer);toastTimer=setTimeout(()=>toastEl.className="",4200)};
const groupById=id=>state.groups.find(g=>g.id===id);
const groupName=id=>{const g=groupById(id);if(!g)return "Family group";return state.groups.filter(x=>norm(x.name)===norm(g.name)).length>1?g.name+" · "+shortId(id):g.name};
const membersOf=gid=>state.members.filter(m=>m.group_id===gid);
const norm=n=>String(n||"").trim().replace(/\s+/g," ").toLowerCase();
const memberOf=(gid,id=state.user?.id)=>membersOf(gid).find(m=>m.user_id===id);
const shortId=id=>String(id||"").slice(-6);
function nameOf(id,gid,former){
 const m=memberOf(gid,id);
 if(!m)return (former?former+" (former member)":"Former member")+" · "+shortId(id);
 const dup=membersOf(gid).filter(x=>norm(x.name)===norm(m.name));
 if(dup.length<2)return m.name;
 const suffix=dup.filter(x=>shortId(x.user_id)===shortId(id)).length>1?id:shortId(id);
 return m.name+" · "+suffix;
}
const displayOf=(r)=>nameOf(r.owner_id,r.group_id,r.data?.former_name);
const me=gid=>memberOf(gid);
const myName=()=>state.groups.length===1?me(state.groups[0].id)?.name||"there":state.groups.length?me(state.groups[0].id)?.name.split(/\s+/)[0]||"there":"there";
const admin=gid=>me(gid)?.role==="admin";
const own=r=>r?.owner_id===state.user?.id;
const voteTypes=["datevote","activityvote","rsvp"];
const canEdit=r=>!!r&&(own(r)||(admin(r.group_id)&&!voteTypes.includes(r.type)));
const records=(t,gid)=>state.records.filter(r=>r.type===t&&(!gid||r.group_id===gid));
const scoped=t=>records(t,state.scope==="all"?undefined:state.scope);
const get=(id,gid)=>state.records.find(r=>r.id===id&&(!gid||r.group_id===gid));
const related=(type,key,id,gid)=>records(type,gid).filter(r=>r.data[key]===id);
const liveResponses=(type,key,id,gid)=>related(type,key,id,gid).filter(v=>memberOf(gid,v.owner_id));
const defaultGroup=()=>state.scope!=="all"&&groupById(state.scope)?state.scope:state.view==="group"&&groupById(state.detailGroup)?state.detailGroup:state.groups.length===1?state.groups[0].id:"";
const attr=gid=>'data-group="'+esc(gid||"")+'"';
const button=(label,action,id="",cls="",extra="")=>'<button type="button" class="btn '+cls+'" data-action="'+action+'" data-id="'+esc(id)+'" '+extra+'>'+label+'</button>';
const status=(label,cls="")=>'<span class="status '+cls+'">'+esc(label)+'</span>';
const empty=(title,body)=>'<div class="empty"><strong>'+esc(title)+'</strong>'+esc(body)+'</div>';
const avatar=n=>'<span class="avatar" aria-hidden="true">'+esc(initials(n))+'</span>';
const eventSort=(a,b)=>(a.data.date||a.data.dates?.[0]||"9999").localeCompare(b.data.date||b.data.dates?.[0]||"9999");
const voteLabel={yes:"Yes",maybe:"Maybe",no:"No"};
const actLabel={yes:"Interested",maybe:"Maybe",no:"Pass"};
const rsvpLabel={yes:"Going",maybe:"Maybe",no:"Can't go"};
const eventDates=e=>e.data.date?[e.data.date]:e.data.dates||[];
const careClaim=(id,gid)=>get("careclaim:"+id,gid);
const giftClaim=(id,gid)=>get("giftclaim:"+id,gid);
const localRecord=(id,type,owner_id,data,group_id="demo")=>({id,type,owner_id,group_id,data,created_at:new Date().toISOString()});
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
 rs.push(localRecord("demo-lake","event","jordan",{title:"Cabin weekend",kind:"Trip",date:offset(24),dates:[offset(24)],duration:3,location:"Lakeside",description:"A second group's plan."},"lake"));
 return {user:"jordan",records:rs,groups:[{id:"demo",name:"Frase Family",invite_code:"DEMO-FAMILY"},{id:"lake",name:"Lake Crew",invite_code:"DEMO-LAKE"}],members:[...demoMembers.map(m=>({...m,group_id:"demo"})),...demoMembers.map(m=>({...m,name:m.name.split(" ")[0],group_id:"lake"}))]};
}
let demo;

function readDemo(){try{const d=JSON.parse(localStorage.getItem(DEMO_KEY));if(d&&Array.isArray(d.records)&&Array.isArray(d.groups)&&Array.isArray(d.members))return d;}catch{}return seed();}
function persistDemo(){try{localStorage.setItem(DEMO_KEY,JSON.stringify(demo))}catch(e){notify("Browser storage is unavailable; changes will last only until refresh.",true)}}
function hydrateDemo(){
 state.user={id:demoMembers.some(m=>m.user_id===demo.user)?demo.user:"jordan"};
 const memberships=demo.members.filter(m=>m.user_id===state.user.id);
 state.groups=demo.groups.filter(g=>memberships.some(m=>m.group_id===g.id)).map(g=>({...g,role:memberships.find(m=>m.group_id===g.id).role}));
 const ids=new Set(state.groups.map(g=>g.id));
 state.records=demo.records.filter(r=>ids.has(r.group_id));
 state.members=demo.members.filter(m=>ids.has(m.group_id));
 if(state.scope!=="all"&&!ids.has(state.scope))state.scope="all";
 if(state.detailGroup&&!ids.has(state.detailGroup)){state.detailGroup=null;state.view="family";}
}
function loadDemo(){demo=readDemo();hydrateDemo();persistDemo();}
async function result(p){const {data,error}=await p;if(error)throw new Error(error.message||"Request failed");return data}
async function loadSDK(){if(window.supabase?.createClient)return;await new Promise((resolve,reject)=>{let s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";s.onload=resolve;s.onerror=()=>reject(new Error("Cannot load Supabase. Check your internet connection."));document.head.appendChild(s)});if(!window.supabase?.createClient)throw Error("Supabase client unavailable.")}
async function readAllRecords(group){
 const rows=[];for(let start=0;;start+=500){const batch=await result(sb.from("family_records").select("*").eq("group_id",group).order("created_at").order("id").range(start,start+499));rows.push(...batch);if(batch.length<500)return rows}
}

async function loadOnline(){
 const version=++loadVersion,userId=state.user?.id;
 if(!userId)return;
 const memberships=await result(sb.from("family_memberships").select("group_id, role, name, family_groups(id,name,invite_code)").eq("user_id",userId));
 const groups=memberships.filter(m=>m.family_groups).map(m=>({...m.family_groups,role:m.role,my_name:m.name})).sort((a,b)=>a.name.localeCompare(b.name));
 const results=await Promise.all(groups.map(async g=>({
  members:await result(sb.from("family_memberships").select("group_id,user_id,name,role").eq("group_id",g.id).order("name")),
  records:await readAllRecords(g.id)
 })));
 // A refresh started earlier must not overwrite a newer account/group snapshot.
 if(version!==loadVersion||state.user?.id!==userId)return;
 state.groups=groups;state.members=results.flatMap(r=>r.members);state.records=results.flatMap(r=>r.records);
 if(state.scope!=="all"&&!groupById(state.scope))state.scope="all";
 if(state.detailGroup&&!groupById(state.detailGroup)){state.detailGroup=null;state.view="family";}
}
async function refresh(quiet=false){
 if(refreshing||!state.user||!online)return;
 refreshing=true;try{await loadOnline();if(!dialog.open)render();if(!quiet)notify("Your family plans are up to date.");}catch(e){if(!quiet)notify(e.message,true)}finally{refreshing=false}
}
async function writeRecord(type,data,id=uid(),options={}){
 const gid=options.group||defaultGroup()||get(id)?.group_id;
 if(!groupById(gid)||!state.user)throw Error("Choose a family group first.");
 const old=get(id,gid);
 if(options.claim&&old)throw Error("Someone already reserved this. Refresh and check the current status.");
 if(old&&!canEdit(old))throw Error("You cannot change this person's response.");
 const row={id,group_id:gid,type,owner_id:old?.owner_id||state.user.id,data};
 if(online){
 if(old){await result(sb.from("family_records").update({data}).eq("group_id",gid).eq("id",id).select("id").single())}
 else {await result(sb.from("family_records").insert(row))}
 await loadOnline();
 }else{
 if(old)Object.assign(old,{data});
 else demo.records.push({...row,created_at:new Date().toISOString()});
 hydrateDemo();persistDemo();
 }
 return id;
}
async function removeRecord(id,gid){
 const old=get(id,gid);if(!old)return;if(!canEdit(old))throw Error("Only the owner or family admin can remove this.");
 gid=old.group_id;
 if(online){
 await result(sb.from("family_records").delete().eq("group_id",gid).eq("id",id).select("id").single());await loadOnline();
 }else{let removed=new Set([id]);let changed=true;
 while(changed){changed=false;for(const r of demo.records){if(r.group_id!==gid||removed.has(r.id))continue;if((r.data.ref&&removed.has(r.data.ref))||((r.type==="activity"||r.type==="datevote")&&r.data.event&&removed.has(r.data.event))){removed.add(r.id);changed=true}}}
 demo.records=demo.records.filter(r=>r.group_id!==gid||!removed.has(r.id));hydrateDemo();persistDemo()}
}
function nav(view,id=null,gid=null,scope="all"){
 state.view=view;state.eventId=view==="event"?id:null;state.detailGroup=gid;state.filter="all";state.scope=scope;state.occasionFilter="all";render();window.scrollTo({top:0,behavior:"instant"});
}
function navHtml(mobile=false){return views.map(([key,label,icon])=>'<button type="button" data-action="nav" data-id="'+key+'" class="'+(state.view===key||(key==="events"&&state.view==="event")||(key==="family"&&state.view==="group")?"active":"")+'" aria-label="'+esc(label)+'"><span class="nav-icon" aria-hidden="true">'+icon+'</span>'+ (mobile&&key==="home"?"Home":label)+'</button>').join("")}

function shell(content){
 const n=myName();
 return '<div class="shell"><aside class="sidebar"><div class="brand"><div class="brand-mark">F</div><div><strong>Family Command Center</strong><small>'+state.groups.length+' family group'+(state.groups.length===1?"":"s")+'</small></div></div><nav class="nav" aria-label="Main navigation">'+navHtml()+'</nav><div class="sidebar-bottom"><div class="profile">'+avatar(n)+'<div class="profile-text"><strong>'+esc(n)+'</strong>'+(online?'<small>Signed in</small>':'<select id="demo-user" aria-label="Demo family member">'+demoMembers.map(m=>'<option value="'+m.user_id+'" '+(state.user.id===m.user_id?"selected":"")+'>'+esc(m.name)+'</option>').join("")+'</select>')+'</div></div><div class="account-controls">'+(online?button("↻ Refresh","refresh","","subtle small")+button("Sign out","signout","","subtle small"):status("Local demo","neutral"))+'</div></div></aside><main class="main">'+content+'</main></div><nav class="mobile-nav" aria-label="Mobile navigation">'+navHtml(true)+'</nav>';
}
function groupChip(gid,clickable=false){
 const name=groupName(gid);
 return clickable?'<button class="group-chip" type="button" data-action="open-group" data-id="'+esc(gid)+'">'+esc(name)+'</button>':'<span class="group-chip">'+esc(name)+'</span>';
}
function scopePicker(){
 return '<div class="scope-row"><label for="group-scope">Family group</label><select id="group-scope" aria-label="Filter by family group"><option value="all" '+(state.scope==="all"?"selected":"")+'>All families</option>'+state.groups.map(g=>'<option value="'+esc(g.id)+'" '+(state.scope===g.id?"selected":"")+'>'+esc(groupName(g.id))+'</option>').join("")+'</select></div>';
}
function groupBtn(label,a,r,cls="",extra=""){return button(label,a,r.id,cls,attr(r.group_id)+" "+extra)}
const personalName=m=>nameOf(m.user_id,m.group_id);
function pageHead(title,desc,action=""){return '<div class="page-head"><div><h1>'+esc(title)+'</h1><p>'+esc(desc)+'</p></div>'+action+'</div>'}
function panel(title,body,action="",sub=""){return '<section class="panel"><div class="panel-head"><div><h2>'+esc(title)+'</h2>'+(sub?'<p class="muted">'+esc(sub)+'</p>':"")+'</div>'+action+'</div>'+body+'</section>'}

function pollTally(e,d){const vs=liveResponses("datevote","event",e.id,e.group_id).filter(v=>v.data.date===d);return {yes:vs.filter(v=>v.data.value==="yes"),maybe:vs.filter(v=>v.data.value==="maybe"),no:vs.filter(v=>v.data.value==="no"),all:vs}}
function eventRow(e){
 const d=e.data,day=d.date||d.dates?.[0];
 return '<div class="event-row"><div class="date-tile"><span>'+esc(day?fmtDate(day,{month:"short"}):"TBD")+'</span><strong>'+esc(day?dateObj(day).getDate():"—")+'</strong></div><div class="grow"><div class="row-heading">'+groupChip(e.group_id)+'</div><h3>'+esc(d.title)+'</h3><p>'+esc(d.date?d.kind+(duration(d)>1?" · "+dateRange(d):"")+(d.time?" · "+timeText(d.time):"")+(d.location?" · "+d.location:""):d.kind+" · "+(d.dates?.length||0)+" proposed dates")+'</p></div>'+status(d.date?"Scheduled":"Date poll",d.date?"":"poll")+groupBtn("View →","open-event",e,"small")+'</div>';
}
function actionItem(icon,title,desc,a,id="",gid=""){return '<button class="action-item" data-action="'+a+'" data-id="'+esc(id)+'" '+attr(gid)+'><span class="symbol">'+icon+'</span><span class="grow"><strong>'+esc(title)+'</strong><small>'+esc(desc)+'</small></span><span class="chevron">›</span></button>'}
function quickActions(gid=""){
 return '<div class="quick-grid">'+actionItem("◫","Plan an event","Trips, holidays, birthdays","new-event","",gid)+actionItem("♡","Request childcare","A date and time within a family","new-care","",gid)+actionItem("🎁","Add a gift idea","Wishlist, price and occasion","new-gift","",gid)+(gid?actionItem("▦","View group calendar","All dates for this group","group-nav","calendar",gid):actionItem("☻","Create or join a family","Manage your groups","nav","family"))+'</div>';
}
function overview(){
 const es=records("event").sort(eventSort),confirmed=es.filter(e=>upcoming(e.data)),polls=es.filter(e=>!e.data.date),cares=records("care").filter(c=>c.data.date>=today()&&!careClaim(c.id,c.group_id)),gifts=records("gift").filter(g=>!giftClaim(g.id,g.group_id));
 const unanswered=polls.filter(e=>(e.data.dates||[]).some(d=>!get("datevote:"+e.id+":"+d+":"+state.user.id,e.group_id)));
 const missingRsvp=confirmed.filter(e=>!get("rsvp:"+e.id+":"+state.user.id,e.group_id));
 const now=new Date();
 const stat=(label,num,sub,icon,view)=>'<button class="stat" data-action="nav" data-id="'+view+'"><span class="stat-top"><span>'+label+'</span><span class="stat-icon">'+icon+'</span></span><strong>'+num+'</strong><small>'+sub+'</small></button>';
 let tasks=unanswered.slice(0,4).map(e=>actionItem("◷","Vote on "+e.data.title,groupName(e.group_id)+" · Availability needed","open-event",e.id,e.group_id));
 tasks.push(...missingRsvp.slice(0,3).map(e=>actionItem("✓","RSVP · "+e.data.title,groupName(e.group_id)+" · "+shortDate(e.data.date),"open-event",e.id,e.group_id)));
 const careTasks=cares.slice(0,3).map(c=>actionItem("♡",c.data.title,groupName(c.group_id)+" · "+shortDate(c.data.date),"group-nav","care",c.group_id));
 const giftTasks=gifts.slice(0,3).map(g=>actionItem("🎁",g.data.title,groupName(g.group_id)+" · "+g.data.recipient,"group-nav","gifts",g.group_id));
 return '<div class="page-head overview-head"><div><span class="eyebrow">'+esc(now.toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"}))+'</span><h1>Hi, '+esc(myName().split(" ")[0])+'!</h1><p>Here is what is happening '+(state.groups.length===0?'as you get started.':state.groups.length===1?'in your family group.':'across your '+state.groups.length+' family groups.')+'</p></div></div>'+
 '<section class="quick-section"><h2>Quick actions</h2>'+quickActions()+'</section>'+
 '<div class="stats">'+stat("Scheduled plans",confirmed.length,"Coming up","▦","events")+stat("Active date polls",polls.length,unanswered.length+" need your vote","◷","events")+stat("Childcare needed",cares.length,"Open requests","♡","care")+stat("Gift ideas",gifts.length,"Not yet reserved","🎁","gifts")+'</div>'+
 '<div class="dashboard-grid"><div class="stack">'+panel("Coming up",confirmed.length?confirmed.slice(0,5).map(eventRow).join(""):empty("Nothing scheduled yet","Create a plan or settle a date poll."),button("All plans →","nav","events","subtle small"))+panel("Finding a date",polls.length?polls.slice(0,5).map(eventRow).join(""):empty("No active polls","Start a plan to ask when everyone is free."))+'</div><div class="stack">'+panel("Needs your response",tasks.length?'<div class="action-list">'+tasks.join("")+'</div>':empty("All caught up!","Check back when new plans appear."))+panel("Everyday help",careTasks.length||giftTasks.length?'<div class="action-list">'+careTasks.concat(giftTasks).join("")+'</div>':empty("Nothing waiting","No open childcare requests or gift ideas."), "", "Childcare and gift coordination")+'</div></div>';
}
function planCard(e){
 const d=e.data, vs=liveResponses("datevote","event",e.id,e.group_id).filter(v=>(d.dates||[]).includes(v.data.date)), respondents=new Set(vs.map(v=>v.owner_id)).size, rsvps=liveResponses("rsvp","ref",e.id,e.group_id).filter(r=>r.data.value==="yes").length;
 return '<article class="plan-card"><div class="card-top"><div class="type-icon">'+(types[d.kind]||"📌")+'</div><div class="grow"><div class="row-heading">'+groupChip(e.group_id,true)+'</div><div class="eyebrow">'+esc(d.kind)+'</div><h2>'+esc(d.title)+'</h2><div class="meta">'+(d.date?esc(dateRange(d)+(d.time?" · "+timeText(d.time):"")):esc((d.dates||[]).length+" date options"))+(d.location?" · "+esc(d.location):"")+'</div></div>'+status(d.date?"Scheduled":"Polling",d.date?"":"poll")+'</div>'+(d.description?'<p>'+esc(d.description)+'</p>':"")+'<div class="card-footer"><span class="meta">'+esc(d.date?rsvps+" going · "+related("activity","event",e.id,e.group_id).length+" activities":respondents+" of "+membersOf(e.group_id).length+" responded")+'</span>'+groupBtn("Open plan →","open-event",e,"primary small")+'</div></article>'
}
function plans(){
 const all=scoped("event").sort(eventSort),f=state.filter,shown=all.filter(e=>f==="all"||(f==="poll"&&!e.data.date)||(f==="scheduled"&&upcoming(e.data))||(f==="past"&&e.data.date&&!upcoming(e.data)));
 return pageHead("Family plans","Big events, trips and celebrations across your families.",button("+ New plan","new-event","","primary",attr(defaultGroup())))+scopePicker()+'<div class="tabs">'+[["all","All plans"],["poll","Date polls"],["scheduled","Upcoming"],["past","Past"]].map(([v,l])=>'<button class="tab '+(v===f?"active":"")+'" data-action="filter" data-id="'+v+'">'+l+'</button>').join("")+'</div>'+(shown.length?'<div class="cards">'+shown.map(planCard).join("")+'</div>':empty("No plans here yet","Create a new plan or try a different family or tab."));
}

function voteButtons(type,id,current,labels,date="",gid=""){
 return '<div class="vote-buttons">'+Object.entries(labels).map(([value,l])=>'<button type="button" class="vote '+value+(value===current?" selected":"")+'" aria-pressed="'+(value===current)+'" data-action="vote" data-kind="'+type+'" data-id="'+esc(id)+'" '+attr(gid)+' data-date="'+esc(date)+'" data-value="'+value+'">'+esc(l)+'</button>').join("")+'</div>'
}
function responseRoster(vs,labels,gid){
 const rows=membersOf(gid).map(m=>{const v=vs.find(r=>r.owner_id===m.user_id)?.data.value;const n=personalName(m);return '<div class="response-person">'+avatar(n)+'<span class="grow"><strong>'+esc(n)+'</strong>'+(m.user_id===state.user.id?' <small>(you)</small>':'')+'</span>'+status(v?labels[v]:"No response",v==="yes"?"":v==="maybe"?"wait":v==="no"?"no":"neutral")+'</div>'});
 return '<div class="response-roster">'+rows.join("")+'</div>';
}
function voterLines(vs,labels,gid){
 return Object.keys(labels).map(k=>{const arr=vs.filter(v=>v.data.value===k);return arr.length?'<div class="name-line"><strong>'+esc(labels[k])+':</strong> <span class="voter-names">'+arr.map(v=>'<span class="voter-chip">'+esc(displayOf(v))+(v.owner_id===state.user.id?' (you)':'')+'</span>').join("")+'</span></div>':""}).join("");
}
function tallyBar(yes,maybe,no,total){return '<div class="bar" aria-hidden="true"><span style="background:#71a47d;width:'+100*yes/Math.max(1,total)+'%"></span><span style="background:#e0b765;width:'+100*maybe/Math.max(1,total)+'%"></span><span style="background:#cf8585;width:'+100*no/Math.max(1,total)+'%"></span></div>'}
function pollOption(e,d,best){
 const gid=e.group_id,t=pollTally(e,d),mine=get("datevote:"+e.id+":"+d+":"+state.user.id,gid)?.data.value,total=membersOf(gid).length;
 return '<article class="poll-option"><header><strong>'+esc(dateRange(e.data,d))+'</strong>'+(best&&t.yes.length+t.maybe.length>0?status("Most support"):"")+'</header>'+tallyBar(t.yes.length,t.maybe.length,t.no.length,total)+'<div class="poll-summary">'+status(t.yes.length+" yes")+status(t.maybe.length+" maybe","poll")+status(t.no.length+" no","no")+status(Math.max(0,total-t.all.length)+" pending","neutral")+'</div>'+voterLines(t.all,voteLabel,gid)+'<div class="card-footer"><div><small>Your vote</small>'+voteButtons("datevote",e.id,mine,voteLabel,d,gid)+'</div>'+(canEdit(e)?groupBtn("Set this date","finalize",e,"small primary",'data-date="'+esc(d)+'"'):"")+'</div></article>'
}
function activityCard(a){
 const d=a.data,gid=a.group_id,vs=liveResponses("activityvote","ref",a.id,gid),yes=vs.filter(r=>r.data.value==="yes"),mine=get("activityvote:"+a.id+":"+state.user.id,gid)?.data.value,n=yes.length;
 const estimate=d.basis==="person"?(n?money(d.cost)+" per interested person · "+money(d.cost*n)+" estimated total":money(d.cost)+" per person"):(n?money(d.cost/n)+" estimated per interested person":"No one interested yet — share calculated once someone votes.");
 return '<article class="activity"><div class="card-top"><div class="grow"><h3>'+esc(d.title)+'</h3><div class="meta">Suggested by '+esc(displayOf(a))+'</div></div><div class="money">'+money(d.cost)+'<small>'+ (d.basis==="person"?"per person":"group total")+'</small></div></div>'+(d.description?'<p>'+esc(d.description)+'</p>':"")+'<div class="split">'+esc(estimate)+'</div><div class="poll-summary">'+status(n+" interested")+status(vs.filter(v=>v.data.value==="maybe").length+" maybe","poll")+status(vs.filter(v=>v.data.value==="no").length+" passed","neutral")+'</div>'+voterLines(vs,actLabel,gid)+'<div class="card-footer">'+voteButtons("activityvote",a.id,mine,actLabel,"",gid)+(canEdit(a)?groupBtn("Edit","edit-activity",a,"small"):"")+'</div></article>'
}
function eventDetail(){
 const e=get(state.eventId,state.detailGroup);if(!e||e.type!=="event")return pageHead("Plan unavailable","This plan may have been removed.")+button("Back to plans","nav","events","primary");
 const gid=e.group_id,d=e.data,dates=d.dates||[],activities=related("activity","event",e.id,gid),rsvps=liveResponses("rsvp","ref",e.id,gid),mine=get("rsvp:"+e.id+":"+state.user.id,gid)?.data.value;
 let content='<div class="breadcrumb">'+button("← Plans","nav","events","subtle small")+' '+groupChip(gid,true)+'</div><section class="detail-hero"><div class="card-top"><div class="grow"><div class="eyebrow">'+esc(d.kind)+'</div><h1>'+esc(d.title)+'</h1><div class="meta">'+status(d.date?"Scheduled":"Date poll open",d.date?"":"poll")+(d.date?'<strong>'+esc(dateRange(d)+(d.time?' · '+timeText(d.time):''))+'</strong>':"")+(d.location?" · "+esc(d.location):"")+' · Organized by '+esc(displayOf(e))+'</div></div>'+(canEdit(e)?groupBtn("Edit plan","edit-event",e):"")+'</div>'+(d.description?'<p>'+esc(d.description)+'</p>':"")+'<div class="identity-note">Responding as <strong>'+esc(nameOf(state.user.id,gid))+'</strong> in '+esc(groupName(gid))+'</div></section>';
 const giftCount=records("gift",gid).filter(g=>g.data.event_id===e.id).length;
 const giftPanel=panel("Gifts for this plan",'<p class="muted">'+giftCount+' gift idea'+(giftCount===1?"":"s")+' linked to '+esc(d.title)+'.</p><div class="form-actions">'+groupBtn("+ Add gift","new-gift",e,"small primary",'data-event="'+esc(e.id)+'"')+(giftCount?button("View gifts","event-gifts",e.id,"small",attr(gid)):"")+'</div>');
 if(!d.date){
 let max=Math.max(0,...dates.map(x=>{const t=pollTally(e,x);return t.yes.length*2+t.maybe.length}));
 return content+'<div class="detail-grid"><div>'+panel("Find a date",'<div class="poll-options">'+dates.map(x=>{const t=pollTally(e,x);return pollOption(e,x,t.yes.length*2+t.maybe.length===max)}).join("")+'</div>','','Respond to each date option.')+'</div><div class="stack">'+panel("Member responses",membersOf(gid).map(m=>{let n=liveResponses("datevote","event",e.id,gid).filter(v=>v.owner_id===m.user_id&&dates.includes(v.data.date)).length;let name=personalName(m);return '<div class="person">'+avatar(name)+'<div class="grow"><strong>'+esc(name)+(m.user_id===state.user.id?" (you)":"")+'</strong><small>'+n+' of '+dates.length+' answered</small></div>'+status(n===dates.length?"Done":n?"Partial":"Pending",n===dates.length?"":"wait")+'</div>'}).join(""))+giftPanel+'</div></div>';
 }
 let interested=0;activities.forEach(a=>{if(get("activityvote:"+a.id+":"+state.user.id,gid)?.data.value==="yes"){let n=liveResponses("activityvote","ref",a.id,gid).filter(v=>v.data.value==="yes").length;interested+=a.data.basis==="person"?Number(a.data.cost):Number(a.data.cost)/Math.max(1,n)}});
 return content+'<div class="detail-grid"><div class="stack">'+panel("Activities & ideas",activities.length?'<div class="activity-list">'+activities.map(activityCard).join("")+'</div>':empty("No activities yet","Nominate the first idea, with a cost estimate if there is one."),groupBtn("+ Suggest","new-activity",e,"primary small"),"Vote for what you would actually join.")+'</div><div class="stack">'+panel("RSVP",voteButtons("rsvp",e.id,mine,rsvpLabel,"",gid)+responseRoster(rsvps,rsvpLabel,gid),"",dateRange(d))+panel("Your estimated share",'<div class="money" style="text-align:left;font-size:2rem">'+money(interested)+'</div><p class="muted" style="margin-top:7px">Only includes activities you marked Interested. Estimates change as people vote; no payments are collected.</p>')+giftPanel+'</div></div>';
}

function calendar(){
 const month=state.month,y=month.getFullYear(),m=month.getMonth(),first=new Date(y,m,1),start=new Date(y,m,1-first.getDay()),days=new Date(y,m+1,0).getDate(),cells=Math.ceil((first.getDay()+days)/7)*7;
 let items=[];scoped("event").forEach(e=>(e.data.date?Array.from({length:duration(e.data)},(_,i)=>addDays(e.data.date,i)):eventDates(e)).forEach(d=>items.push({date:d,title:e.data.title,id:e.id,gid:e.group_id,action:"open-event",cls:e.data.date?"":"poll"})));
 scoped("care").forEach(c=>items.push({date:c.data.date,title:c.data.title,id:"care",gid:c.group_id,action:"group-nav",cls:"care"}));
 let html='<div class="calendar"><div class="cal-head"><h2>'+esc(month.toLocaleDateString("en-US",{month:"long",year:"numeric"}))+'</h2><div class="top-actions">'+button("‹","month-prev","","icon",'aria-label="Previous month"')+button("Today","month-today","","small")+button("›","month-next","","icon",'aria-label="Next month"')+'</div></div><div class="calendar-grid">'+["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(s=>'<div class="weekday">'+s+'</div>').join("");
 for(let i=0;i<cells;i++){let d=new Date(start);d.setDate(start.getDate()+i);let key=dateKey(d);html+='<div class="cal-cell '+(d.getMonth()!==m?"outside ":"")+(key===today()?"today":"")+'"><span class="day">'+d.getDate()+'</span>'+items.filter(e=>e.date===key).map(e=>'<button class="cal-event '+e.cls+'" data-action="'+e.action+'" data-id="'+esc(e.id)+'" '+attr(e.gid)+' title="'+esc(groupName(e.gid)+" · "+e.title)+'" aria-label="'+esc(groupName(e.gid)+" · "+e.title)+'"><small>'+esc(groupName(e.gid))+'</small>'+esc(e.title)+'</button>').join("")+'</div>'}html+='</div></div>';
 const inMonth=items.filter(i=>i.date?.startsWith(y+"-"+String(m+1).padStart(2,"0"))).sort((a,b)=>a.date.localeCompare(b.date));
 return pageHead("Calendar","Your confirmed plans, tentative dates and childcare across families.",button("+ New plan","new-event","","primary",attr(defaultGroup())))+scopePicker()+html+'<div class="legend">'+status("Scheduled")+status("Proposed date","poll")+'<span class="status care-status">Childcare</span></div><div class="calendar-agenda always">'+panel("This month",inMonth.length?'<div class="action-list">'+inMonth.map(e=>actionItem(e.cls==="care"?"♡":"▦",e.title,groupName(e.gid)+" · "+fmtDate(e.date),e.action,e.id,e.gid)).join("")+'</div>':empty("No plans this month","Try another month or start a new plan."))+'</div>';
}
function careCard(c){
 const d=c.data,gid=c.group_id,claim=careClaim(c.id,gid);
 return '<article class="plan-card"><div class="card-top"><div class="type-icon">♡</div><div class="grow"><div class="row-heading">'+groupChip(gid,true)+'</div><div class="eyebrow">'+esc(fmtDate(d.date))+'</div><h2>'+esc(d.title)+'</h2><div class="meta">'+esc(d.child)+" · "+esc(timeText(d.start))+" – "+esc(timeText(d.end))+'</div></div>'+status(claim?"Covered":"Help needed",claim?"":"wait")+'</div>'+(d.description?'<p>'+esc(d.description)+'</p>':"")+'<div class="meta">'+esc(d.location||"Location TBD")+' · Requested by '+esc(displayOf(c))+'</div>'+(claim?'<div class="split">Covered by '+esc(displayOf(claim))+'</div>':"")+'<div class="card-footer">'+(!claim?groupBtn("I can help","claim-care",c,"primary small"):canEdit(claim)?groupBtn("Release","release-care",c,"small"):"<span></span>")+(canEdit(c)?groupBtn("Edit","edit-care",c,"small"):"")+'</div></article>';
}
function care(){
 const cs=scoped("care").sort((a,b)=>a.data.date.localeCompare(b.data.date)),shown=state.filter==="open"?cs.filter(c=>!careClaim(c.id,c.group_id)):state.filter==="covered"?cs.filter(c=>careClaim(c.id,c.group_id)):cs;
 return pageHead("Childcare","Everyday requests for family help, independent of events or holidays.",button("+ Request help","new-care","","primary",attr(defaultGroup())))+scopePicker()+'<div class="tabs">'+[["all","All requests"],["open","Open"],["covered","Covered"]].map(([id,l])=>'<button class="tab '+(state.filter===id?"active":"")+'" data-action="filter" data-id="'+id+'">'+l+'</button>').join("")+'</div>'+(shown.length?'<div class="cards">'+shown.map(careCard).join("")+'</div>':empty("No childcare requests","Add a request so the family can volunteer."));
}
function occasionName(g){return get(g.data.event_id,g.group_id)?.data.title||g.data.occasion||"Other occasion"}
function occasionKey(g){return g.group_id+"|"+(g.data.event_id?"event:"+g.data.event_id:"name:"+norm(g.data.occasion))}
function giftCard(g){
 const d=g.data,gid=g.group_id,claim=giftClaim(g.id,gid),purchased=claim?.data.status==="purchased",link=safeUrl(d.url),event=d.event_id?get(d.event_id,gid):null;
 return '<article class="plan-card"><div class="card-top"><div class="type-icon">🎁</div><div class="grow"><div class="row-heading">'+groupChip(gid,true)+'</div><div class="eyebrow">'+esc(occasionName(g))+'</div><h2>'+esc(d.title)+'</h2><div class="meta">'+(Number(d.cost)>0?money(d.cost):"Price not set")+'</div></div>'+status(purchased?"Purchased":claim?"Reserved":"Unclaimed",claim?(purchased?"":"wait"):"neutral")+'</div>'+(d.description?'<p>'+esc(d.description)+'</p>':"")+(event?'<div class="meta">Linked plan: '+groupBtn(esc(event.data.title),"open-event",event,"subtle small")+'</div>':d.event_id?'<small>Original plan is no longer available.</small>':"")+(link?'<a class="btn subtle small" style="justify-self:start;padding-left:0" href="'+esc(link)+'" target="_blank" rel="noopener noreferrer">View gift ↗</a>':"")+(claim?'<div class="split">'+(purchased?"Purchased by ":"Reserved by ")+esc(displayOf(claim))+'</div>':"")+'<div class="card-footer">'+(!claim?'<div class="top-actions">'+groupBtn("Claim gift","claim-gift",g,"primary small")+groupBtn("Already bought","buy-gift",g,"small")+'</div>':canEdit(claim)?'<div class="top-actions">'+groupBtn(purchased?"Mark reserved":"Mark purchased","gift-purchase",g,"primary small")+groupBtn("Release","release-gift",g,"small")+'</div>':"<span></span>")+(canEdit(g)?groupBtn("Edit","edit-gift",g,"small"):"")+'</div></article>';
}
function gifts(){
 const gs=scoped("gift"),occasions=new Map(gs.map(g=>[occasionKey(g),groupName(g.group_id)+" · "+occasionName(g)]));
 if(state.occasionFilter!=="all"&&!occasions.has(state.occasionFilter))state.occasionFilter="all";
 const shown=gs.filter(g=>(state.occasionFilter==="all"||occasionKey(g)===state.occasionFilter)&&(state.filter==="all"||(state.filter==="available"&&!giftClaim(g.id,g.group_id))||(state.filter==="reserved"&&giftClaim(g.id,g.group_id)?.data.status==="reserved")||(state.filter==="purchased"&&giftClaim(g.id,g.group_id)?.data.status==="purchased")));
 const grouped=shown.reduce((a,g)=>{const key=JSON.stringify([g.group_id, g.data.recipient]);(a[key]??=[]).push(g);return a},Object.create(null));
 return pageHead("Gift wish lists","Claim or purchase gifts without doubling up. Link each gift to a family event or an independent occasion.",button("+ Add gift idea","new-gift","","primary",attr(defaultGroup())))+scopePicker()+'<div class="scope-row"><label for="occasion-filter">Occasion</label><select id="occasion-filter"><option value="all">All occasions</option>'+[...occasions].sort((a,b)=>a[1].localeCompare(b[1])).map(([key,label])=>'<option value="'+esc(key)+'" '+(key===state.occasionFilter?"selected":"")+'>'+esc(label)+'</option>').join("")+'</select></div><div class="tabs">'+[["all","All ideas"],["available","Unclaimed"],["reserved","Reserved"],["purchased","Purchased"]].map(([id,l])=>'<button class="tab '+(state.filter===id?"active":"")+'" data-action="filter" data-id="'+id+'">'+l+'</button>').join("")+'</div>'+(shown.length?Object.entries(grouped).map(([key,list])=>{const [gid,recipient]=JSON.parse(key);return '<section class="gift-section"><div class="panel-head"><div><h2>'+esc(recipient)+'</h2><div class="row-heading">'+groupChip(gid,true)+'</div></div><small>'+list.length+' idea'+(list.length===1?"":"s")+'</small></div><div class="cards">'+list.map(giftCard).join("")+'</div></section>'}).join(""):empty("No matching gifts","Add a gift idea or try another family or occasion."));
}
function family(){
 const groupCards=state.groups.map(g=>{
 const ms=membersOf(g.id),n=records("event",g.id).filter(e=>upcoming(e.data)||!e.data.date).length,ownMember=me(g.id),duplicate=ownMember&&ms.filter(m=>norm(m.name)===norm(ownMember.name)).length>1;
 return '<article class="plan-card group-card"><div class="card-top"><div class="type-icon group-avatar">'+esc(initials(g.name))+'</div><div class="grow"><h2>'+esc(groupName(g.id))+'</h2><div class="meta">'+ms.length+' member'+(ms.length===1?"":"s")+' · '+(g.role==="admin"?"Admin":"Member")+'</div></div></div><div class="identity-note">Your display name: <strong>'+esc(nameOf(state.user.id,g.id))+'</strong>'+(duplicate?'<div class="error">Choose a distinct display name to make your responses easier to recognize.</div>':"")+'</div><div class="mini-stats"><span><strong>'+n+'</strong> active plans</span><span><strong>'+records("care",g.id).filter(c=>!careClaim(c.id,g.id)&&c.data.date>=today()).length+'</strong> help requests</span><span><strong>'+records("gift",g.id).filter(c=>!giftClaim(c.id,g.id)).length+'</strong> unclaimed gifts</span></div><div class="card-footer">'+button("Open family →","open-group",g.id,"primary small")+button("Edit my display name","edit-name",g.id,"small")+'</div></article>';
 }).join("");
 return pageHead("Your families","Each group has its own members, plans, wish lists and childcare requests.",'<div class="top-actions">'+button("Join a family","join-group")+button("+ Create family","create-group","","primary")+'</div>')+(state.groups.length?'<div class="cards">'+groupCards+'</div>':empty("No families yet","Create a family or join using an invite code."))+'<div class="account-panel">'+(online?button("↻ Refresh all families","refresh","","small")+button("Sign out","signout","","danger small"):'<div class="field"><label for="demo-profile">Try acting as</label><select id="demo-profile">'+demoMembers.map(m=>'<option value="'+m.user_id+'" '+(m.user_id===state.user.id?"selected":"")+'>'+esc(m.name)+'</option>').join("")+'</select></div>'+button("Reset demo","reset-demo","","danger small"))+'</div>';
}
function groupDetail(){
 const g=groupById(state.detailGroup);if(!g)return pageHead("Family unavailable","You may no longer be a member.")+button("Back to families","nav","family");
 const gid=g.id,ms=membersOf(gid),es=records("event",gid).filter(e=>upcoming(e.data)||!e.data.date).sort(eventSort),dupe=ms.filter(m=>norm(m.name)===norm(me(gid)?.name)).length>1;
 const roster=ms.map(m=>'<div class="person">'+avatar(personalName(m))+'<div class="grow"><strong>'+esc(personalName(m))+(m.user_id===state.user.id?" (you)":"")+'</strong><small>'+esc(m.role==="admin"?"Admin":"Member")+'</small></div>'+(admin(gid)&&m.role!=="admin"?button("Make admin","promote-member",m.user_id,"small",attr(gid)):"")+'</div>').join("");
 return '<div class="breadcrumb">'+button("← Your families","nav","family","subtle small")+'</div>'+pageHead(groupName(g.id),ms.length+' member'+(ms.length===1?"":"s")+' · '+(g.role==="admin"?"Family admin":"Family member"))+
 '<section class="group-identity"><div><span class="eyebrow">Your display name in this family</span><h2>'+esc(nameOf(state.user.id,gid))+'</h2><p class="muted">This is the name other members see when you vote, RSVP, volunteer or claim a gift.</p>'+(dupe?'<p class="error">Another member has the same name. Please choose a distinct name.</p>':"")+'</div>'+button("Edit my name","edit-name",gid,"primary")+'</section>'+
 '<section class="quick-section"><h2>Quick actions</h2>'+quickActions(gid)+'</section><div class="dashboard-grid"><div class="stack">'+panel("Group plans",es.length?es.slice(0,5).map(eventRow).join(""):empty("Nothing planned yet","Create an event or date poll."),button("All plans →","group-nav","events","subtle small",attr(gid)))+panel("Everyday coordination",'<div class="action-list">'+actionItem("♡","Childcare","View requests in this family","group-nav","care",gid)+actionItem("🎁","Gift wish lists","View gifts from this family","group-nav","gifts",gid)+'</div>')+'</div><div class="stack">'+panel("Members",roster)+panel("Invite family members",'<p class="muted">Share the site URL and this private code with the people you want in '+esc(g.name)+'.</p><div class="code-box"><code>'+esc(g.invite_code)+'</code>'+button("Copy","copy-code",gid,"small")+'</div>'+(admin(gid)?button("Rotate invite code","rotate-code",gid,"small"):""))+panel("Membership settings",'<p class="muted">Leaving removes your access and releases open commitments. Your existing posts and purchased gifts remain.</p><div class="form-actions">'+button("Leave family","leave-group",gid,"danger")+(admin(gid)?button("Delete entire family","delete-group",gid,"danger"):"")+'</div>')+'</div></div>';
}
function render(){
 if(online&&!state.user){renderAuth();return}
 if(online&&!state.groups.length){renderOnboard();return}
 let content=({home:overview,events:plans,event:eventDetail,calendar,care,gifts,family,group:groupDetail}[state.view]||overview)();
 app.innerHTML=shell(content);
}
function renderAuth(message=""){
 app.innerHTML='<div class="auth-layout"><section class="auth-card"><div class="brand"><div class="brand-mark">F</div><div><strong>Family Command Center</strong><small>Plan together</small></div></div><h1>'+ (state.authMode==="signup"?"Create your account":"Welcome back")+'</h1><p>Use one account to join and manage multiple family groups.</p><div class="tabs"><button class="tab '+(state.authMode==="signin"?"active":"")+'" data-action="auth-mode" data-id="signin">Sign in</button><button class="tab '+(state.authMode==="signup"?"active":"")+'" data-action="auth-mode" data-id="signup">Create account</button></div><form id="auth-form" class="form-grid"><div class="field"><label for="email">Email</label><input id="email" name="email" type="email" required autocomplete="email"></div><div class="field"><label for="password">Password</label><input id="password" name="password" type="password" minlength="6" required autocomplete="'+(state.authMode==="signup"?"new-password":"current-password")+'"></div><p class="error" id="auth-error">'+esc(message)+'</p><button class="btn primary" type="submit">'+(state.authMode==="signup"?"Create account":"Sign in")+'</button>'+(state.authMode==="signin"?button("Forgot password?","reset-password","","subtle small"):"")+'</form></section></div>';
}

function renderOnboard(){
 app.innerHTML='<div class="auth-layout"><section class="auth-card"><div class="brand"><div class="brand-mark">F</div><div><strong>Family Command Center</strong><small>Plan together</small></div></div><h1>Choose your first family.</h1><p>Your account can belong to more than one family. Your display name is set separately in each group.</p><div class="form-grid">'+actionItem("＋","Create a family","Start a new private group and invite others","create-group")+actionItem("☻","Join an existing family","Use an invite code from a family member","join-group")+button("Sign out","signout","","subtle")+'</div></section></div>';
}
const KEEP_OPEN=Symbol("keep-open");
function modal(title,body,handler,submitLabel="Save"){
 modalHandler=handler;dialog.innerHTML='<div class="modal-head"><h2 id="modal-title">'+esc(title)+'</h2><button class="close" type="button" data-action="close-modal" aria-label="Close dialog">×</button></div><div class="modal-body"><form id="modal-form" class="form-grid">'+body+'<p class="error" id="form-error"></p><div class="form-actions">'+button("Cancel","close-modal")+'<button class="btn primary" type="submit">'+esc(submitLabel)+'</button></div></form></div>';
 if(!dialog.open)dialog.showModal();else dialog.querySelector("input,select,textarea")?.focus();
}
const input=(label,name,value="",type="text",attr="")=>'<div class="field"><label for="f-'+name+'">'+esc(label)+'</label><input id="f-'+name+'" name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attr+'></div>';
const textarea=(label,name,value="",attr="")=>'<div class="field"><label for="f-'+name+'">'+esc(label)+'</label><textarea id="f-'+name+'" name="'+name+'" '+attr+'>'+esc(value)+'</textarea></div>';
const select=(label,name,values,value)=>'<div class="field"><label for="f-'+name+'">'+esc(label)+'</label><select id="f-'+name+'" name="'+name+'">'+values.map(([v,l])=>'<option value="'+esc(v)+'" '+(v===value?"selected":"")+'>'+esc(l)+'</option>').join("")+'</select></div>';
const formData=f=>Object.fromEntries(new FormData(f));
const dateRow=(v="")=>'<div class="date-row"><input type="date" name="dates" value="'+esc(v)+'" required aria-label="Proposed date">'+button("×","remove-date","","icon",'aria-label="Remove date"')+'</div>';

function groupField(gid,locked=false){
 if(locked)return '<div class="identity-note">Family: <strong>'+esc(groupName(gid))+'</strong><br><small>Posting as '+esc(nameOf(state.user.id,gid))+'</small></div>';
 const preferred=gid||defaultGroup();
 return '<div class="field"><label for="f-group_id">Which family or group?</label><select id="f-group_id" name="group_id" required><option value="">Choose a family…</option>'+state.groups.map(g=>'<option value="'+esc(g.id)+'" '+(g.id===preferred?"selected":"")+'>'+esc(groupName(g.id)+" · as "+nameOf(state.user.id,g.id))+'</option>').join("")+'</select><small>This item will only be shared within the selected family.</small></div>';
}
function formGroup(v,existing){
 const gid=existing?.group_id||v.group_id;
 if(!groupById(gid))throw Error("Choose a family group.");
 return gid;
}
function eventForm(e,gid=""){
 if(!state.groups.length){groupForm(false);return}
 const d=e?.data||{},edit=!!e,confirmed=!!d.date;
 let form=groupField(e?.group_id||gid,edit)+input("Plan name","title",d.title,"text","required maxlength=100 placeholder='e.g. Family lake weekend'")+select("Type","kind",Object.keys(types).map(k=>[k,k]),d.kind||"Gathering")+input("Location (optional)","location",d.location,"text","maxlength=140 placeholder='TBD or a place'")+textarea("Details","description",d.description,"maxlength=2000")+'<div class="two">'+input("Duration in days","duration",duration(d),"number",'required min="1" max="60" step="1"')+input("Start time (optional)","time",d.time,"time")+'</div><p class="muted">For a multi-day plan, proposed dates are possible starting dates.</p>';
 if(confirmed)form+=input("Confirmed date","date",d.date,"date","required");
 else form+=select("Scheduling","schedule",[["poll","Poll for availability"],["fixed","Use a confirmed date"]],"poll")+'<div id="poll-fields" class="field"><span>Proposed dates</span><div class="date-inputs" id="date-inputs">'+(d.dates?.length?d.dates:["",""]).map(dateRow).join("")+'</div>'+button("+ Add another date","add-date","","small")+'</div><div id="fixed-fields" class="hidden">'+input("Confirmed date","date","","date")+'</div>';
 if(edit)form+=groupBtn("Delete plan","delete-record",e,"danger small");
 modal(edit?"Edit plan":"Create a family plan",form,async f=>{
 const v=formData(f),group=formGroup(v,e);let date=confirmed||v.schedule==="fixed"?v.date:"",dates=date?[date]:[...new Set(new FormData(f).getAll("dates").filter(Boolean))].sort();
 if(!v.title.trim()||!dates.length)throw Error("Enter a name and at least one date.");
 const id=await writeRecord("event",{...d,title:v.title.trim(),kind:v.kind,location:v.location.trim(),description:v.description.trim(),duration:Number(v.duration)||1,time:v.time||"",date,dates:confirmed?(d.dates||[date]):dates},e?.id,{group});state.view="event";state.eventId=id;state.detailGroup=group;notify(edit?"Plan updated.":"Family plan created.");
 });
}
function activityForm(eventId,gid,a){
 const d=a?.data||{},event=get(eventId,gid);if(!event)throw Error("This event is unavailable.");
 modal(a?"Edit activity":"Suggest an activity",groupField(gid,true)+input("Activity name","title",d.title,"text","required maxlength=100 placeholder='e.g. Kayaking'")+textarea("Description","description",d.description,"maxlength=2000")+ '<div class="two">'+input("Estimated cost (USD)","cost",d.cost??0,"number",'required min="0" max="1000000" step="0.01"')+select("Cost applies to","basis",[["total","Whole group"],["person","Each participant"]],d.basis||"total")+'</div><p class="muted">Only people who vote Interested are included in shared-cost estimates.</p>'+(a?groupBtn("Delete suggestion","delete-record",a,"danger small"):""),async f=>{
 const v=formData(f);if(!v.title.trim())throw Error("Enter an activity name.");
 await writeRecord("activity",{...d,event:eventId,title:v.title.trim(),description:v.description.trim(),cost:Number(v.cost),basis:v.basis},a?.id,{group:gid});notify(a?"Activity updated.":"Activity suggested.");
 });
}
function careForm(c,gid=""){
 if(!state.groups.length){groupForm(false);return}
 const d=c?.data||{};
 modal(c?"Edit childcare request":"Request childcare",groupField(c?.group_id||gid,!!c)+input("Request title","title",d.title,"text","required maxlength=100 placeholder='e.g. Saturday afternoon'")+input("Child or children","child",d.child,"text","required maxlength=100")+input("Date","date",d.date||today(),"date","required")+'<div class="two">'+input("Start time","start",d.start||"09:00","time","required")+input("End time","end",d.end||"12:00","time","required")+'</div>'+input("Location","location",d.location,"text","maxlength=140")+textarea("Notes","description",d.description,"maxlength=2000")+(c?groupBtn("Delete request","delete-record",c,"danger small"):""),async f=>{
 const v=formData(f),group=formGroup(v,c);if(!v.title.trim()||!v.child.trim())throw Error("Enter a title and child name.");if(v.end<=v.start)throw Error("End time must be after the start time (same-day requests).");
 const {group_id,...data}=v;await writeRecord("care",{...d,...data,title:v.title.trim(),child:v.child.trim()},c?.id,{group});state.view="care";state.scope=group;state.filter="all";notify(c?"Request updated.":"Childcare request added.");
 });
}
function giftEventOptions(gid,selected="custom"){
 return [["custom","New / independent occasion"],...records("event",gid).sort(eventSort).map(e=>["event:"+e.id,e.data.title+" · "+(e.data.date?dateRange(e.data):"date poll")])].map(([id,l])=>'<option value="'+esc(id)+'" '+(id===selected?"selected":"")+'>'+esc(l)+'</option>').join("");
}
function giftForm(g,gid="",eventId=""){
 if(!state.groups.length){groupForm(false);return}
 const d=g?.data||{},group=g?.group_id||gid||defaultGroup(),linked=d.event_id||eventId,validLinked=linked&&get(linked,group)?.type==="event",selected=validLinked?"event:"+linked:"custom";
 modal(g?"Edit gift idea":"Add a wish list item",groupField(group,!!g)+input("Gift recipient","recipient",d.recipient,"text","required maxlength=80 placeholder='e.g. Emma'")+
 '<div class="field"><label for="f-occasion_choice">Occasion</label><select name="occasion_choice" id="f-occasion_choice">'+giftEventOptions(group||"__none__",selected)+'</select><small>Choose an existing plan in this family or make an independent occasion.</small></div><div id="custom-occasion" class="'+(validLinked?"hidden":"")+'">'+input("New or independent occasion","occasion",validLinked?"":d.occasion,"text",validLinked?"disabled maxlength=120":"required maxlength=120 placeholder='e.g. Christmas 2027'")+'</div>'+
 input("Gift name","title",d.title,"text","required maxlength=120")+input("Estimated price (USD)","cost",d.cost??0,"number",'min="0" max="1000000" step="0.01"')+input("Product URL (optional)","url",d.url,"url","maxlength=1500")+textarea("Notes (size, color, preferences)","description",d.description,"maxlength=2000")+(g?groupBtn("Delete idea","delete-record",g,"danger small"):""),async f=>{
 const v=formData(f),target=formGroup(v,g),ev=v.occasion_choice?.startsWith("event:")?get(v.occasion_choice.slice(6),target):null;
 if(v.occasion_choice?.startsWith("event:")&&(!ev||ev.type!=="event"))throw Error("The linked event must belong to the selected family.");
 const occasion=ev?.data.title||String(v.occasion||"").trim();
 if(!v.recipient.trim()||!occasion||!v.title.trim())throw Error("Enter a recipient, occasion and item name.");if(v.url&&!safeUrl(v.url))throw Error("Use a valid http or https product link.");
 await writeRecord("gift",{...d,title:v.title.trim(),recipient:v.recipient.trim(),occasion,event_id:ev?.id||null,cost:Number(v.cost||0),url:v.url,description:v.description},g?.id,{group:target});state.view="gifts";state.scope=target;state.filter="all";state.occasionFilter=ev?target+"|event:"+ev.id:"all";notify(g?"Gift updated.":"Gift idea added.");
 });
}
function distinctName(gid,n){
 if(!n.trim())throw Error("Enter a display name.");
 if(membersOf(gid).some(m=>m.user_id!==state.user.id&&norm(m.name)===norm(n)))throw Error("Another member uses this display name. Add your first name, nickname or distinguishing initial.");
}
function nameField(value=""){
 return input("Your display name within this family","person",value,"text","required maxlength=80 placeholder='e.g. Jordan Frase or Alex F.'")+'<p class="muted">Use a first name and recognizable last name/initial, or a unique nickname. This is not the group name or your sign-in email.</p>';
}
async function createFamily(v){
 let id;
 if(online){id=await result(sb.rpc("fcc_create_family",{p_name:v.name.trim(),p_person:v.person.trim()}));await loadOnline()}
 else{id=uid();demo.groups.push({id,name:v.name.trim(),invite_code:uid()});demo.members.push({group_id:id,user_id:state.user.id,name:v.person.trim(),role:"admin"});hydrateDemo();persistDemo()}
 state.view="group";state.detailGroup=id;state.scope="all";notify("Created "+groupName(id)+".");
}
async function joinFamily(code,preview,v){
 let id=preview.group_id;distinctName(id,v.person);
 if(online){id=await result(sb.rpc("fcc_join_family",{p_code:code,p_person:v.person.trim()}));await loadOnline()}
 else{
 if(!demo.members.some(m=>m.group_id===id&&m.user_id===state.user.id))demo.members.push({group_id:id,user_id:state.user.id,name:v.person.trim(),role:"member"});
 hydrateDemo();persistDemo();
 }
 state.view="group";state.detailGroup=id;state.scope="all";notify("Joined "+groupName(id)+".");
}
function groupForm(join){
 if(!join){modal("Create a family group",'<p class="muted">A group is a private space for your relatives or friends. Everyone you invite will share its plans, gifts and childcare requests.</p>'+input("Family or group name","name","","text","required maxlength=100 placeholder='e.g. Frase Family'")+nameField(),async f=>{const v=formData(f);if(!v.name.trim()||!v.person.trim())throw Error("Enter a group name and your own display name.");await createFamily(v)},"Create family");return}
 modal("Find your family",'<p class="muted">Enter the code provided by a member of the family you want to join. You will confirm the group name before joining.</p>'+input("Family invite code","code","","text","required maxlength=100 autocomplete=off"),async f=>{
 const code=formData(f).code.trim();let preview;
 if(online){const rows=await result(sb.rpc("fcc_preview_invite",{p_code:code}));preview=rows?.[0];}
 else{const g=demo.groups.find(g=>norm(g.invite_code)===norm(code));if(g)preview={group_id:g.id,group_name:g.name}}
 if(!preview)throw Error("Invite code was not found. Ask your family member for the current code.");
 if(groupById(preview.group_id)){state.view="group";state.detailGroup=preview.group_id;notify("You already belong to "+preview.group_name+".");return}
 modal("Join "+preview.group_name,'<div class="identity-note">You are joining <strong>'+esc(preview.group_name)+'</strong>.</div>'+nameField(),async f2=>{const v=formData(f2);await joinFamily(code,preview,v)},"Join family");
 return KEEP_OPEN;
 },"Find family");
}
function closeModal(){if(dialog.open)dialog.close();modalHandler=null}

async function onVote(b){
 const {id,kind,date,value}=b.dataset,gid=b.dataset.group||get(id)?.group_id;
 const ref=get(id,gid);if(!ref||!groupById(gid))throw Error("This item no longer exists.");
 if(!["yes","maybe","no"].includes(value))throw Error("Invalid response.");
 if(kind==="datevote"&&(ref.type!=="event"||ref.data.date||!ref.data.dates.includes(date)))throw Error("This poll has changed. Refresh it.");
 if(kind==="rsvp"&&(ref.type!=="event"||!ref.data.date))throw Error("The event has not been scheduled.");
 if(kind==="activityvote"&&ref.type!=="activity")throw Error("The activity is unavailable.");
 if(!voteTypes.includes(kind))throw Error("Invalid vote.");
 const voteId=kind==="datevote"?"datevote:"+id+":"+date+":"+state.user.id:kind+":"+id+":"+state.user.id,existing=get(voteId,gid);
 if(existing?.data.value===value){await removeRecord(voteId,gid);notify("Vote cleared.");}
 else{await writeRecord(kind,kind==="datevote"?{event:id,date,value}:{ref:id,value},voteId,{group:gid});notify("Response saved as "+nameOf(state.user.id,gid)+".");}
 render();
}
async function renameMember(gid,n){
 distinctName(gid,n);if(!groupById(gid))throw Error("Family unavailable.");
 if(online){await result(sb.from("family_memberships").update({name:n.trim()}).eq("group_id",gid).eq("user_id",state.user.id).select("user_id").single());await loadOnline()}
 else{const m=demo.members.find(m=>m.group_id===gid&&m.user_id===state.user.id);m.name=n.trim();hydrateDemo();persistDemo()}
}
async function promote(gid,id){
 if(!admin(gid))throw Error("Only a family admin can promote a member.");
 if(online){await result(sb.rpc("fcc_promote_member",{p_group:gid,p_user:id}));await loadOnline()}
 else{demo.members.find(m=>m.group_id===gid&&m.user_id===id).role="admin";hydrateDemo();persistDemo()}
}
async function leaveFamily(gid){
 if(!groupById(gid))throw Error("Family unavailable.");
 if(admin(gid)&&membersOf(gid).filter(m=>m.role==="admin").length<=1)throw Error("You are the last admin. Make another member an admin first, or delete the family.");
 if(online){await result(sb.rpc("fcc_leave_family",{p_group:gid}));await loadOnline()}
 else{
 const n=me(gid).name;
 demo.records=demo.records.filter(r=>!(r.group_id===gid&&r.owner_id===state.user.id&&(voteTypes.includes(r.type)||r.type==="careclaim"||(r.type==="giftclaim"&&r.data.status!=="purchased"))));
 demo.records.filter(r=>r.group_id===gid&&r.owner_id===state.user.id).forEach(r=>r.data.former_name=n);
 demo.members=demo.members.filter(m=>!(m.group_id===gid&&m.user_id===state.user.id));hydrateDemo();persistDemo();
 }
 state.view="family";state.detailGroup=null;state.scope="all";
}
async function deleteFamily(gid,name){
 const g=groupById(gid);if(!g||!admin(gid))throw Error("Only a family admin can delete a group.");
 if(name!==g.name)throw Error("Type the exact family name to confirm deletion.");
 if(online){await result(sb.rpc("fcc_delete_family",{p_group:gid,p_confirm_name:name}));await loadOnline()}
 else{demo.records=demo.records.filter(r=>r.group_id!==gid);demo.members=demo.members.filter(m=>m.group_id!==gid);demo.groups=demo.groups.filter(x=>x.id!==gid);hydrateDemo();persistDemo()}
 state.view="family";state.detailGroup=null;state.scope="all";
}
function clearSession(){
 ++loadVersion;state.user=null;state.groups=[];state.records=[];state.members=[];state.detailGroup=null;state.eventId=null;state.view="home";state.scope="all";state.filter="all";state.occasionFilter="all";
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
 let a=b.dataset.action,id=b.dataset.id,gid=b.dataset.group||"";
 switch(a){
 case "nav":nav(id);return;
 case "group-nav":if(!groupById(gid))throw Error("Family unavailable.");nav(id,null,null,gid);return;
 case "open-group":if(!groupById(id))throw Error("Family unavailable.");nav("group",null,id);return;
 case "open-event":{const r=get(id,gid||undefined);if(!r||r.type!=="event")throw Error("Plan unavailable.");nav("event",id,r.group_id);return}
 case "event-gifts":nav("gifts",null,null,gid);state.occasionFilter=gid+"|event:"+id;render();return;
 case "filter":state.filter=id;render();return;
 case "refresh":await refresh();return;
 case "new-event":eventForm(null,gid);return;
 case "edit-event":{const r=get(id,gid);if(r?.type!=="event")throw Error("Plan unavailable.");eventForm(r);return}
 case "new-activity":activityForm(id,gid);return;
 case "edit-activity":{let r=get(id,gid);if(!r)throw Error("Activity unavailable.");activityForm(r.data.event,r.group_id,r);return}
 case "new-care":careForm(null,gid);return;
 case "edit-care":{const r=get(id,gid);if(r?.type!=="care")throw Error("Request unavailable.");careForm(r);return}
 case "new-gift":giftForm(null,gid,b.dataset.event||"");return;
 case "edit-gift":{const r=get(id,gid);if(r?.type!=="gift")throw Error("Gift unavailable.");giftForm(r);return}
 case "close-modal":closeModal();return;
 case "add-date":$("#date-inputs").insertAdjacentHTML("beforeend",dateRow());return;
 case "remove-date":if($("#date-inputs").children.length>1)b.closest(".date-row").remove();else notify("At least one date is required.",true);return;
 case "vote":await onVote(b);return;
 case "finalize":{
 const e=get(id,gid),d=b.dataset.date;if(!e||!canEdit(e)||e.data.date||!e.data.dates.includes(d))throw Error("Only the organizer or family admin can confirm a proposed date.");
 if(!confirm("Confirm "+dateRange(e.data,d)+" for "+e.data.title+" in "+groupName(e.group_id)+"? This closes the date poll."))return;
 await writeRecord("event",{...e.data,date:d},id,{group:e.group_id});notify("Date confirmed!");render();return}
 case "claim-care":{const x=get(id,gid);if(x?.type!=="care")throw Error("Childcare request unavailable.");await writeRecord("careclaim",{ref:id},"careclaim:"+id,{claim:true,group:gid});notify("Childcare request covered.");render();return}
 case "release-care":if(confirm("Release this childcare commitment?")){await removeRecord("careclaim:"+id,gid);notify("Request reopened.");render()}return;
 case "claim-gift":case "buy-gift":{const x=get(id,gid);if(x?.type!=="gift")throw Error("Gift unavailable.");if(a==="buy-gift"&&!confirm("Mark this gift as already purchased?"))return;await writeRecord("giftclaim",{ref:id,status:a==="buy-gift"?"purchased":"reserved"},"giftclaim:"+id,{claim:true,group:gid});notify(a==="buy-gift"?"Gift marked purchased.":"Gift claimed.");render();return}
 case "release-gift":if(confirm("Release this gift so someone else can claim it?")){await removeRecord("giftclaim:"+id,gid);notify("Gift released.");render()}return;
 case "gift-purchase":{const r=giftClaim(id,gid);if(!r)throw Error("This gift is no longer claimed.");await writeRecord("giftclaim",{...r.data,ref:id,status:r.data.status==="purchased"?"reserved":"purchased"},r.id,{group:gid});notify("Gift status updated.");render();return}
 case "delete-record":{let r=get(id,gid);if(!r||!canEdit(r))throw Error("You cannot remove this item.");if(!confirm("Delete this item from "+groupName(r.group_id)+"? This cannot be undone."))return;await removeRecord(id,r.group_id);closeModal();if(r.type==="event")nav("events",null,null,r.group_id);else render();notify("Item removed.");return}
 case "month-prev":state.month=new Date(state.month.getFullYear(),state.month.getMonth()-1,1);render();return;
 case "month-next":state.month=new Date(state.month.getFullYear(),state.month.getMonth()+1,1);render();return;
 case "month-today":state.month=new Date(new Date().getFullYear(),new Date().getMonth(),1);render();return;
 case "auth-mode":state.authMode=id;renderAuth();return;
 case "reset-password":{let email=$("#email")?.value;if(!email||!$("#email").checkValidity())throw Error("Enter your email first.");await result(sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname}));notify("If an account exists, check your email for a reset link.");return}
 case "create-group":groupForm(false);return;
 case "join-group":groupForm(true);return;
 case "edit-name":{const m=me(id);if(!m)throw Error("Family unavailable.");modal("Your name in "+groupName(id),nameField(m.name),async f=>{await renameMember(id,formData(f).person);notify("Your group display name has been updated.")});return}
 case "copy-code":{const g=groupById(id);if(!g)throw Error("Family unavailable.");try{await navigator.clipboard.writeText(g.invite_code);notify("Invite code copied.")}catch{notify("Select and copy the displayed code manually.",true)}return}
 case "rotate-code":if(confirm("Replace the invite code for "+groupName(id)+"? Existing members remain; old codes stop working.")){
 if(!admin(id))throw Error("Only admins can rotate codes.");if(online){await result(sb.rpc("fcc_rotate_invite",{p_group:id}));await loadOnline()}else{demo.groups.find(g=>g.id===id).invite_code=uid();hydrateDemo();persistDemo()}render();notify("New invite code created.")}return;
 case "promote-member":if(confirm("Make "+nameOf(id,gid)+" an admin of "+groupName(gid)+"? Admins can manage plans, members and delete the group.")){await promote(gid,id);render();notify("Member is now an admin.")}return;
 case "leave-group":{
 const g=groupById(id);if(!g)throw Error("Family unavailable.");
 modal("Leave "+g.name,'<p>You will lose access to this family. Your votes, childcare commitments and unpurchased gift claims will be released. Existing posts and purchased-gift history will remain in the group.</p>'+ (admin(id)&&membersOf(id).filter(m=>m.role==="admin").length===1?'<p class="error">You are the last admin. Make another member an admin first, or delete this group.</p>':"")+input("Type LEAVE to confirm","confirm","","text","required autocomplete=off"),async f=>{if(formData(f).confirm.trim()!=="LEAVE")throw Error("Type LEAVE to confirm.");await leaveFamily(id);notify("You left "+g.name+".")},"Leave family");return}
 case "delete-group":{
 const g=groupById(id);if(!g||!admin(id))throw Error("Only an admin can delete a family.");
 modal("Delete "+g.name,'<p class="error">This permanently deletes the entire family, all member access, plans, votes, childcare requests and gifts for everyone. It cannot be undone.</p>'+input("Type the exact family name to confirm","confirm","","text","required autocomplete=off"),async f=>{await deleteFamily(id,formData(f).confirm);notify("Family deleted.")},"Delete permanently");return}
 case "signout":await result(sb.auth.signOut());clearSession();render();return;
 case "reset-demo":if(confirm("Reset all local demo data?")){localStorage.removeItem(DEMO_KEY);loadDemo();nav("home");notify("Demo reset.")}return;
 }
}

document.addEventListener("click",async event=>{
 let b=event.target.closest("[data-action]");if(!b||b.disabled)return;
 let a=b.dataset.action;if(["vote","finalize","claim-care","release-care","claim-gift","buy-gift","release-gift","gift-purchase","delete-record","rotate-code","promote-member","refresh","signout"].includes(a))b.disabled=true;
 try{await action(b)}catch(e){notify(e.message||"Something went wrong.",true);if(online&&["claim-care","claim-gift","buy-gift"].includes(a))await refresh(true)}finally{b.disabled=false}
});
function toggleGiftOccasion(){
 const choice=$("#f-occasion_choice"),custom=$("#custom-occasion"),field=$("#f-occasion");if(!choice||!custom||!field)return;
 const independent=choice.value==="custom";custom.classList.toggle("hidden",!independent);field.disabled=!independent;field.required=independent;
}
document.addEventListener("change",async event=>{
 const el=event.target;
 if(el.id==="demo-user"||el.id==="demo-profile"){demo.user=el.value;hydrateDemo();persistDemo();nav("home");notify("Now acting as "+myName());return}
 if(el.id==="group-scope"){state.scope=el.value;state.occasionFilter="all";render();return}
 if(el.id==="occasion-filter"){state.occasionFilter=el.value;render();return}
 if(el.name==="group_id"&&$("#f-occasion_choice")){
 $("#f-occasion_choice").innerHTML=giftEventOptions(el.value||"__none__");toggleGiftOccasion();
 }
 if(el.name==="occasion_choice")toggleGiftOccasion();
 if(el.name==="schedule"){
 const poll=el.value==="poll";$("#poll-fields").classList.toggle("hidden",!poll);$("#fixed-fields").classList.toggle("hidden",poll);$("#poll-fields").querySelectorAll("input").forEach(i=>{i.required=poll;i.disabled=!poll});$("#fixed-fields input").required=!poll;$("#fixed-fields input").disabled=poll;
 }
});
document.addEventListener("submit",async event=>{
 const f=event.target;if(f.id==="auth-form"){event.preventDefault();await login(f);return}
 if(f.id!=="modal-form")return;event.preventDefault();const submit=f.querySelector('button[type="submit"]');submit.disabled=true;$("#form-error").textContent="";
 try{const result=await modalHandler(f);if(result!==KEEP_OPEN){closeModal();render()}}catch(e){$("#form-error").textContent=e.message||"Could not save."}finally{submit.disabled=false}
});
dialog.addEventListener("close",()=>{modalHandler=null});
window.addEventListener("storage",e=>{if(!online&&e.key===DEMO_KEY&&!dialog.open){let old=state.user.id;demo=readDemo();demo.user=old;hydrateDemo();render()}});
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
 if(event==="SIGNED_OUT"&&state.user){closeModal();clearSession();render()}
 if(event==="SIGNED_IN"&&session?.user&&state.user?.id!==session.user.id){clearSession();state.user=session.user;await loadOnline();render()}
 }catch(e){notify(e.message,true)}
 },0)});
 setInterval(()=>{if(!document.hidden&&!dialog.open)refresh(true)},20000);window.addEventListener("focus",()=>{if(!dialog.open)refresh(true)});
 }catch(e){app.innerHTML='<div class="auth-layout"><div class="auth-card"><h1>Could not connect</h1><p>'+esc(e.message)+'</p><button class="btn primary" onclick="location.reload()">Retry</button><p class="muted" style="margin-top:12px">Check config.js and your Supabase setup. To use the local demo, clear both configuration values.</p></div></div>';}
}
boot();
})();
