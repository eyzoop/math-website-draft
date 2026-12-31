/* Math Journey V3 competition calendar: profile-aware, curated dates, browser-local follows.
   Dates are maintained in calendar-events.json; official schedules must be checked by a human.
   No email/push notifications: date-change notices appear only when the page is opened/refreshed. */
(function () {
  "use strict";
  const mjCalendar = {
    data: null, loading: null, error: "", category: "All", onlySaved: false,
    month: new Date(new Date().getFullYear(),new Date().getMonth(),1),
    day: null, owner: null, followed: new Set(), personal: [], alerts: []
  };
  const STATE_NAMES = {"AL":"Alabama","AK":"Alaska","AZ":"Arizona","AR":"Arkansas","CA":"California","CO":"Colorado","CT":"Connecticut","DE":"Delaware","DC":"District of Columbia","FL":"Florida","GA":"Georgia","HI":"Hawaii","ID":"Idaho","IL":"Illinois","IN":"Indiana","IA":"Iowa","KS":"Kansas","KY":"Kentucky","LA":"Louisiana","ME":"Maine","MD":"Maryland","MA":"Massachusetts","MI":"Michigan","MN":"Minnesota","MS":"Mississippi","MO":"Missouri","MT":"Montana","NE":"Nebraska","NV":"Nevada","NH":"New Hampshire","NJ":"New Jersey","NM":"New Mexico","NY":"New York","NC":"North Carolina","ND":"North Dakota","OH":"Ohio","OK":"Oklahoma","OR":"Oregon","PA":"Pennsylvania","RI":"Rhode Island","SC":"South Carolina","SD":"South Dakota","TN":"Tennessee","TX":"Texas","UT":"Utah","VT":"Vermont","VA":"Virginia","WA":"Washington","WV":"West Virginia","WI":"Wisconsin","WY":"Wyoming"};
  const e = v => String(v ?? "").replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const makeDate = s => new Date(Number(s.slice(0,4)),Number(s.slice(5,7))-1,Number(s.slice(8,10)));
  const niceDate = s => s ? makeDate(s).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}) : 'Date TBD';
  const https = v => /^https:\/\//i.test(String(v||'')) ? String(v) : '';
  const safeLink = url => e(https(url));
  const get = (key,fallback) => { try { const data=localStorage.getItem(key); return data?JSON.parse(data):fallback; } catch { return fallback; } };
  const put = (key,value) => { try { localStorage.setItem(key,JSON.stringify(value)); } catch {} };
  const account = () => (typeof appState!=='undefined' && appState.user?.username ? appState.user.username.toLowerCase() : 'guest');
  const key = suffix => `mj-cal-v3:${mjCalendar.owner}:${suffix}`;
  function syncOwner(){
    const current=account();
    if(mjCalendar.owner===current) return;
    mjCalendar.owner=current;
    mjCalendar.followed=new Set(get(key('followed'),[]));
    mjCalendar.personal=get(key('personal'),[]);
    mjCalendar.alerts=get(key('alerts'),[]);
  }
  function stateCode(){
    const text=(typeof appState==='undefined'?'':appState.user?.profile?.region)||'';
    const raw=String(text).trim().toLowerCase();
    for(const [code,name] of Object.entries(STATE_NAMES))if(raw===code.toLowerCase()||raw===name.toLowerCase())return code;
    return '';
  }
  const stateLabel = () => STATE_NAMES[stateCode()] || (typeof appState!=='undefined' && appState.user?.profile?.region) || 'Not selected';
  function visible(){
    const state=stateCode();
    return [...(mjCalendar.data?.events||[]),...mjCalendar.personal]
      .filter(item=>item.region==='ALL'||item.region==='PERSONAL'||item.region===state)
      .filter(item=>mjCalendar.category==='All'||item.category===mjCalendar.category)
      .filter(item=>!mjCalendar.onlySaved||mjCalendar.followed.has(item.id));
  }
  function hasDay(item,date){
  if(!item.start)return false;

  if(item.dateKind==='alternatives'||item.dateKind==='window'){
    return date===item.start||date===item.end;
  }

  return date>=item.start && date<=(item.end||item.start);
}
  function monthEvents(items,y,m){
  const s=iso(new Date(y,m,1)),t=iso(new Date(y,m+1,0));

  return items.filter(x=>{
    if(!x.start) return false;

    if(x.dateKind==='window'){
      return (x.start>=s && x.start<=t) ||
        (x.end && x.end>=s && x.end<=t);
    }

    return x.start<=t && (x.end||x.start)>=s;
  });
}
  function importantChanges(next){
    syncOwner();
    const previous=get(key('date-snapshot'),null);
    const now=Object.fromEntries(next.events.map(ev=>[ev.id,[ev.start||'',ev.end||'',ev.status||'',ev.dateKind||'']]));
    if(previous)for(const ev of next.events){
      const prior=previous[ev.id];
      if(mjCalendar.followed.has(ev.id)&&prior&&JSON.stringify(prior)!==JSON.stringify(now[ev.id])){
        const msg=`${ev.title}: schedule updated (${prior[0] ? niceDate(prior[0]) : 'TBD'} → ${ev.start ? niceDate(ev.start) : 'TBD'}). Check the organizer.`;
        if(!mjCalendar.alerts.some(x=>x.id===ev.id&&x.message===msg))mjCalendar.alerts.unshift({id:ev.id,message:msg});
      }
    }
    mjCalendar.alerts=mjCalendar.alerts.slice(0,15);
    put(key('date-snapshot'),now);
    put(key('alerts'),mjCalendar.alerts);
  }
  async function fetchData(force=false){
    syncOwner();
    if(mjCalendar.data&&!force)return;
    if(mjCalendar.loading)return mjCalendar.loading;
    mjCalendar.loading=(async()=>{
      const res=await fetch('calendar-events.json',{cache:'no-store'});
      if(!res.ok)throw new Error('Could not load the calendar. Check that calendar-events.json is in public/.');
      const data=await res.json();
      if(!Array.isArray(data.events))throw new Error('Calendar data is not in the expected format.');
      importantChanges(data);
      mjCalendar.data=data;
      mjCalendar.error='';
    })().catch(err=>{mjCalendar.error=err.message;}).finally(()=>{mjCalendar.loading=null;});
    return mjCalendar.loading;
  }
  function redraw(){ if(typeof renderApp==='function')renderApp(); }
  function shift(delta){mjCalendar.month=new Date(mjCalendar.month.getFullYear(),mjCalendar.month.getMonth()+delta,1);mjCalendar.day=null;redraw();}
  function dayClick(date){mjCalendar.day=mjCalendar.day===date?null:date;redraw();}
  function categoryChange(value){mjCalendar.category=value;mjCalendar.day=null;redraw();}
  function savedOnlyChange(checked){mjCalendar.onlySaved=checked;mjCalendar.day=null;redraw();}
  function follow(id){syncOwner();if(mjCalendar.followed.has(id))mjCalendar.followed.delete(id);else mjCalendar.followed.add(id);put(key('followed'),[...mjCalendar.followed]);redraw();}
  function dismissAlerts(){mjCalendar.alerts=[];put(key('alerts'),[]);redraw();}
  function addPersonal(){
    syncOwner();
    const name=prompt('Name of your school or personal math event:');if(!name||!name.trim())return;
    const date=prompt('Event date (YYYY-MM-DD):');if(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||Number.isNaN(makeDate(date).getTime())||iso(makeDate(date))!==date){alert('Please enter a real date as YYYY-MM-DD.');return;}
    const event={id:'my-'+Date.now(),title:name.trim().slice(0,100),category:'Personal',start:date,end:null,dateKind:'exact',status:'Personal',region:'PERSONAL',description:'Private to this browser; not an official listing.',sourceUrl:''};
    mjCalendar.personal.push(event); mjCalendar.followed.add(event.id);
    put(key('personal'),mjCalendar.personal);put(key('followed'),[...mjCalendar.followed]);
    mjCalendar.month=new Date(Number(date.slice(0,4)),Number(date.slice(5,7))-1,1);mjCalendar.day=date;mjCalendar.category='All';redraw();
  }
  function monthHTML(events){
    const m=mjCalendar.month.getMonth(),y=mjCalendar.month.getFullYear();
    const first=new Date(y,m,1).getDay(),days=new Date(y,m+1,0).getDate();
    const today=iso(new Date());let cells='';
    for(let p=0;p<first;p++)cells+='<div class="mj-day mj-other" aria-hidden="true"></div>';
    for(let n=1;n<=days;n++){
      const date=iso(new Date(y,m,n)),all=events.filter(ev=>hasDay(ev,date));
      // Administration windows have markers only on their start and end dates.
      // Multi-day events can still appear on every date of the event.
      const markers=all.slice(0,2).map(ev=>{
        const kind=ev.dateKind==='window'?'Testing window':
          ev.dateKind==='alternatives'?'Alternative test date':
          ev.dateKind==='range'?'Multi-day event':'Competition';
        return `<span class="mj-event-line" title="${e(ev.title)} — ${e(kind)}"><span class="mj-event-dot" aria-hidden="true"></span><span class="mj-event-name">${e(ev.title)}</span></span>`;
      }).join('');
      const count=all.length>2?`<span class="mj-more">+${all.length-2} more</span>`:'';
      cells+=`<button type="button" class="mj-day ${mjCalendar.day===date?'mj-selected':''} ${today===date?'mj-today':''}" onclick="mjCalendarDay('${date}')" aria-label="${e(n+' '+mjCalendar.month.toLocaleDateString(undefined,{month:'long'})+': '+all.length+' events')}"><span class="mj-num">${n}</span>${markers}${count}</button>`;
    }
    return `<div class="mj-scroll"><div class="mj-weekdays">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=>`<div class="mj-weekday">${x}</div>`).join('')}</div><div class="mj-grid">${cells}</div></div>`;
  }
  function eventHTML(ev){
    const date=ev.dateKind==='tbd'||!ev.start?'Date TBD':
      ev.dateKind==='alternatives'?`Choose ${niceDate(ev.start)} OR ${niceDate(ev.end)}`:
      ev.end&&ev.end!==ev.start?`${niceDate(ev.start)} – ${niceDate(ev.end)}`:niceDate(ev.start);
    const kind=ev.dateKind==='alternatives'?'Alternative test days':ev.dateKind==='window'?'Testing window':ev.dateKind==='range'?'Multi-day event':ev.dateKind==='tbd'?'Date pending':'Confirmed date';
    const map=ev.mapQuery?`<a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(ev.mapQuery)}" target="_blank" rel="noopener noreferrer">🗺️ Open map</a>`:'';
    return `<article class="mj-entry">
      <div class="mj-meta"><span class="mj-chip">${e(ev.category)}</span><span class="mj-chip ${ev.dateKind==='alternatives'?'mj-choice':''}">${e(kind)}</span>${ev.status==='Confirmed'?'<span class="mj-chip">Organizer confirmed</span>':ev.status&&ev.status!=='Personal'?`<span class="mj-chip">${e(ev.status)}</span>`:''}</div>
      <h4>${e(ev.title)}</h4><p><strong>📅 ${e(date)}</strong>${ev.time?` · ${e(ev.time)}`:''}</p>
      ${ev.venue?`<p>📍 ${e(ev.venue)}</p>`:''}
      ${ev.description?`<p>${e(ev.description)}</p>`:''}
      <div class="mj-links"><button class="btn plain" type="button" onclick="mjCalendarFollow('${e(ev.id)}')">${mjCalendar.followed.has(ev.id)?'★ Following':'☆ Follow for updates'}</button>
      ${https(ev.sourceUrl)?`<a href="${safeLink(ev.sourceUrl)}" target="_blank" rel="noopener noreferrer">Official details ↗</a>`:''}
      ${map}${https(ev.finderUrl)?`<a href="${safeLink(ev.finderUrl)}" target="_blank" rel="noopener noreferrer">${e(ev.finderLabel||'Find a center')} ↗</a>`:''}</div>
    </article>`;
  }
  function renderCalendar(){
    syncOwner();
    const state=stateCode(),events=visible();
    const m=mjCalendar.month.getMonth(),y=mjCalendar.month.getFullYear();
    const displayed=mjCalendar.day?events.filter(ev=>hasDay(ev,mjCalendar.day)):
      monthEvents(events,y,m);
    displayed.sort((a,b)=>(a.start||'9999').localeCompare(b.start||'9999')||a.title.localeCompare(b.title));
    const tbd=events.filter(ev=>ev.dateKind==='tbd'||!ev.start);
    const cats=['All', ...new Set((mjCalendar.data?.events||[]).map(x=>x.category)), 'Personal'];
    const count=events.filter(ev=>ev.region===state).length;
    return `<section class="mj-cal">
      <div class="mj-hero"><h2>📅 Competition Calendar</h2>
        <p class="mj-intro">National competitions + local opportunities for <b>${e(stateLabel())}</b>. Dates are sourced from organizers; some are windows or not yet announced.</p>
        ${state?`<p class="mj-small">${count} curated local entries for your state. For additional centers and chapter events, check the official finders below.</p>`:`<p class="mj-small"><b>Want local competitions?</b> Set your state in <a href="#" onclick="appState.editingProfile=true;switchTab('dashboard');return false;">Math Journey</a>. No second state selector needed.</p>`}
        ${mjCalendar.alerts.length?`<div class="mj-notice"><strong>🔔 Updates to competitions you follow</strong>${mjCalendar.alerts.map(a=>`<p>${e(a.message)}</p>`).join('')}<button class="btn plain" onclick="mjCalendarDismiss()">Dismiss updates</button></div>`:''}
        <div class="mj-tools">
          <label>Category <select onchange="mjCalendarCategory(this.value)">${cats.map(x=>`<option value="${e(x)}" ${mjCalendar.category===x?'selected':''}>${e(x==='All'?'All competitions':x)}</option>`).join('')}</select></label>
          <label><input type="checkbox" ${mjCalendar.onlySaved?'checked':''} onchange="mjCalendarSavedOnly(this.checked)"> Followed only</label>
          <button class="btn plain" type="button" onclick="mjCalendarReload()">↻ Check date updates</button>
          <button class="btn" type="button" onclick="mjCalendarAdd()">+ My school event</button>
        </div>
        <p class="mj-small">☆ Following a date saves it in this browser. If your followed date changes in our curated list, you'll see an in-app notice on your next visit or refresh. <b>No email/push alerts yet.</b></p>
      </div>
      ${mjCalendar.error?`<div class="mj-notice">${e(mjCalendar.error)}</div>`:''}
      ${!mjCalendar.data?`<div class="mj-panel">Loading competition calendar…</div>`:''}
      <div class="mj-column"><div>
        <div class="mj-panel">
          <div class="mj-monthbar"><button class="btn plain" onclick="mjCalendarShift(-1)" aria-label="Previous month">‹</button><h3>${e(mjCalendar.month.toLocaleDateString(undefined,{month:'long',year:'numeric'}))}</h3><button class="btn plain" onclick="mjCalendarShift(1)" aria-label="Next month">›</button></div>
          ${monthHTML(events)}
          <p class="mj-small mj-date-help">● A dot means a competition is listed for that day. Administration windows are marked only on their start and end dates. Event details show the full date range. Click a day to see its events.</p>
        </div>
      </div><div>
        <div class="mj-panel"><div class="mj-sectionhead"><h3>${mjCalendar.day?niceDate(mjCalendar.day):'Events this month'}</h3>${mjCalendar.day?'<button class="btn plain" onclick="mjCalendarDay(null)">All days</button>':''}</div>
          <p class="mj-small">${displayed.length} event${displayed.length===1?'':'s'}</p>
          ${displayed.map(eventHTML).join('')||'<div class="mj-empty">No events in this view. Try the next month or another category.</div>'}
        </div>
      </div></div>
      ${tbd.length?`<div class="mj-panel"><h3>📌 Dates still to be announced</h3>${tbd.map(eventHTML).join('')}</div>`:''}
      <div class="mj-panel"><h3>📍 Find a competition location</h3><p class="mj-small">Test centers and eligibility vary. These official lists are more reliable than an unofficial pin on a map; contact the organizer before traveling.</p>
        ${(mjCalendar.data?.centerFinders||[]).map(x=>`<div class="mj-source"><strong>${e(x.title)}</strong><span>${e(x.description)}</span> <a href="${safeLink(x.url)}" target="_blank" rel="noopener noreferrer">Open official finder ↗</a></div>`).join('')}
        <p class="mj-small">For events with a confirmed university or venue, use “Open map” beside that event. The pin shows the institution, not a guaranteed test room.</p>
      </div>
      <p class="mj-small">2026–27 season · Date file reviewed ${e(mjCalendar.data?.verifiedOn||'unknown')}. Dates and locations can change; always verify with the organizer. Your followed dates and personal events are stored only in this browser, not in your account.</p>
    </section>`;
  }
  window.renderCompetitionCalendar=renderCalendar;
  window.mjCalendarLoad=fetchData;
  window.mjCalendarReload=async()=>{await fetchData(true);redraw();};
  window.mjCalendarDay=dayClick;
  window.mjCalendarShift=shift;
  window.mjCalendarCategory=categoryChange;
  window.mjCalendarSavedOnly=savedOnlyChange;
  window.mjCalendarFollow=follow;
  window.mjCalendarDismiss=dismissAlerts;
  window.mjCalendarAdd=addPersonal;
  window.mjCalendarDemoSeed=next=>{syncOwner();mjCalendar.data=next;mjCalendar.error='';redraw();};
})();
