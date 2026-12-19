// Run with Node: node tests/smoke.cjs
// Exercises actual application logic in a minimal DOM harness; does not test CSS or browser layout.
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const store=new Map(), elements=new Map();
const node=sel=> {
 if (!elements.has(sel))elements.set(sel,{
  innerHTML:"",textContent:"",className:"",open:false,
  classList:{toggle(){},add(){},remove(){}},
  showModal(){this.open=true},close(){this.open=false},
  addEventListener(){},querySelector(){return node("nested")}
 });
 return elements.get(sel);
};
const doc={querySelector:node,addEventListener(){},hidden:false};
const context=vm.createContext({
 console,document:doc,window:{FAMILY_CONFIG:{},scrollTo(){},addEventListener(){}},
 localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
 crypto,confirm:()=>true,setTimeout:()=>0,clearTimeout(){},Date,Intl,Math,JSON,URL
});
const source=fs.readFileSync(path.join(__dirname,"..","app.js"),"utf8").replace(
 /boot\(\);\s*\}\)\(\);\s*$/,
 'globalThis.testApi={state,loadDemo,render,nav,action,onVote,writeRecord,removeRecord,get,records,eventDetail,gifts,care,calendar,pollTally,activityCard,dateRange,upcoming,myName,esc,safeUrl};})();'
);
vm.runInContext(source,context);
const t=context.testApi;
const click=(action,id="",extra={})=>t.action({dataset:{action,id,...extra}});
(async()=>{
 t.loadDemo();t.render();
 assert.match(node("#app").innerHTML,/Hi, Jordan/);
 assert.match(node("#app").innerHTML,/Active date polls/);
 assert(t.records("event").length===3);
 let e=t.get("demo-birth"),date=e.data.dates[0];
 await t.onVote({dataset:{kind:"datevote",id:e.id,date,value:"yes"}});
 assert(t.get("datevote:"+e.id+":"+date+":jordan"));
 assert.equal(t.pollTally(e,date).yes.length,2);
 await t.onVote({dataset:{kind:"datevote",id:e.id,date,value:"yes"}});
 assert(!t.get("datevote:"+e.id+":"+date+":jordan"));
 await t.onVote({dataset:{kind:"datevote",id:e.id,date,value:"maybe"}});
 assert(t.get("datevote:"+e.id+":"+date+":jordan").data.value==="maybe");
 await click("finalize",e.id,{date});
 assert.equal(t.get(e.id).data.date,date);
 t.nav("event",e.id);
 assert.match(node("#app").innerHTML,/Activities &amp; ideas|Activities & ideas/);
 const a=await t.writeRecord("activity",{event:e.id,title:"Kayaking",description:"",cost:120,basis:"total"});
 await t.onVote({dataset:{kind:"activityvote",id:a,value:"yes"}});
 assert.match(t.activityCard(t.get(a)),/\$120\.00 estimated per interested person/);
 t.state.user={id:"alex"};
 await t.onVote({dataset:{kind:"activityvote",id:a,value:"yes"}});
 assert.match(t.activityCard(t.get(a)),/\$60\.00 estimated per interested person/);
 await t.onVote({dataset:{kind:"rsvp",id:e.id,value:"yes"}});
 assert.equal(t.get("rsvp:"+e.id+":alex").data.value,"yes");
 await click("claim-care","demo-care");
 assert.match(t.care(),/Covered by Alex/);
 t.state.user={id:"sam"};
 await assert.rejects(()=>click("claim-care","demo-care"),/already reserved/);
 t.state.user={id:"alex"};await click("release-care","demo-care");
 assert(!t.get("careclaim:demo-care"));
 await click("claim-gift","demo-gift1");
 t.state.user={id:"sam"};
 await assert.rejects(()=>click("claim-gift","demo-gift1"),/already reserved/);
 t.state.user={id:"alex"};await click("gift-purchase","demo-gift1");
 assert.match(t.gifts(),/Purchased by Alex/);
 const trip=await t.writeRecord("event",{title:"Weekend trip",kind:"Vacation",date:"2027-06-04",dates:["2027-06-04"],duration:3,time:"09:00",description:"",location:"Lake"});
 assert.match(t.dateRange(t.get(trip).data),/Jun 4.*Jun 6/);
 t.state.month=new Date(2027,5,1);
 assert.equal((t.calendar().match(/class="cal-event ".*?Weekend trip/g)||[]).length>=3,true);
 for(const view of ["home","events","calendar","care","gifts","family"]){t.nav(view);assert(node("#app").innerHTML.includes('class="shell"'));}
 assert.equal(t.safeUrl("javascript:alert(1)"),"");
 assert.equal(t.esc("<script>"),"&lt;script&gt;");
 await t.removeRecord(e.id);
 assert(!t.get(a));assert(!t.get("activityvote:"+a+":jordan"));
 t.loadDemo();assert(t.get(trip)); // persistence through reload
 console.log("PASS: overview, date voting and clearing, finalization, two-person cost split, RSVP, childcare, gift reservation/purchase, duplicate-claim prevention, multi-day calendar, all views, escaping, cascade cleanup and local persistence.");
})().catch(e=>{console.error(e);process.exitCode=1});
