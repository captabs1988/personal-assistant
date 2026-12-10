/**
 * Personal Assistant: owner briefings page + daily Google Drive backup.
 *
 * Setup (once):
 * 1. Make a new Google Sheet. Extensions > Apps Script. Delete what is there and paste this whole file. Save.
 * 2. Pick "setup" in the function list at the top, press Run, and allow the permissions.
 *    The execution log shows your WRITE KEY.
 * 3. Deploy > New deployment > type: Web app > Execute as: Me > Who has access: Anyone > Deploy.
 *    Copy the Web app link.
 * 4. In the Personal Assistant app: Menu > Owner page and Google Drive backup.
 *    Paste the link and the write key, press Test, then Copy owner link and send it to the owner.
 *
 * The owner link only shows the briefings. It never shows the app, your tasks or your recordings.
 */
const VENUE = 'Terminal Kingston';
const SHEET = 'Briefings';
const KEEP_FILES = 120;

function setup() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('WRITE_KEY')) p.setProperty('WRITE_KEY', key_());
  if (!p.getProperty('OWNER_KEY')) p.setProperty('OWNER_KEY', key_());
  sheet_();
  folder_();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dailyBackup') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailyBackup').timeBased().everyDays(1).atHour(23).create();
  Logger.log('WRITE KEY (paste into the app): ' + p.getProperty('WRITE_KEY'));
  Logger.log('Next: Deploy > New deployment > Web app > Execute as Me > Anyone.');
}

/** Makes a fresh owner key. The old owner link stops working. Run it if the link was shared by mistake. */
function newOwnerLink() {
  PropertiesService.getScriptProperties().setProperty('OWNER_KEY', key_());
  Logger.log('New owner link: ' + ScriptApp.getService().getUrl() + '?k=' + PropertiesService.getScriptProperties().getProperty('OWNER_KEY'));
}

/* ---------- the app talks to this ---------- */
function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'Bad request' }); }
  const p = PropertiesService.getScriptProperties();
  if (!body || !body.key || body.key !== p.getProperty('WRITE_KEY')) return json_({ ok: false, error: 'Wrong write key' });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    switch (body.action) {
      case 'ping':
        return json_({ ok: true, venue: VENUE });
      case 'publish':
        upsert_(Array.isArray(body.points) ? body.points : []);
        return json_({ ok: true });
      case 'delete':
        del_(Array.isArray(body.ids) ? body.ids : []);
        return json_({ ok: true });
      case 'backup':
        saveFile_('PA-backup-' + (/^\d{4}-\d\d-\d\d$/.test(body.date) ? body.date : today_()) + '.json', JSON.stringify(body.data || {}));
        prune_();
        return json_({ ok: true });
      case 'ownerlink':
        return json_({ ok: true, url: ScriptApp.getService().getUrl() + '?k=' + p.getProperty('OWNER_KEY') });
      default:
        return json_({ ok: false, error: 'Unknown action' });
    }
  } finally {
    lock.releaseLock();
  }
}

/* ---------- the owner opens this ---------- */
function doGet(e) {
  const p = PropertiesService.getScriptProperties();
  if (!e || !e.parameter || !e.parameter.k || e.parameter.k !== p.getProperty('OWNER_KEY')) {
    return HtmlService.createHtmlOutput('<p style="font:17px sans-serif;padding:24px">This link is not valid. Please ask for a new one.</p>').setTitle('Briefings');
  }
  const data = JSON.stringify(rows_()).replace(/</g, '\\u003c');
  const html = OWNER_HTML.replace('__DATA__', function () { return data; }).replace(/__VENUE__/g, function () { return VENUE; });
  return HtmlService.createHtmlOutput(html)
    .setTitle(VENUE + ' briefings')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* ---------- every night: copy the owner briefings to Drive ---------- */
function dailyBackup() {
  saveFile_('Owner-briefings-' + today_() + '.json', JSON.stringify(rows_()));
  prune_();
}

/* ---------- helpers ---------- */
function key_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 40); }
function tz_() { return Session.getScriptTimeZone() || 'Europe/London'; }
function today_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEET);
    sh.getRange('A:E').setNumberFormat('@');
    sh.appendRow(['id', 'date', 'time', 'tag', 'text', 'sentAt']);
    sh.setFrozenRows(1);
  }
  return sh;
}

function folder_() {
  const p = PropertiesService.getScriptProperties();
  const id = p.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (err) {} }
  const f = DriveApp.createFolder('Personal Assistant Backups');
  p.setProperty('FOLDER_ID', f.getId());
  return f;
}

function cellDate_(v) { return v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy-MM-dd') : String(v || ''); }
function cellTime_(v) { return v instanceof Date ? Utilities.formatDate(v, tz_(), 'HH:mm') : String(v || ''); }

function rows_() {
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, 5).getValues()
    .filter(function (r) { return r[0] && r[4]; })
    .map(function (r) { return { id: String(r[0]), date: cellDate_(r[1]), time: cellTime_(r[2]), tag: String(r[3] || 'General'), text: String(r[4]) }; });
}

function upsert_(points) {
  const sh = sheet_();
  const last = sh.getLastRow();
  const ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  const now = new Date();
  points.forEach(function (pt) {
    const row = [
      String(pt.id || Utilities.getUuid()).slice(0, 40),
      /^\d{4}-\d\d-\d\d$/.test(pt.date) ? pt.date : today_(),
      /^\d\d:\d\d$/.test(pt.time || '') ? pt.time : '',
      String(pt.tag || 'General').trim().slice(0, 40) || 'General',
      String(pt.text || '').trim().slice(0, 2000),
      now
    ];
    if (!row[4]) return;
    const i = ids.indexOf(row[0]);
    if (i >= 0) sh.getRange(i + 2, 1, 1, 6).setValues([row]);
    else { sh.appendRow(row); ids.push(row[0]); }
  });
}

function del_(ids) {
  const want = {};
  ids.forEach(function (id) { want[String(id)] = true; });
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) return;
  const col = sh.getRange(2, 1, last - 1, 1).getValues();
  for (let i = col.length - 1; i >= 0; i--) if (want[String(col[i][0])]) sh.deleteRow(i + 2);
}

function saveFile_(name, text) {
  const f = folder_();
  const it = f.getFilesByName(name);
  if (it.hasNext()) it.next().setContent(text);
  else f.createFile(name, text, MimeType.PLAIN_TEXT);
}

function prune_() {
  const files = [];
  const it = folder_().getFiles();
  while (it.hasNext()) files.push(it.next());
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  files.slice(KEEP_FILES).forEach(function (f) { f.setTrashed(true); });
}

/* ---------- the owner page ---------- */
const OWNER_HTML = String.raw`<!DOCTYPE html>
<html lang="en-GB"><head><meta charset="utf-8"><base target="_top">
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Barlow:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#e3ebe5,#0a1210);--card:light-dark(#fff,#15211d);--ink:light-dark(#0f1f1a,#e6efe9);--mute:light-dark(#50655c,#9cb0a7);--line:light-dark(#cbd8d0,#28362f);--soft:light-dark(#eef3ef,#101a17);--rail:#0f3b35}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 Barlow,system-ui,sans-serif}
.top{background:var(--rail);color:#eaf4ef;padding:16px max(4vw,16px)}
.top div,main{max-width:760px;margin:auto}
h1,h2{font-family:'Barlow Condensed',Barlow,sans-serif;font-weight:700;line-height:1.05;margin:0}
.top h1{font-size:30px}.top p{margin:2px 0 0;opacity:.85}
main{padding:14px max(4vw,16px) 40px}
.f{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.f label{display:grid;gap:4px;font-size:14px;font-weight:600;color:var(--mute)}
select,input{width:100%;min-height:44px;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;padding:8px 10px;font:16px Barlow,sans-serif}
.q{grid-column:1/-1}
@media(max-width:560px){.f{grid-template-columns:1fr 1fr}.f .cal{grid-column:1/-1}}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 4px}
.chip{min-height:40px;padding:0 14px;border-radius:99px;border:1.5px solid var(--c,var(--line));background:var(--card);color:var(--ink);font:600 15px Barlow,sans-serif;cursor:pointer}
.chip[aria-pressed=true]{background:var(--c,var(--rail));border-color:var(--c,var(--rail));color:#fff}
.chip b{font-weight:700;opacity:.75;margin-left:4px}
.sum{display:flex;align-items:center;gap:8px;margin:10px 0;color:var(--mute);font-weight:600}
.sum button{margin-left:auto;min-height:40px;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;padding:0 12px;font:700 15px Barlow,sans-serif;cursor:pointer}
.mon{font:700 22px 'Barlow Condensed',sans-serif;color:var(--mute);margin:22px 0 8px}
.day{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 14px 6px;margin:0 0 12px}
.day h2{font-size:24px;margin-bottom:8px}
.pt{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 10px;padding:8px 0;border-top:1px solid var(--line)}
.pt:first-of-type{border-top:0}
.tg{align-self:start;display:inline-flex;align-items:center;min-height:28px;padding:0 10px;border-radius:99px;background:var(--c);color:#fff;font-weight:700;font-size:14px;white-space:nowrap}
.pt p{margin:0;overflow-wrap:anywhere}
.pt small{grid-column:2;color:var(--mute);font-size:13px}
.empty{color:var(--mute);margin:24px 2px}
</style></head><body>
<header class="top"><div><h1>__VENUE__ briefings</h1><p>Daily updates from the site manager</p></div></header>
<main>
  <div class="f">
    <label>Month<select id="mon"></select></label>
    <label>Date<select id="date"></select></label>
    <label class="cal">Pick on calendar<input type="date" id="cal"></label>
    <input class="q" type="search" id="q" placeholder="Search the briefings" aria-label="Search">
  </div>
  <div class="chips" id="tags"></div>
  <div class="sum"><span id="count"></span><button id="clear" hidden>Clear filters</button></div>
  <div id="list"></div>
</main>
<script>
(function(){
var DATA=__DATA__;
var PAL=['#d4374a','#e07b12','#b8860b','#23914f','#2f6fdb','#7c4ddb','#0e8789','#c23b8f'];
var st={mon:'',date:'',tag:'',q:''};
function $(s){return document.querySelector(s)}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function col(t){var h=0;for(var i=0;i<t.length;i++)h=(h*31+t.charCodeAt(i))>>>0;return PAL[h%PAL.length]}
function pd(s){var p=s.split('-');return new Date(+p[0],+p[1]-1,+p[2]||1)}
function dayName(s){return pd(s).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}
function monName(m){return pd(m+'-01').toLocaleDateString('en-GB',{month:'long',year:'numeric'})}
function uniq(a){var o=[];a.forEach(function(x){if(o.indexOf(x)<0)o.push(x)});return o}
DATA.sort(function(a,b){return a.date===b.date?(a.time<b.time?-1:1):(a.date<b.date?1:-1)});
var dates=uniq(DATA.map(function(d){return d.date}));
var mons=uniq(dates.map(function(d){return d.slice(0,7)}));
$('#mon').innerHTML='<option value="">All months</option>'+mons.map(function(m){return '<option value="'+esc(m)+'">'+esc(monName(m))+'</option>'}).join('');
$('#date').innerHTML='<option value="">All dates</option>'+dates.map(function(d){return '<option value="'+esc(d)+'">'+esc(dayName(d))+'</option>'}).join('');
if(dates.length){$('#cal').max=dates[0];$('#cal').min=dates[dates.length-1]}
function render(){
  var counts={};
  var base=DATA.filter(function(d){
    if(st.mon&&d.date.slice(0,7)!==st.mon)return false;
    if(st.date&&d.date!==st.date)return false;
    if(st.q&&(d.text+' '+d.tag).toLowerCase().indexOf(st.q)<0)return false;
    return true;
  });
  base.forEach(function(d){counts[d.tag]=(counts[d.tag]||0)+1});
  var allTags=uniq(DATA.map(function(d){return d.tag})).sort();
  $('#tags').innerHTML='<button class="chip" data-t="" aria-pressed="'+(!st.tag)+'">All tags</button>'+allTags.map(function(t){return '<button class="chip" data-t="'+esc(t)+'" style="--c:'+col(t)+'" aria-pressed="'+(st.tag===t)+'">'+esc(t)+'<b>'+(counts[t]||0)+'</b></button>'}).join('');
  var rows=st.tag?base.filter(function(d){return d.tag===st.tag}):base;
  var days=uniq(rows.map(function(d){return d.date}));
  $('#count').textContent=rows.length+(rows.length===1?' point':' points')+' on '+days.length+(days.length===1?' day':' days');
  $('#clear').hidden=!(st.mon||st.date||st.tag||st.q);
  if(!rows.length){$('#list').innerHTML='<p class="empty">'+(DATA.length?'No briefing matches. Try another date or tag, or clear the filters.':'No briefings yet.')+'</p>';return}
  var h='',lastM='';
  days.forEach(function(d){
    var m=d.slice(0,7);if(m!==lastM&&!st.date){h+='<p class="mon">'+esc(monName(m))+'</p>';lastM=m}
    h+='<section class="day"><h2>'+esc(dayName(d))+'</h2>'+rows.filter(function(x){return x.date===d}).map(function(x){return '<div class="pt"><span class="tg" style="--c:'+col(x.tag)+'">'+esc(x.tag)+'</span><p>'+esc(x.text)+'</p>'+(x.time?'<small>'+esc(x.time)+'</small>':'')+'</div>'}).join('')+'</section>';
  });
  $('#list').innerHTML=h;
}
$('#mon').onchange=function(){st.mon=this.value;st.date='';$('#date').value='';$('#cal').value='';render()};
$('#date').onchange=function(){st.date=this.value;st.mon='';$('#mon').value='';$('#cal').value=this.value;render()};
$('#cal').onchange=function(){st.date=this.value;st.mon='';$('#mon').value='';$('#date').value=dates.indexOf(this.value)>=0?this.value:'';render()};
$('#q').oninput=function(){st.q=this.value.trim().toLowerCase();render()};
$('#tags').onclick=function(e){var b=e.target.closest('[data-t]');if(!b)return;st.tag=b.getAttribute('data-t');render()};
$('#clear').onclick=function(){st={mon:'',date:'',tag:'',q:''};$('#mon').value='';$('#date').value='';$('#cal').value='';$('#q').value='';render()};
render();
})();
</script></body></html>`;
