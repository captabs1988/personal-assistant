/**
 * Personal Assistant: live owner updates page, AI wording, device sync and daily Google Drive backup.
 *
 * First time:
 * 1. Make a new Google Sheet. Extensions > Apps Script. Delete what is there and paste this whole file. Save.
 * 2. Pick "setup" in the function list, press Run, and allow the permissions. The log shows your WRITE KEY.
 * 3. Deploy > New deployment > Web app > Execute as: Me > Who has access: Anyone > Deploy. Copy the link.
 * 4. In the app: Menu > Owner page and Google Drive backup. Paste the link and the key. Tap Test.
 *
 * AI wording (optional, a few pence a month):
 * 5. Project Settings (cog) > Script Properties > Add property:
 *    ANTHROPIC_KEY = your Claude API key   (or OPENAI_KEY = your OpenAI key)
 * 6. Pick "testAI" in the function list and press Run. Allow the new permission. The log shows a tidied example.
 *
 * Editing on the owner page (optional):
 * 7. Project Settings > Script Properties > Add property: EDIT_PIN = a PIN only you know (6 digits or more is best).
 *    "Post an update" (talk, type or paste) and Edit then show on the owner page. Both ask for the PIN.
 *    5 wrong PINs lock editing for 15 minutes.
 *
 * Updating this code later: paste, Save, then Deploy > Manage deployments > pencil > Version: New version > Deploy.
 * The owner link only ever shows the owner updates. Never your app, tasks or recordings.
 */
const VENUE = 'Terminal Kingston';
const SHEET = 'Briefings';
const KEEP_FILES = 120;
const ANTHROPIC_MODEL = 'claude-haiku-5-5';
const OPENAI_MODEL = 'gpt-5-mini';
const DEFAULT_TAGS = ['Plumbing', 'Kayana', 'Waste management', 'Staffing', 'Licensing', 'Cleaning', 'Vendors', 'Maintenance', 'Customers', 'Money'];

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

/** Checks the AI key works and allows the script to call it. */
function testAI() {
  const pts = polish_('Plumbing. Um so the engineer came in this morning and he cleared the drain downstairs, invoice is coming later, should be about 180 quid', []);
  Logger.log(pts ? JSON.stringify(pts) : 'No AI key found. Add ANTHROPIC_KEY or OPENAI_KEY in Project Settings > Script Properties.');
}

/** Makes a fresh owner key. The old owner link stops working. */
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
  try {
    switch (body.action) {
      case 'ping':
        return json_({ ok: true, venue: VENUE, ai: !!(p.getProperty('ANTHROPIC_KEY') || p.getProperty('OPENAI_KEY')), rev: +(p.getProperty('SYNC_REV') || 0) });
      case 'publish':
        locked_(function () { upsert_(Array.isArray(body.points) ? body.points : []); });
        return json_({ ok: true });
      case 'delete':
        locked_(function () { del_(Array.isArray(body.ids) ? body.ids : []); });
        return json_({ ok: true });
      case 'owner_add':
        return json_(ownerAdd_(body));
      case 'backup':
        locked_(function () {
          saveFile_('PA-backup-' + (/^\d{4}-\d\d-\d\d$/.test(body.date) ? body.date : today_()) + '.json', JSON.stringify(body.data || {}));
          prune_();
        });
        return json_({ ok: true });
      case 'owner_list':
        return json_({ ok: true, rows: rows_() });
      case 'ownerlink':
        return json_({ ok: true, url: ScriptApp.getService().getUrl() + '?k=' + p.getProperty('OWNER_KEY') });
      case 'sync_rev':
        return json_({ ok: true, rev: +(p.getProperty('SYNC_REV') || 0), at: +(p.getProperty('SYNC_AT') || 0) });
      case 'sync_get': {
        const rev = +(p.getProperty('SYNC_REV') || 0);
        let data = null;
        if (rev) { try { data = JSON.parse(syncFile_().getBlob().getDataAsString() || 'null'); } catch (err) { data = null; } }
        return json_({ ok: true, rev: rev, data: data });
      }
      case 'sync_put':
        return json_(locked_(function () {
          const rev = +(p.getProperty('SYNC_REV') || 0);
          if (!body.force && +body.base !== rev) return { ok: false, error: 'conflict', rev: rev };
          syncFile_().setContent(JSON.stringify(body.data || {}));
          p.setProperty('SYNC_REV', String(rev + 1));
          p.setProperty('SYNC_AT', String(Date.now()));
          return { ok: true, rev: rev + 1 };
        }));
      default:
        return json_({ ok: false, error: 'Unknown action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

/* ---------- one recording in, tidy owner updates out, live straight away ---------- */
function ownerAdd_(body) {
  const note = String(body.note || '').trim().slice(0, 4000);
  if (!note) return { ok: false, error: 'Empty note' };
  let pts = null, ai = false, aiError = '';
  try { pts = polish_(note, Array.isArray(body.tags) ? body.tags : []); ai = !!pts; } catch (err) { aiError = String(err.message || err).slice(0, 160); }
  if (!pts || !pts.length) pts = [fallback_(note)];
  const now = new Date();
  const date = /^\d{4}-\d\d-\d\d$/.test(body.date) ? body.date : today_();
  const time = /^\d\d:\d\d$/.test(body.time || '') ? body.time : Utilities.formatDate(now, tz_(), 'HH:mm');
  const base = String(body.id || key_().slice(0, 10)).slice(0, 30);
  const out = pts.map(function (x, i) { return { id: base + '-' + i, date: date, time: time, tag: x.tag, text: x.text }; });
  locked_(function () { upsert_(out); });
  return { ok: true, ai: ai, aiError: aiError, points: out };
}

function polish_(note, tags) {
  const p = PropertiesService.getScriptProperties();
  const ak = p.getProperty('ANTHROPIC_KEY'), ok = p.getProperty('OPENAI_KEY');
  if (!ak && !ok) return null;
  const seen = {};
  const list = tags.concat(DEFAULT_TAGS).filter(function (t) { t = String(t || '').trim(); if (!t || seen[t.toLowerCase()]) return false; seen[t.toLowerCase()] = 1; return true; }).slice(0, 30).join(', ');
  const sys = 'You turn a site manager\'s spoken update into clear, professional updates for the owner of ' + VENUE + ', a food court. ' +
    'Rules: British English. Fix grammar and remove filler words. Keep every fact, name, number, time and cost. Never add facts. ' +
    'Each update is one or two short sentences, 35 words or fewer. Say clearly what is done and what is still pending. Never use dashes as punctuation. ' +
    'If the note holds several separate updates, split them. Give each a short tag of 1 to 3 words for the issue area, reusing one of these when it fits: ' + list + '. ' +
    'If the speaker names a tag at the start, use it. Reply with JSON only, in this shape: {"points":[{"tag":"Plumbing","text":"..."}]}';
  let txt = '';
  if (ak) {
    const r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-api-key': ak, 'anthropic-version': '2023-06-01' },
      payload: JSON.stringify({ model: ANTHROPIC_MODEL, max_tokens: 4000, system: sys, messages: [{ role: 'user', content: note }] })
    });
    if (r.getResponseCode() !== 200) throw new Error('Claude API ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
    const j = JSON.parse(r.getContentText());
    txt = (j.content || []).map(function (c) { return c.text || ''; }).join('');
  } else {
    const r = UrlFetchApp.fetch('https://api.openai.com/v1/chat/completions', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + ok },
      payload: JSON.stringify({ model: OPENAI_MODEL, messages: [{ role: 'system', content: sys }, { role: 'user', content: note }] })
    });
    if (r.getResponseCode() !== 200) throw new Error('OpenAI API ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
    const j = JSON.parse(r.getContentText());
    txt = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
  }
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('The AI did not answer in the right format');
  const o = JSON.parse(m[0]);
  const pts = (o.points || []).map(function (x) {
    return {
      tag: String(x.tag || 'General').trim().slice(0, 40) || 'General',
      text: String(x.text || '').replace(/\s*[\u2014\u2013]\s*/g, ', ').trim().slice(0, 600)
    };
  }).filter(function (x) { return x.text; });
  return pts.length ? pts : null;
}

function fallback_(note) {
  let tag = 'General', text = note.replace(/\s+/g, ' ').trim();
  const m = text.match(/^([A-Za-z][A-Za-z &]{1,24}?)\s*[|:.]\s+(.+)$/);
  if (m && m[1].trim().split(/\s+/).length <= 3) { tag = m[1].trim(); text = m[2]; }
  tag = tag.charAt(0).toUpperCase() + tag.slice(1);
  text = text.charAt(0).toUpperCase() + text.slice(1);
  if (!/[.!?]$/.test(text)) text += '.';
  return { tag: tag, text: text };
}

/* ---------- the owner opens this ---------- */
function doGet(e) {
  const p = PropertiesService.getScriptProperties();
  const k = e && e.parameter && e.parameter.k;
  if (!k || k !== p.getProperty('OWNER_KEY')) {
    return HtmlService.createHtmlOutput('<p style="font:17px sans-serif;padding:24px">This link is not valid. Please ask for a new one.</p>').setTitle('Updates');
  }
  const data = JSON.stringify(rows_()).replace(/</g, '\\u003c');
  const html = OWNER_HTML
    .replace('__DATA__', function () { return data; })
    .replace('__KEY__', function () { return JSON.stringify(k); })
    .replace('__EDIT__', function () { return p.getProperty('EDIT_PIN') ? 'true' : 'false'; })
    .replace('__AI__', function () { return p.getProperty('ANTHROPIC_KEY') || p.getProperty('OPENAI_KEY') ? 'true' : 'false'; })
    .replace(/__VENUE__/g, function () { return VENUE; });
  return HtmlService.createHtmlOutput(html)
    .setTitle(VENUE + ' updates')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** The owner page calls this every minute to stay live. */
function ownerData(k) {
  if (!k || k !== PropertiesService.getScriptProperties().getProperty('OWNER_KEY')) throw new Error('This link is not valid');
  return { rows: rows_(), at: Date.now() };
}

/* ---------- editing on the owner page, with the PIN ---------- */
function editOk_(k, pin) {
  const p = PropertiesService.getScriptProperties();
  if (!k || k !== p.getProperty('OWNER_KEY')) throw new Error('This link is not valid');
  const want = String(p.getProperty('EDIT_PIN') || '');
  if (!want) throw new Error('Editing is switched off');
  const cache = CacheService.getScriptCache();
  const fails = +(cache.get('pinFails') || 0);
  if (fails >= 5) throw new Error('Too many wrong passwords. Try again in 15 minutes');
  if (String(pin || '') !== want) {
    cache.put('pinFails', String(fails + 1), 900);
    throw new Error(fails + 1 >= 5 ? 'Too many wrong passwords. Try again in 15 minutes' : 'Wrong password');
  }
  cache.remove('pinFails');
}

/** Checks the PIN before the page switches to edit mode. */
function ownerPin(k, pin) {
  editOk_(k, pin);
  return { ok: true };
}

/** Saves one update (new or changed) from the owner page. */
function ownerSave(k, pin, pt) {
  editOk_(k, pin);
  pt = pt || {};
  const text = String(pt.text || '').trim();
  if (!text) throw new Error('Write the update first');
  const id = /^[\w-]{1,40}$/.test(String(pt.id || '')) ? String(pt.id) : 'o' + Date.now().toString(36);
  locked_(function () {
    upsert_([{ id: id, date: pt.date, time: pt.time, tag: String(pt.tag || '').trim() || 'General', text: text }]);
  });
  return { rows: rows_(), at: Date.now() };
}

/** Posts one or many updates from the box at the top of the owner page. */
function ownerPost(k, pin, pts) {
  editOk_(k, pin);
  pts = (Array.isArray(pts) ? pts : []).filter(function (pt) { return pt && String(pt.text || '').trim(); });
  if (!pts.length) throw new Error('Write the update first');
  if (pts.length > 200) throw new Error('That is ' + pts.length + ' updates. Post up to 200 at a time');
  const base = 'w' + Date.now().toString(36);
  const clean = pts.map(function (pt, i) {
    return {
      id: /^[\w-]{1,40}$/.test(String(pt.id || '')) ? String(pt.id) : base + '-' + i,
      date: pt.date, time: pt.time, tag: String(pt.tag || '').trim() || 'General', text: String(pt.text).trim()
    };
  });
  locked_(function () { upsert_(clean); });
  return { rows: rows_(), at: Date.now(), ids: clean.map(function (x) { return x.id; }) };
}

/** AI wording for the box at the top. Nothing is posted here: the page shows the result first. */
function ownerTidy(k, pin, text) {
  editOk_(k, pin);
  const note = String(text || '').trim();
  if (!note) throw new Error('Write or say something first');
  if (note.length > 8000) throw new Error('Too long to tidy in one go. Try half of it');
  const tags = [];
  rows_().forEach(function (r) { if (tags.indexOf(r.tag) < 0) tags.push(r.tag); });
  let pts = null;
  try { pts = polish_(note, tags); } catch (err) { console.error(err); }
  if (!pts) throw new Error('AI wording did not work just now. You can still post your own words');
  return { points: pts };
}

/** Deletes one update, or a list of them, from the owner page. */
function ownerRemove(k, pin, id) {
  editOk_(k, pin);
  locked_(function () { del_([].concat(id || [])); });
  return { rows: rows_(), at: Date.now() };
}

/* ---------- every night: copy the owner updates to Drive ---------- */
function dailyBackup() {
  saveFile_('Owner-briefings-' + today_() + '.json', JSON.stringify(rows_()));
  prune_();
}

/* ---------- helpers ---------- */
function key_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 40); }
function tz_() { return Session.getScriptTimeZone() || 'Europe/London'; }
function today_() { return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd'); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function locked_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}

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

function syncFile_() {
  const f = folder_();
  const it = f.getFilesByName('PA-sync.json');
  return it.hasNext() ? it.next() : f.createFile('PA-sync.json', 'null', MimeType.PLAIN_TEXT);
}

function cellDate_(v) { return v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy-MM-dd') : String(v || ''); }
function cellTime_(v) { return v instanceof Date ? Utilities.formatDate(v, tz_(), 'HH:mm') : String(v || ''); }

function rows_() {
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, 6).getValues()
    .filter(function (r) { return r[0] && r[4]; })
    .map(function (r) {
      return { id: String(r[0]), date: cellDate_(r[1]), time: cellTime_(r[2]), tag: String(r[3] || 'General'), text: String(r[4]), at: r[5] instanceof Date ? r[5].getTime() : 0 };
    });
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
  while (it.hasNext()) { const f = it.next(); if (f.getName() !== 'PA-sync.json') files.push(f); }
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  files.slice(KEEP_FILES).forEach(function (f) { f.setTrashed(true); });
}

/* ---------- the owner page: tags on top, date, day and time on the left, live every minute ---------- */
const OWNER_HTML = String.raw`<!DOCTYPE html>
<html lang="en-GB"><head><meta charset="utf-8"><base target="_top">
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Barlow:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#e3ebe5,#0a1210);--card:light-dark(#fff,#15211d);--ink:light-dark(#0f1f1a,#e6efe9);--mute:light-dark(#50655c,#9cb0a7);--line:light-dark(#cbd8d0,#28362f);--soft:light-dark(#eef3ef,#101a17);--rail:#0f3b35;--ok:#1f8a5b;--new:#d97706}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 Barlow,system-ui,sans-serif}
h1,h2,h3{font-family:'Barlow Condensed',Barlow,sans-serif;font-weight:700;line-height:1.05;margin:0}
button{font:inherit;color:inherit;cursor:pointer}
.top{background:var(--rail);color:#eaf4ef;padding:14px max(3vw,16px)}
.top>div{max-width:1180px;margin:auto;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.top h1{font-size:30px}.top p{margin:0;opacity:.85;font-size:15px}
.live{margin-left:auto;display:flex;align-items:center;gap:8px;font-weight:600;font-size:15px;background:#ffffff1a;border-radius:99px;padding:4px 12px}
.live i{width:10px;height:10px;border-radius:50%;background:#5fe39a;box-shadow:0 0 0 3px #5fe39a33}
.live.off i{background:#f0a35a;box-shadow:none}
.tagbar{position:sticky;top:0;z-index:5;background:var(--bg);border-bottom:1px solid var(--line)}
.tagbar>div{max-width:1180px;margin:auto;padding:10px max(3vw,16px);display:flex;gap:8px;overflow-x:auto;scrollbar-width:thin}
.chip{flex:none;min-height:40px;padding:0 14px;border-radius:99px;border:1.5px solid var(--c,var(--line));background:var(--card);font-weight:600;font-size:15px;white-space:nowrap}
.chip[aria-pressed=true]{background:var(--c,var(--rail));border-color:var(--c,var(--rail));color:#fff}
.chip b{opacity:.75;margin-left:4px}
.wrap{max-width:1180px;margin:auto;padding:16px max(3vw,16px) 40px;display:grid;grid-template-columns:300px minmax(0,1fr);gap:20px;align-items:start}
.side{position:sticky;top:76px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;display:grid;gap:14px}
.side h3{font-size:19px;color:var(--mute)}
.cal .hd{display:flex;align-items:center;gap:6px;margin-bottom:6px}
.cal .hd strong{flex:1;font:700 20px 'Barlow Condensed',sans-serif}
.nav{width:40px;height:40px;border-radius:10px;border:1px solid var(--line);background:var(--card);font-weight:700}
.grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px;text-align:center}
.grid span{font-size:13px;color:var(--mute);font-weight:600;padding:2px 0}
.d{position:relative;aspect-ratio:1;min-height:36px;border-radius:9px;border:1px solid transparent;background:none;font-weight:600;font-size:15px;color:var(--mute)}
.d.has{color:var(--ink);background:var(--soft);border-color:var(--line)}
.d.has::after{content:'';position:absolute;left:50%;bottom:4px;width:5px;height:5px;margin-left:-2.5px;border-radius:50%;background:var(--ok)}
.d.today{border-color:var(--rail)}
.d[aria-pressed=true]{background:var(--rail);color:#fff;border-color:var(--rail)}
.d[aria-pressed=true]::after{background:#fff}
.d:disabled{opacity:.45;cursor:default}
.days{display:grid;gap:4px;max-height:220px;overflow:auto}
.day{display:flex;justify-content:space-between;gap:8px;min-height:40px;align-items:center;padding:0 10px;border-radius:9px;border:1px solid var(--line);background:var(--card);font-weight:600;text-align:left}
.day small{color:var(--mute)}
.day[aria-pressed=true]{background:var(--rail);border-color:var(--rail);color:#fff}.day[aria-pressed=true] small{color:#d9e9e1}
.seg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.seg button{min-height:40px;border-radius:9px;border:1px solid var(--line);background:var(--card);font-weight:700;font-size:15px}
.seg button[aria-pressed=true]{background:var(--rail);border-color:var(--rail);color:#fff}
input[type=search]{width:100%;min-height:44px;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;padding:8px 12px;font:16px Barlow,sans-serif}
.clear{min-height:42px;border-radius:10px;border:1px solid var(--line);background:var(--soft);font-weight:700}
.sum{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:0 0 12px}
.sum h2{font-size:28px}.sum span{color:var(--mute);font-weight:600}
.mon{font:700 22px 'Barlow Condensed',sans-serif;color:var(--mute);margin:20px 0 8px}
.dsec{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 16px 4px;margin:0 0 14px}
.dsec h3{font-size:23px;margin:2px 0 6px}
.up{display:grid;grid-template-columns:56px minmax(0,1fr);gap:4px 12px;padding:10px 0;border-top:1px solid var(--line)}
.dsec h3+.up{border-top:0}
.up time{font:700 20px 'Barlow Condensed',sans-serif;color:var(--mute);font-variant-numeric:tabular-nums;padding-top:2px}
.up .b{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px}
.tg{display:inline-flex;align-items:center;min-height:26px;padding:0 10px;border-radius:99px;background:var(--c);color:#fff;font-weight:700;font-size:14px;white-space:nowrap}
.nw{display:inline-flex;align-items:center;min-height:24px;padding:0 8px;border-radius:6px;background:var(--new);color:#fff;font-weight:700;font-size:13px}
.up p{grid-column:2;margin:0;font-size:17px;overflow-wrap:anywhere}
.empty{color:var(--mute);background:var(--card);border:1px dashed var(--line);border-radius:14px;padding:24px}
.toggle{display:none}
.editb{min-height:36px;border-radius:99px;border:1px solid #ffffff55;background:#ffffff1a;color:#fff;font-weight:700;padding:0 16px}
.editb[aria-pressed=true]{background:#fff;color:var(--rail)}
.up .eb{grid-column:2;display:flex;gap:8px;margin-top:4px}
.eb button{min-height:38px;border-radius:9px;border:1px solid var(--line);background:var(--soft);font-weight:700;padding:0 14px}
.eb .del{color:#b42318}
.eb .del.armed{background:#b42318;color:#fff;border-color:#b42318}
.post{max-width:1180px;margin:auto;padding:14px max(3vw,16px) 4px}
.post[hidden],.post [hidden]{display:none}
.popen{width:100%;min-height:60px;border-radius:14px;border:0;background:var(--ok);color:#fff;font-weight:700;font-size:20px;padding:8px 16px;line-height:1.2}
.popen small{display:block;font-size:14px;font-weight:600}
.pbox{background:var(--card);border:2px solid var(--ok);border-radius:14px;padding:14px;display:grid;gap:10px}
.phd{display:flex;align-items:center;justify-content:space-between;gap:10px}
.phd h2{font-size:25px}
.pbox button{min-height:44px;border-radius:10px;border:1px solid var(--line);background:var(--soft);font-weight:700;padding:0 14px}
.pbox .talk{display:flex;align-items:center;justify-content:center;gap:10px;min-height:58px;font-size:19px;background:var(--rail);border-color:var(--rail);color:#fff}
.pbox .talk svg{width:24px;height:24px;flex:none}
.pbox .talk[aria-pressed=true]{background:#b42318;border-color:#b42318}
.pst{margin:0;color:var(--mute);font-weight:600;font-size:15px;overflow-wrap:anywhere}
.pst:empty{display:none}
.pbox textarea,.pbox input{width:100%;border:1px solid var(--line);background:var(--bg);color:var(--ink);border-radius:10px;padding:10px 12px;font:17px/1.45 Barlow,sans-serif}
.pbox textarea{min-height:124px;max-height:46vh;resize:vertical}
.pbox input{min-height:44px;font-size:16px}
.prow{display:flex;flex-wrap:wrap;gap:8px}
.pbox .pgo{min-height:56px;font-size:20px;background:var(--ok);border-color:var(--ok);color:#fff}
.pbox .pgo:disabled{opacity:.5;cursor:default}
.plist{display:grid;gap:8px;max-height:52vh;overflow:auto}
.pi{display:grid;grid-template-columns:minmax(0,1fr) 44px;gap:4px 8px;align-items:start;background:var(--soft);border:1px solid var(--line);border-radius:12px;padding:8px 8px 10px 12px}
.pi .b{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;min-height:44px}
.pi .b span{color:var(--mute);font-weight:600;font-size:14px}
.pbox .pi .ptag{min-height:36px;border-radius:99px;background:var(--c);border-color:var(--c);color:#fff;font-size:15px}
.pbox .pi .px{padding:0;width:44px;background:none;border-color:transparent;font-size:24px;line-height:1;color:var(--mute)}
.pi p{grid-column:1/-1;margin:0;overflow-wrap:anywhere}
.mask{position:fixed;inset:0;background:#0009;display:none;align-items:flex-start;justify-content:center;z-index:20;padding:max(12px,6vh) 12px 12px}
.mask.on{display:flex}
.sheet{background:var(--card);border-radius:16px;padding:16px;width:min(560px,100%);display:grid;gap:10px;max-height:88vh;overflow:auto}
.sheet h3{font-size:25px}
.sheet label{display:grid;gap:4px;font-weight:600;color:var(--mute);font-size:14px}
.sheet input,.sheet textarea{width:100%;min-height:44px;border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:10px;padding:8px 12px;font:16px Barlow,sans-serif}
.sheet textarea{min-height:130px;resize:vertical}
.two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.acts{display:flex;gap:8px;justify-content:flex-end}
.acts button{min-height:46px;border-radius:10px;border:1px solid var(--line);background:var(--soft);font-weight:700;padding:0 18px}
.acts .go{background:var(--rail);color:#fff;border-color:var(--rail)}
.err{color:#b42318;font-weight:600;margin:0}
.err:empty{display:none}
.tchips{display:flex;flex-wrap:wrap;gap:6px}
.tchips button{min-height:34px;border-radius:99px;border:1.5px solid var(--c);background:var(--card);font-weight:600;font-size:14px;padding:0 12px}
.tchips button[aria-pressed=true]{background:var(--c);color:#fff}
.toast{position:fixed;left:50%;top:14px;transform:translateX(-50%);background:#0f1f1a;color:#fff;padding:10px 16px;border-radius:10px;font-weight:600;z-index:30;display:none;max-width:90vw}
@media(max-width:820px){
  .wrap{grid-template-columns:minmax(0,1fr)}
  .side{position:static;display:none}
  .side.open{display:grid}
  .toggle{display:flex;align-items:center;justify-content:space-between;width:100%;min-height:48px;border-radius:12px;border:1px solid var(--line);background:var(--card);padding:0 14px;font-weight:700}
  .up{grid-template-columns:48px minmax(0,1fr)}
}
</style></head><body>
<header class="top"><div><div><h1>__VENUE__ updates</h1><p>From the site manager</p></div><span class="live" id="live"><i></i><span id="liveT">Live</span></span><button class="editb" id="editb" aria-pressed="false" hidden>Edit</button></div></header>
<section class="post" id="post" aria-label="Post an update" hidden>
  <button class="popen" id="pOpen">Post an update<small>Talk, type or paste. Password needed.</small></button>
  <div class="pbox" id="pBox" hidden>
    <div class="phd"><h2>Post updates</h2><button id="pClose">Close</button></div>
    <button class="talk" id="talk" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg><span id="talkT">Tap to talk</span></button>
    <p class="pst" id="pSt" role="status"></p>
    <textarea id="pT" aria-label="Updates, one per line" placeholder="Or type here, or paste from ChatGPT.&#10;Each line is one update."></textarea>
    <div class="prow"><button id="pAI" hidden>Tidy with AI</button><button id="pBack" hidden>Undo tidy</button><button id="pWhen" aria-expanded="false">For another day</button><button id="pClr">Clear</button></div>
    <div class="two" id="pWhenB" hidden><input type="date" id="pD" aria-label="Date"><input type="time" id="pH" aria-label="Time"></div>
    <div class="plist" id="pL"></div>
    <p class="pst" id="pSkip"></p>
    <p class="err" id="pErr" role="alert"></p>
    <button class="pgo" id="pGo" disabled>Post update</button>
    <div class="prow" id="pDone" hidden><p class="pst" id="pDoneT" style="flex:1;align-self:center"></p><button id="pUndo">Undo</button></div>
  </div>
</section>
<div class="tagbar"><div id="tags"></div></div>
<div class="wrap">
  <div>
    <button class="toggle" id="tgl" aria-expanded="false"><span id="tglT">Date and time: all</span><span>Change</span></button>
    <aside class="side" id="side">
      <div class="cal"><div class="hd"><button class="nav" id="prev" aria-label="Previous month">&lsaquo;</button><strong id="mon"></strong><button class="nav" id="next" aria-label="Next month">&rsaquo;</button></div><div class="grid" id="grid"></div></div>
      <div><h3>Days with updates</h3><div class="days" id="days" style="margin-top:6px"></div></div>
      <div><h3>Time of day</h3><div class="seg" id="time" style="margin-top:6px"></div></div>
      <input type="search" id="q" placeholder="Search updates" aria-label="Search updates">
      <button class="clear" id="clear">Show everything</button>
    </aside>
  </div>
  <main><div class="sum"><h2 id="title">All updates</h2><span id="count"></span></div><div id="list"></div></main>
</div>
<div class="mask" id="mask">
  <div class="sheet" id="pinS"><h3>Enter the password</h3><input type="password" id="pin" inputmode="numeric" autocomplete="off" aria-label="Password"><p class="err" id="pinErr"></p><div class="acts"><button id="pinNo">Cancel</button><button class="go" id="pinGo">Unlock</button></div></div>
  <div class="sheet" id="formS"><h3 id="fT">Edit update</h3><div class="two"><label>Date<input type="date" id="fD"></label><label>Time<input type="time" id="fH"></label></div><label>Tag: tap one, or type a new one<input id="fG" autocomplete="off" maxlength="40"></label><div class="tchips" id="fC"></div><label>Update<textarea id="fX"></textarea></label><p class="err" id="fErr"></p><div class="acts"><button id="fNo">Cancel</button><button class="go" id="fGo">Save</button></div></div>
  <div class="sheet" id="tagS"><h3>Pick a tag</h3><div class="tchips" id="tC"></div><label>Or type a new one<input id="tN" autocomplete="off" maxlength="40"></label><div class="acts"><button id="tNo">Cancel</button><button id="tAll">Use for all</button><button class="go" id="tGo">Use</button></div></div>
</div>
<div class="toast" id="toast" role="status"></div>
<script>
(function(){
var DATA=__DATA__,KEY=__KEY__,EDIT=__EDIT__,AI=__AI__,pin='',editing=false,cur=null,pinNext=null;
var PAL=['#d4374a','#e07b12','#b8860b','#23914f','#2f6fdb','#7c4ddb','#0e8789','#c23b8f'];
var TIMES=[['all','All day'],['am','Morning'],['pm','Afternoon'],['eve','Evening']];
var st={date:'',tag:'',time:'all',q:''},view=new Date(),lastVisit=0;
try{lastVisit=+localStorage.getItem('owLast')||0}catch(e){}
setTimeout(function(){try{localStorage.setItem('owLast',String(Date.now()))}catch(e){}},4000);
function $(s){return document.querySelector(s)}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function col(t){var h=0;for(var i=0;i<t.length;i++)h=(h*31+t.charCodeAt(i))>>>0;return PAL[h%PAL.length]}
function pad(n){return (n<10?'0':'')+n}
function ymd(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
function pd(s){var p=s.split('-');return new Date(+p[0],+p[1]-1,+p[2]||1)}
function dayName(s){return pd(s).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}
function shortDay(s){return pd(s).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})}
function slot(t){if(!t)return 'all';var h=+t.slice(0,2);return h<12?'am':h<17?'pm':'eve'}
function counts(){var c={};DATA.forEach(function(d){c[d.date]=(c[d.date]||0)+1});return c}
function sortData(){DATA.sort(function(a,b){return a.date===b.date?(a.time<b.time?1:a.time>b.time?-1:0):(a.date<b.date?1:-1)})}
function base(){return DATA.filter(function(d){
  if(st.date&&d.date!==st.date)return false;
  if(st.time!=='all'&&slot(d.time)!==st.time)return false;
  if(st.q&&(d.text+' '+d.tag).toLowerCase().indexOf(st.q)<0)return false;
  return true;
})}
function renderTags(b){
  var c={},all={};b.forEach(function(d){c[d.tag]=(c[d.tag]||0)+1});DATA.forEach(function(d){all[d.tag]=1});
  $('#tags').innerHTML='<button class="chip" data-t="" aria-pressed="'+(!st.tag)+'">All tags<b>'+b.length+'</b></button>'+Object.keys(all).sort().map(function(t){return '<button class="chip" data-t="'+esc(t)+'" style="--c:'+col(t)+'" aria-pressed="'+(st.tag===t)+'">'+esc(t)+'<b>'+(c[t]||0)+'</b></button>'}).join('');
}
function renderCal(){
  var c=counts(),y=view.getFullYear(),m=view.getMonth(),first=new Date(y,m,1),start=(first.getDay()+6)%7,n=new Date(y,m+1,0).getDate(),T=ymd(new Date());
  $('#mon').textContent=first.toLocaleDateString('en-GB',{month:'long',year:'numeric'});
  var h=['Mo','Tu','We','Th','Fr','Sa','Su'].map(function(x){return '<span>'+x+'</span>'}).join('');
  for(var i=0;i<start;i++)h+='<span></span>';
  for(var d=1;d<=n;d++){var s=ymd(new Date(y,m,d));h+='<button class="d'+(c[s]?' has':'')+(s===T?' today':'')+'" data-d="'+s+'" aria-pressed="'+(st.date===s)+'"'+(c[s]?'':' disabled')+' aria-label="'+esc(dayName(s))+(c[s]?', '+c[s]+' updates':', no updates')+'">'+d+'</button>'}
  $('#grid').innerHTML=h;
}
function renderDays(){
  var c=counts();
  $('#days').innerHTML=Object.keys(c).sort().reverse().slice(0,60).map(function(s){return '<button class="day" data-d="'+s+'" aria-pressed="'+(st.date===s)+'"><span>'+esc(shortDay(s))+'</span><small>'+c[s]+'</small></button>'}).join('')||'<span style="color:var(--mute)">No updates yet</span>';
  $('#time').innerHTML=TIMES.map(function(t){return '<button data-tm="'+t[0]+'" aria-pressed="'+(st.time===t[0])+'">'+t[1]+'</button>'}).join('');
}
function render(){
  sortData();
  var b=base(),rows=st.tag?b.filter(function(d){return d.tag===st.tag}):b,days=[];
  rows.forEach(function(d){if(days.indexOf(d.date)<0)days.push(d.date)});
  renderTags(b);renderCal();renderDays();
  var tl=TIMES.filter(function(t){return t[0]===st.time})[0][1];
  $('#title').textContent=st.date?dayName(st.date):(st.tag?st.tag:'All updates');
  $('#count').textContent=rows.length+(rows.length===1?' update':' updates')+(st.time!=='all'?' · '+tl:'')+(st.tag&&st.date?' · '+st.tag:'');
  $('#tglT').textContent='Date and time: '+(st.date?shortDay(st.date):'all days')+(st.time!=='all'?', '+tl.toLowerCase():'');
  if(!rows.length){$('#list').innerHTML='<p class="empty">'+(DATA.length?'Nothing matches. Pick another day, time or tag, or tap Show everything.':'No updates yet. They will appear here as soon as they are posted.')+'</p>';return}
  var h='',lastM='';
  days.forEach(function(d){
    var m=d.slice(0,7);if(!st.date&&m!==lastM){h+='<p class="mon">'+esc(pd(d).toLocaleDateString('en-GB',{month:'long',year:'numeric'}))+'</p>';lastM=m}
    h+='<section class="dsec"><h3>'+esc(dayName(d))+'</h3>'+rows.filter(function(x){return x.date===d}).map(function(x){
      return '<div class="up" data-id="'+esc(x.id)+'"><time>'+esc(x.time||'')+'</time><div class="b"><span class="tg" style="--c:'+col(x.tag)+'">'+esc(x.tag)+'</span>'+(lastVisit&&x.at>lastVisit?'<span class="nw">New</span>':'')+'</div><p>'+esc(x.text)+'</p>'+(editing?'<div class="eb"><button data-e="edit">Edit</button><button class="del" data-e="del">Delete</button></div>':'')+'</div>';
    }).join('')+'</section>';
  });
  $('#list').innerHTML=h;
}
$('#tags').onclick=function(e){var b=e.target.closest('[data-t]');if(!b)return;st.tag=b.getAttribute('data-t');render()};
$('#grid').onclick=function(e){var b=e.target.closest('[data-d]');if(!b||b.disabled)return;var d=b.getAttribute('data-d');st.date=st.date===d?'':d;render()};
$('#days').onclick=function(e){var b=e.target.closest('[data-d]');if(!b)return;var d=b.getAttribute('data-d');st.date=st.date===d?'':d;view=pd(d);render()};
$('#time').onclick=function(e){var b=e.target.closest('[data-tm]');if(!b)return;st.time=b.getAttribute('data-tm');render()};
$('#prev').onclick=function(){view=new Date(view.getFullYear(),view.getMonth()-1,1);renderCal()};
$('#next').onclick=function(){view=new Date(view.getFullYear(),view.getMonth()+1,1);renderCal()};
$('#q').oninput=function(){st.q=this.value.trim().toLowerCase();render()};
$('#clear').onclick=function(){st={date:'',tag:'',time:'all',q:''};$('#q').value='';view=new Date();render()};
$('#tgl').onclick=function(){var s=$('#side');s.classList.toggle('open');this.setAttribute('aria-expanded',s.classList.contains('open'))};
/* edit mode: PIN checked by the server on every save */
function hasRun(){return !!(window.google&&google.script&&google.script.run)}
function msg(e){return String(e&&e.message||e).replace(/^(Exception|Error):\s*/,'')}
function toast(t){var e=$('#toast');e.textContent=t;e.style.display='block';clearTimeout(toast.t);toast.t=setTimeout(function(){e.style.display='none'},2800)}
function openS(id){$('#mask').className='mask on';['pinS','formS','tagS'].forEach(function(x){$('#'+x).style.display=x===id?'grid':'none'})}
function askPin(next){pinNext=next;$('#pin').value='';$('#pinErr').textContent='';openS('pinS');setTimeout(function(){$('#pin').focus()},60)}
function closeS(){$('#mask').className='mask';cur=null}
function setEdit(on){editing=on;var b=$('#editb');b.setAttribute('aria-pressed',String(on));b.textContent=on?'Done':'Edit';render()}
function lockAgain(e){if(/password|switched off/i.test(msg(e))){pin='';setEdit(false)}}
if(EDIT)$('#editb').hidden=false;
$('#editb').onclick=function(){
  if(editing)return setEdit(false);
  if(pin)return setEdit(true);
  askPin(function(){setEdit(true);toast('Edit mode on')});
};
$('#pinNo').onclick=closeS;
$('#pin').onkeydown=function(e){if(e.key==='Enter')$('#pinGo').click()};
$('#pinGo').onclick=function(){
  var v=$('#pin').value.trim(),b=this;if(!v)return;
  if(!hasRun()){$('#pinErr').textContent='Editing works on the live owner link only';return}
  b.disabled=true;
  google.script.run.withSuccessHandler(function(){b.disabled=false;pin=v;closeS();if(pinNext)pinNext()}).withFailureHandler(function(e){b.disabled=false;$('#pinErr').textContent=msg(e)}).ownerPin(KEY,v);
};
function chips(){
  var all={},v=$('#fG').value.trim().toLowerCase();DATA.forEach(function(d){all[d.tag]=1});
  $('#fC').innerHTML=Object.keys(all).sort().map(function(t){return '<button type="button" data-t="'+esc(t)+'" style="--c:'+col(t)+'" aria-pressed="'+(t.toLowerCase()===v)+'">'+esc(t)+'</button>'}).join('');
}
function openForm(x){
  cur=x;
  $('#fD').value=cur.date;$('#fH').value=cur.time||'';$('#fG').value=cur.tag||'';$('#fX').value=cur.text||'';$('#fErr').textContent='';
  chips();openS('formS');
}
$('#fC').onclick=function(e){var b=e.target.closest('[data-t]');if(!b)return;$('#fG').value=b.getAttribute('data-t');chips()};
$('#fG').oninput=chips;
$('#fNo').onclick=closeS;
$('#mask').onclick=function(e){if(e.target===this)closeS()};
$('#fGo').onclick=function(){
  var pt={id:cur.id,date:$('#fD').value,time:$('#fH').value,tag:$('#fG').value.trim(),text:$('#fX').value.trim()},b=this;
  if(!/^\d{4}-\d\d-\d\d$/.test(pt.date)){$('#fErr').textContent='Pick a date';return}
  if(!pt.tag){$('#fErr').textContent='Tap a tag or type a new one';return}
  if(!pt.text){$('#fErr').textContent='Write the update first';return}
  b.disabled=true;b.textContent='Saving...';
  google.script.run.withSuccessHandler(function(r){b.disabled=false;b.textContent='Save';DATA=r.rows||[];closeS();render();toast('Saved. The owners see it now')})
    .withFailureHandler(function(e){b.disabled=false;b.textContent='Save';$('#fErr').textContent=msg(e);lockAgain(e)}).ownerSave(KEY,pin,pt);
};
$('#list').onclick=function(e){
  var b=e.target.closest('[data-e]');if(!b||!editing)return;
  var a=b.getAttribute('data-e');
  var row=b.closest('[data-id]'),id=row&&row.getAttribute('data-id'),x=DATA.filter(function(d){return d.id===id})[0];if(!x)return;
  if(a==='edit')return openForm(x);
  if(!b.classList.contains('armed')){b.classList.add('armed');b.textContent='Tap again to delete';setTimeout(function(){if(b.isConnected){b.classList.remove('armed');b.textContent='Delete'}},3500);return}
  b.disabled=true;
  google.script.run.withSuccessHandler(function(r){DATA=r.rows||[];render();toast('Deleted')}).withFailureHandler(function(err){b.disabled=false;toast(msg(err));lockAgain(err)}).ownerRemove(KEY,pin,id);
};
/* ---------- the post box at the top: talk, type or paste, one update or many ---------- */
var P={list:[],skip:[],ov:{},before:null,batch:'',last:[],busy:false,ti:-1};
var MONS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
var BUL=/^(?:[-*+>–](?=\s)|[•·▪▫◦‣►▶→●○]|\[[ xX✓]?\](?=\s)|[☐☑✅✔]️?|\(?\d{1,3}[.)](?=\s)|\(?[a-zA-Z][.)](?=\s))\s*/u;
var HEADC=/^(tags?|category|area|issue|topic|points?|updates?|notes?|date|day|time|details?|description|#|no\.?|text)$/i;
/* words that point to a tag when the line has none. The first name already used on the page wins */
var RULES=[
  [/\b(fire|sprinkler|extinguisher|evacuation)\b/i,['Fire safety']],
  [/\b(thames water|water supply|water meter|booster|no water|water (?:is |was |went )?(?:off|cut))\b/i,['Water supply']],
  [/\b(kayana|kiosks?|tills?|receipts?|printers?|split payment)\b/i,['Kayana']],
  [/\b(leak\w*|pipes?|drain\w*|boilers?|taps?|grease trap|plumb\w*|sink|brigel|blocked)\b/i,['Plumbing']],
  [/\b(bins?|waste|rubbish|recycling|callum|cardboard)\b/i,['Waste','Waste management']],
  [/\b(cctv|cameras?|alarm|keys?|verisure|stolen|theft|locked)\b/i,['Security']],
  [/\b(council|inspector|hygiene rating|environmental health)\b/i,['Council']],
  [/\b(clean\w*|mop\w*|toilets?|spill\w*)\b/i,['Cleaning']],
  [/\b(instagram|posters?|reviews?|social media|promo\w*|discounts?|flyers?|christmas tree)\b/i,['Marketing']],
  [/\b(gig|event|music|salsa|football|party|booking)\b/i,['Events']],
  [/\b(licen[sc]\w*)\b/i,['Licensing']],
  [/\b(staff|rota|shift|late|sick|trainee)\b/i,['Staffing','Operations']],
  [/\b(ordered|deliver\w*|supplies|stock|till rolls?|parcel)\b/i,['Supplies']],
  [/\b(vendors?|sai smash|braai diba|wild pitt?a|little watan|sweet spot|biryani addict|rana)\b/i,['Vendors']],
  [/\b(footfall|busy|quiet|opened|closed|opening|closing)\b/i,['Operations']]
];
function known(t){var l=String(t).trim().toLowerCase(),r='';DATA.forEach(function(d){if(d.tag.toLowerCase()===l)r=d.tag});return r}
function ruleName(t){var l=String(t).trim().toLowerCase(),r='';RULES.forEach(function(x){x[1].forEach(function(n){if(n.toLowerCase()===l)r=n})});return r}
function plain(s){return s.replace(/\*\*|__|\x60+/g,'').replace(/^\*(?=\S)|\*$/g,'').trim()}
function fixTag(t){t=plain(t).replace(BUL,'').replace(/^[#\s]+|[:\s]+$/g,'').slice(0,40);return known(t)||ruleName(t)||(t?t.charAt(0).toUpperCase()+t.slice(1):'')}
function guess(x){
  for(var i=0;i<RULES.length;i++)if(RULES[i][0].test(x)){for(var j=0;j<RULES[i][1].length;j++){var k=known(RULES[i][1][j]);if(k)return k}return RULES[i][1][0]}
  return 'General';
}
function shortName(h){return h.length<=30&&h.split(/\s+/).length<=4&&!/[.!?,;|\d]/.test(h)}
function cellDate(s){
  s=String(s||'').trim();var m,y=0,mo=0,d=0;
  if((m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))){y=+m[1];mo=+m[2];d=+m[3]}
  else if((m=s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/))){d=+m[1];mo=+m[2];y=m[3]?(+m[3]<100?2000+ +m[3]:+m[3]):0}
  else if((m=s.match(/^(?:[a-z]{3,9},?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\.?,?(?:\s+(\d{4}))?$/i))){d=+m[1];mo=MONS.indexOf(m[2].slice(0,3).toLowerCase())+1;y=m[3]?+m[3]:0}
  if(!mo||!d)return '';
  if(!y){var n=new Date();y=n.getFullYear();if(new Date(y,mo-1,d)-n>2*864e5)y--}
  var t=new Date(y,mo-1,d);
  return t.getMonth()===mo-1&&t.getDate()===d?ymd(t):'';
}
function cellTime(s){var m=String(s||'').trim().match(/^(\d{1,2})[:.](\d\d)$/);return m&&+m[1]<24&&+m[2]<60?pad(+m[1])+':'+m[2]:''}
function readBox(txt){
  var out=[],skip=[],cTag='',cDate='',first=true;
  txt.replace(/\r/g,'').split('\n').forEach(function(raw,ln){
    var l=raw.trim();if(!l||/^[\s|:\-+=_*#]+$/.test(l)||/^\x60{3}/.test(l))return;
    var m,h,tag='',text='',date='',time='';
    if((m=l.match(/^#{1,6}\s+(.+)$/))){
      h=plain(m[1]).replace(BUL,'').replace(/:$/,'');
      if(cellDate(h)){cDate=cellDate(h);cTag=''}else if(shortName(h)&&!/briefing|updates?$|report|summary/i.test(h))cTag=fixTag(h);else{cTag='';skip.push(h)}
      return;
    }
    var nb=l.replace(BUL,'');
    if((m=nb.match(/^\*\*([^*]+)\*\*:?$/))||(m=plain(nb).match(/^([^|]{2,30}):$/))){
      h=m[1].replace(/:$/,'').trim();
      if(cellDate(h)){cDate=cellDate(h);cTag='';return}
      if(shortName(h)){if(/briefing|updates?$|report|summary/i.test(h)){cTag='';skip.push(h)}else cTag=fixTag(h);return}
    }
    var p=plain(nb);
    if(cellDate(p)){cDate=cellDate(p);cTag='';return}
    if(/[\t|]/.test(p)){
      var c=p.split(/[\t|]/).map(function(x){return x.trim()}).filter(Boolean);
      if(first&&c.length>1&&c.every(function(x){return HEADC.test(x)})){first=false;return}
      if(c.length>2&&/^\d{1,3}\.?$/.test(c[0]))c.shift();
      if(c.length>1&&(date=cellDate(c[0])))c.shift();
      if(c.length>1&&(time=cellTime(c[0])))c.shift();
      if(c.length>1&&c[0].length>40&&c[c.length-1].length<=30){tag=c.pop();text=c.join(' · ')}
      else if(c.length>1&&c[0].length<=40){tag=c.shift();text=c.join(' · ')}
      else text=c.join(' · ');
    }else if((m=nb.match(/^\*\*([^*]{1,30}?)(?::\s*\*\*|\*\*\s*[:–—-])\s*(.+)$/))){tag=m[1];text=plain(m[2])}
    else if((m=p.match(/^\[([^\]]{2,30})\]\s*(.+)$/))||(m=p.match(/^#([A-Za-z][\w-]{1,29})\s+(.+)$/))){tag=m[1].replace(/[-_]/g,' ');text=m[2]}
    else if((m=p.match(/^([A-Za-z][A-Za-z &\/]{1,28}?):\s+(.+)$/))&&(known(m[1])||ruleName(m[1]))){tag=m[1];text=m[2]}
    else text=p;
    first=false;text=text.replace(BUL,'').trim();if(!text)return;
    text=text.charAt(0).toUpperCase()+text.slice(1);if(tag)cTag='';
    out.push({ln:ln,tag:P.ov[text]||fixTag(tag)||cTag||guess(text),text:text,date:date||cDate,time:time});
  });
  return {list:out,skip:skip};
}
function n2(n,w){return n+' '+w+(n===1?'':'s')}
function drawBox(){
  var r=readBox($('#pT').value);P.list=r.list;P.skip=r.skip;
  $('#pL').innerHTML=P.list.map(function(x,i){
    return '<div class="pi"><div class="b"><button class="ptag" data-g="'+i+'" style="--c:'+col(x.tag)+'" aria-label="Tag: '+esc(x.tag)+'. Tap to change">'+esc(x.tag)+' ▾</button>'+(x.date?'<span>'+esc(shortDay(x.date))+(x.time?', '+esc(x.time):'')+'</span>':'')+'</div><button class="px" data-x="'+i+'" aria-label="Remove this update">×</button><p>'+esc(x.text)+'</p></div>';
  }).join('');
  $('#pSkip').textContent=r.skip.length?'Title left out: '+r.skip.join(', '):'';
  if(!P.busy){$('#pGo').disabled=!P.list.length;$('#pGo').textContent=P.list.length>1?'Post '+P.list.length+' updates':'Post update'}
  $('#pAI').hidden=!AI||!P.list.length||P.list.some(function(x){return x.date});
  $('#pClr').hidden=!$('#pT').value;
  $('#pBack').hidden=P.before===null;
}
function keepDraft(){try{localStorage.setItem('owDraft',$('#pT').value)}catch(e){}}
function setBox(v){$('#pT').value=v;keepDraft();drawBox()}
function say(t){$('#pSt').textContent=t||''}
function addLine(t){var v=$('#pT').value.replace(/\s+$/,'');setBox(v?v+'\n'+t:t)}
function openBox(){$('#pOpen').hidden=true;$('#pBox').hidden=false;drawBox()}
$('#post').hidden=!EDIT;
try{$('#pT').value=localStorage.getItem('owDraft')||''}catch(e){}
$('#pOpen').onclick=function(){if(pin)openBox();else askPin(openBox)};
$('#pClose').onclick=function(){stopTalk();$('#pBox').hidden=true;$('#pOpen').hidden=false};
$('#pT').oninput=function(){P.before=null;P.batch='';$('#pErr').textContent='';$('#pDone').hidden=true;keepDraft();drawBox()};
$('#pClr').onclick=function(){P.before=$('#pT').value;setBox('');P.ov={};say('');$('#pBack').textContent='Bring it back';$('#pT').focus()};
$('#pBack').onclick=function(){var b=P.before;P.before=null;P.batch='';setBox(b||'');say('')};
$('#pWhen').onclick=function(){
  var on=$('#pWhenB').hidden,t=new Date();$('#pWhenB').hidden=!on;this.setAttribute('aria-expanded',String(on));this.textContent=on?'Post for now':'For another day';
  if(on){$('#pD').value=st.date||ymd(t);$('#pH').value=pad(t.getHours())+':'+pad(t.getMinutes())}
};
$('#pL').onclick=function(e){
  var g=e.target.closest('[data-g]'),x=e.target.closest('[data-x]');
  if(x){var L=$('#pT').value.replace(/\r/g,'').split('\n');L.splice(P.list[+x.getAttribute('data-x')].ln,1);P.batch='';setBox(L.join('\n'))}
  if(g){P.ti=+g.getAttribute('data-g');$('#tN').value='';drawTags();$('#tAll').hidden=P.list.length<2;openS('tagS')}
};
function drawTags(){
  var all={},v=($('#tN').value.trim()||P.list[P.ti].tag).toLowerCase();DATA.concat(P.list).forEach(function(d){all[d.tag]=1});RULES.forEach(function(r){if(!r[1].some(known))all[r[1][0]]=1});
  $('#tC').innerHTML=Object.keys(all).sort().map(function(t){return '<button type="button" data-t="'+esc(t)+'" style="--c:'+col(t)+'" aria-pressed="'+(t.toLowerCase()===v)+'">'+esc(t)+'</button>'}).join('');
}
function useTag(all){
  var t=fixTag($('#tN').value||P.list[P.ti].tag);if(!t)return;
  (all?P.list:[P.list[P.ti]]).forEach(function(x){P.ov[x.text]=t});P.batch='';closeS();drawBox();
}
$('#tC').onclick=function(e){var b=e.target.closest('[data-t]');if(!b)return;$('#tN').value=b.getAttribute('data-t');drawTags()};
$('#tN').oninput=drawTags;
$('#tNo').onclick=closeS;$('#tGo').onclick=function(){useTag(false)};$('#tAll').onclick=function(){useTag(true)};
/* AI wording. The result lands in the box to check. Nothing is posted by this */
function tidy(part){
  if(P.busy||!hasRun()||!part.trim())return;
  P.busy=true;$('#pAI').disabled=true;$('#pGo').disabled=true;$('#pT').readOnly=true;say('Tidying the wording...');$('#pErr').textContent='';
  function end(){P.busy=false;$('#pAI').disabled=false;$('#pT').readOnly=false}
  google.script.run.withSuccessHandler(function(r){
    var v=$('#pT').value,i=v.lastIndexOf(part),lines=(r.points||[]).map(function(x){return x.tag.replace(/\|/g,' ')+' | '+x.text.replace(/\s*\n\s*/g,' ')}).join('\n');
    end();if(!lines||i<0){drawBox();return say('')}
    P.before=v;P.batch='';$('#pBack').textContent='Undo tidy';setBox(v.slice(0,i)+lines+v.slice(i+part.length));say('Wording tidied. Check it below, then post.');
  }).withFailureHandler(function(e){end();drawBox();say('');$('#pErr').textContent=msg(e);lockAgain(e)}).ownerTidy(KEY,pin,part);
}
$('#pAI').onclick=function(){tidy($('#pT').value)};
/* talk */
var SR=window.SpeechRecognition||window.webkitSpeechRecognition,rec=null,talking=false,heard='',part='',tId=0,hint=0;
function joinUp(res){
  var a=[];for(var i=0;i<res.length;i++){var t=res[i][0].transcript.trim();if(!t)continue;var q=a[a.length-1];if(q&&t.toLowerCase().indexOf(q.toLowerCase())===0)a[a.length-1]=t;else a.push(t)}
  return a.join(' ');
}
function setTalk(on){talking=on;clearTimeout(hint);$('#talk').setAttribute('aria-pressed',String(on));$('#talkT').textContent=on?'Listening. Tap to stop':'Tap to talk'}
function noMic(){setTalk(false);tId++;say('Talk is not available in this browser. Tap the box below, then the microphone on your keyboard.');$('#pT').focus()}
function endTalk(){
  var t=(heard+' '+part).replace(/\s+/g,' ').trim();heard=part='';tId++;setTalk(false);
  if(!t)return say('I did not catch anything. Try again.');
  t=t.charAt(0).toUpperCase()+t.slice(1);addLine(t);say('');
  if(AI&&!P.list.some(function(x){return x.date}))tidy(t);
}
function startTalk(){
  if(!SR)return noMic();
  heard=part='';var my=++tId;$('#pErr').textContent='';$('#pDone').hidden=true;
  rec=new SR();rec.lang='en-GB';rec.continuous=true;rec.interimResults=true;
  rec.onstart=function(){clearTimeout(hint)};
  rec.onresult=function(e){if(my!==tId)return;part=joinUp(e.results);say((heard+' '+part).trim())};
  rec.onerror=function(e){if(my===tId&&/not-allowed|audio-capture|language-not-supported/.test(e.error))noMic()};
  rec.onend=function(){if(my!==tId)return;heard=(heard+' '+part).trim();part='';if(talking){try{rec.start()}catch(x){endTalk()}}else endTalk()};
  try{rec.start();setTalk(true);say('Say your update. You can say more than one.');hint=setTimeout(function(){if(talking&&!heard&&!part)say('Not working? Tap the box below, then the microphone on your keyboard.')},7000)}catch(x){noMic()}
}
function stopTalk(){
  if(!talking)return;setTalk(false);var my=tId;try{rec.stop()}catch(x){}
  setTimeout(function(){if(my===tId)endTalk()},1500);
}
$('#talk').onclick=function(){if(P.busy)return;if(talking)stopTalk();else startTalk()};
/* post */
$('#pGo').onclick=function(){
  if(talking)return stopTalk();
  if(P.busy||!P.list.length)return;
  var long=P.list.filter(function(x){return x.text.length>2000})[0];
  if(long){$('#pErr').textContent='One update is too long. Split it into shorter lines';return}
  if(!hasRun()){$('#pErr').textContent='Posting works on the live owner link only';return}
  var other=!$('#pWhenB').hidden&&$('#pD').value,t=new Date(),now=pad(t.getHours())+':'+pad(t.getMinutes()),n=P.list.length;
  P.batch=P.batch||'w'+t.getTime().toString(36);
  var pts=P.list.map(function(x,i){return {id:P.batch+'-'+i,date:x.date||other||ymd(t),time:x.date?x.time:other?$('#pH').value:now,tag:x.tag,text:x.text}});
  P.busy=true;this.disabled=true;this.textContent='Posting...';$('#pT').readOnly=true;$('#pErr').textContent='';
  google.script.run.withSuccessHandler(function(r){
    P.busy=false;$('#pT').readOnly=false;P.last=r.ids||[];P.batch='';P.before=null;P.ov={};DATA=r.rows||[];
    if(other)$('#pWhen').click();
    st={date:'',tag:'',time:'all',q:''};$('#q').value='';setBox('');say('');render();
    $('#pDoneT').textContent=n2(n,'update')+' posted at '+now+'. The owners see '+(n===1?'it':'them')+' now.';$('#pDone').hidden=false;$('#pUndo').hidden=!P.last.length;$('#pUndo').disabled=false;$('#post').scrollIntoView();
  }).withFailureHandler(function(e){P.busy=false;$('#pT').readOnly=false;drawBox();$('#pErr').textContent=msg(e)+'. Nothing was lost, your text is still here.';lockAgain(e);if(!pin)askPin(function(){$('#pErr').textContent='';toast('Now tap Post again')})}).ownerPost(KEY,pin,pts);
};
$('#pUndo').onclick=function(){
  var b=this,n=P.last.length;b.disabled=true;
  google.script.run.withSuccessHandler(function(r){P.last=[];DATA=r.rows||[];render();b.hidden=true;$('#pDoneT').textContent=n2(n,'update')+' taken down.'}).withFailureHandler(function(e){b.disabled=false;$('#pErr').textContent=msg(e);lockAgain(e)}).ownerRemove(KEY,pin,P.last);
};
drawBox();
function stamp(ok){var t=new Date();$('#live').className='live'+(ok?'':' off');$('#liveT').textContent=ok?'Live · updated '+pad(t.getHours())+':'+pad(t.getMinutes()):'Reconnecting...'}
function refresh(){
  if(!(window.google&&google.script&&google.script.run))return;
  google.script.run.withSuccessHandler(function(r){var before=DATA.length;DATA=r.rows||[];render();stamp(true)}).withFailureHandler(function(){stamp(false)}).ownerData(KEY);
}
setInterval(function(){if(!document.hidden)refresh()},60000);
document.addEventListener('visibilitychange',function(){if(!document.hidden)refresh()});
if(DATA.length){sortData();view=pd(DATA[0].date)}
render();stamp(true);
})();
</script></body></html>`;
