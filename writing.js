/* Hamsokhan website: the writing stage (DR-21). Writing consent, guide and practice; writing sessions of two passes; rewrites of
   returned versions; and the two checks of written questions (G2: register, naturalness, meaning; G1: blind answer in two steps).
   Loaded before app.js, which calls window.HS_WRITING(core) with its helpers. All Persian text is in content.js (w, g1, g2).
   The server enforces every rule (code/webapp/server/Code.gs); this page guides the volunteer and records what they do. */
window.HS_WRITING = function (K) {
  'use strict';
  var S = K.S, C = K.C, esc = K.esc, fa = K.fa, fill = K.fill, api = K.api, store = K.store, toast = K.toast;
  var W = C.w, G1 = C.g1, G2 = C.g2;

  /* ------------------------------------------------------------ helpers */
  function ws() { return (S.st && S.st.writing) || {}; }
  function key(k) { return k + ':' + S.token; }
  function acts(a) { K.setActs(a); }
  function screen(html, opts) { K.stopRater(); K.page(html, opts); }
  function goHome(msg) { S.guide = null; K.home(msg); }
  function guideFor(html, title) { S.guide = function () { K.modal(K.head(title) + K.wrapTables(html), { close: K.closeModal }); }; }
  /** The server names missing numbers and Latin names in normalized form (ASCII digits, lower case); show them as the original has them. */
  function errHtml(e, original) {
    var m = esc(K.errText(e));
    if (e && e.code === 'keep_names_numbers' && e.detail && e.detail.length) {
      var shown = e.detail.map(function (x) {
        if (/^\d+$/.test(x)) return fa(x);
        var hit = String(original || '').match(new RegExp(x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
        return hit ? hit[0] : x;
      });
      m += '<br>' + esc(fill(W.session.missingTokens, { x: shown.join('، ') }));
    }
    return m;
  }
  function bar(done, n) { return '<div class="bar" aria-hidden="true"><b style="width:' + Math.round(100 * done / Math.max(1, n)) + '%"></b></div>'; }
  function task(title, text, body, cls) {
    return '<div class="card task' + (cls ? ' ' + cls : '') + '"><h3>' + esc(title) + '</h3>' + (text ? '<p class="muted small">' + esc(text) + '</p>' : '') + body + '</div>';
  }
  function bigBtn(act, label, sub) {
    return '<button class="btn primary big block" data-act="' + act + '">' + esc(label) + (sub ? '<span class="sub">' + esc(sub) + '</span>' : '') + '</button>';
  }
  function note(msg, cls) { return '<div class="state' + (cls ? ' ' + cls : '') + '">' + esc(msg) + '</div>'; }
  function vbadge(v) { var V = W.versions[v]; return '<div class="vbadge v' + v + '"><b>' + esc(V.name) + '</b><span>' + esc(V.tip) + '</span></div>'; }
  function hoursLeft(ms) { return Math.max(0, Math.ceil((ms - Date.now()) / 3600000)); }

  /* ------------------------------------------------------------ typing record (spec §3): descriptive, never a verdict */
  function blankTyping() { return { ms: 0, keys: 0, ins: 0, del: 0, paste: 0, max_cps: 0 }; }
  function typing(r) { return { ms: Math.round(r.ms), keys: r.keys, ins: r.ins, del: r.del, paste: r.paste, max_cps: r.max_cps }; }
  /** Counts active time (box focused, page visible), key presses, characters inserted and deleted, the most characters inserted
   *  within one second, and paste attempts. Paste and drop are blocked. The record is cumulative per version (kept with the draft). */
  function track(ta, rec, onText) {
    var prev = ta.value, since = 0, win = [], lastBlock = 0;
    function start() { if (!since && document.visibilityState === 'visible') since = Date.now(); }
    function stop() { if (since) { rec.ms += Date.now() - since; since = 0; } }
    function vis() {
      if (!document.body.contains(ta)) { document.removeEventListener('visibilitychange', vis); return; }
      // 1.1.9: the draft is stored when the page is hidden too, so its time survives if the phone closes the page in the background
      if (document.visibilityState === 'hidden') { stop(); onText(ta.value); } else if (document.activeElement === ta) start();
    }
    function block(e) {
      e.preventDefault();
      if (Date.now() - lastBlock > 100) { rec.paste++; toast(W.session.noPaste); onText(ta.value); }     // saved with the draft at once
      lastBlock = Date.now();
    }
    document.addEventListener('visibilitychange', vis);
    ta.addEventListener('focus', start);
    ta.addEventListener('blur', stop);
    ta.addEventListener('keydown', function () { rec.keys++; start(); });
    ta.addEventListener('paste', block);
    ta.addEventListener('drop', block);
    ta.addEventListener('beforeinput', function (e) { if (/^insertFrom(Paste|Drop|Yank)/.test(e.inputType || '')) block(e); });
    ta.addEventListener('input', function () {
      var cur = ta.value, p = 0, s = 0, n = Math.min(prev.length, cur.length), now = Date.now();
      while (p < n && prev.charCodeAt(p) === cur.charCodeAt(p)) p++;
      while (s < n - p && prev.charCodeAt(prev.length - 1 - s) === cur.charCodeAt(cur.length - 1 - s)) s++;
      var ins = cur.length - p - s, del = prev.length - p - s;
      rec.ins += ins;
      rec.del += del;
      if (ins > 0) win.push([now, ins]);
      win = win.filter(function (x) { return now - x[0] < 1000; });
      var sum = win.reduce(function (t, x) { return t + x[1]; }, 0);
      if (sum > rec.max_cps) rec.max_cps = sum;
      prev = cur;
      if (since) { rec.ms += now - since; since = now; } else start();   // 1.1.9: the stored draft holds the time typed so far
      onText(cur);
    });
    return { flush: function () { if (since) { stop(); if (document.activeElement === ta) start(); } } };
  }

  /* drafts: what the writer typed, kept on this device until it is saved (and after, with its typing record) */
  function drafts() { return store.get(key('wd')) || {}; }
  function getDraft(k) { return drafts()[k] || null; }
  function setDraft(k, d) { var all = drafts(); all[k] = d; store.set(key('wd'), all); }
  function dropDrafts(prefix) {
    var all = drafts();
    Object.keys(all).forEach(function (k) { if (k.indexOf(prefix) === 0) delete all[k]; });
    store.set(key('wd'), all);
  }

  /* ------------------------------------------------------------ G2 answers are queued and sent in the background */
  function q() { if (S.wqFor !== S.token) { S.wq = store.get(key('wq')) || []; S.wqFor = S.token; } return S.wq; }
  function qSave() { store.set(key('wq'), S.wq); K.paintSync(); }
  function wqPush(item) {
    q();
    S.wq = S.wq.filter(function (x) { return !(x.batch_id === item.batch_id && x.key === item.key); });
    S.wq.push(item);
    qSave();
    wqPump();
  }
  var pumping = false;
  function wqPump() {
    if (pumping || !S.token || !q().length) return Promise.resolve();
    pumping = true;
    var item = S.wq[0];
    var sent = false;
    return api('g2Submit', item, 1).then(function () {
      S.wq = S.wq.filter(function (x) { return x !== item; });
      sent = true;
    }, function (e) {
      if (e.code === 'network' || e.code === 'busy') return;              // tried again later
      S.wq = S.wq.filter(function (x) { return x !== item; });
      if (e.code !== 'batch_closed' && e.code !== 'unknown_batch') toast(K.errText(e));
    }).then(function () {
      pumping = false;
      qSave();
      if (sent && q().length) return wqPump();                            // back online: send the rest now (browser test, step 10)
    });
  }
  function wqFlush(maxMs) {
    var until = Date.now() + maxMs;
    function step() {
      if (!q().length) return Promise.resolve(true);
      if (Date.now() > until) return Promise.resolve(false);
      return wqPump().then(function () { return q().length ? K.wait(S.online ? 400 : 2500).then(step) : true; });
    }
    return step();
  }
  setInterval(function () { if (S.token && q().length) wqPump(); }, 4000);

  /* ------------------------------------------------------------ home: one card per task */
  function writingStep(w) {
    if (!w.consent) return 'consent';
    if (!w.tutorial) return 'tutorial';
    if (!w.practice) return 'practice';
    if (w.block) return 'blocked';
    if (w.session) return 'session';
    if (w.cap) return 'cap';
    if (w.wait_block) return 'wait';                   // most of the last session must be checked first (build step 9)
    if (!w.available) return 'none';
    return 'start';
  }
  /** Questions the next session will hold: the session size (10), what is left under the person's cap, and what is free now. */
  function sessionSub(w) {
    var n = Math.max(1, Math.min(10, (w.cap_n || 10) - (w.written || 0), w.available || 10));
    return fill(W.card.sessionSub, { n: fa(n) });
  }
  function writingCard(w) {
    var X = W.card, step = writingStep(w), body = '';
    if (step === 'consent') body = bigBtn('wGo', X.start, X.startSub);
    else if (step === 'tutorial') body = bigBtn('wGo', X.guide);
    else if (step === 'practice') body = bigBtn('wGo', X.practice, X.practiceSub);
    else if (step === 'blocked') body = note(w.block === 'writer_paused' ? X.paused : K.errText({ code: w.block }), 'bad');
    else if (step === 'session') {
      var sv = w.session, done = sv.items.filter(function (it) { return it.text; }).length;
      body = bigBtn('wGo', X.cont, fill(X.contSub, { p: fa(sv.pass), a: fa(done), n: fa(sv.items.length) }));
    } else if (step === 'cap') body = note(X.cap, 'good');
    else if (step === 'wait') body = note(fill(X.wait, { n: fa(w.wait_need) }));
    else if (step === 'none') body = note(X.none);
    else body = bigBtn('wGo', X.session, sessionSub(w));
    var m = w.my_items, total = m ? m.pass + m.checking + m.rewrite + m.review + m.dropped : 0;
    if (total) {
      body += '<p class="hint small">' + esc(fill(X.written, { n: fa(total), cap: fa(w.cap_n) })) + '<br>' +
        esc(fill(X.mine, { pass: fa(m.pass), checking: fa(m.checking), rewrite: fa(m.rewrite), review: fa(m.review), dropped: fa(m.dropped) })) + '</p>';
    }
    return task(X.title, X.text, body);
  }
  function checkStep(g, done) {
    if (g.block === 'checker_paused' || g.block === 'answerer_paused') return 'paused';
    if (g.block && g.block !== 'no_g2_tutorial' && g.block !== 'no_g1_tutorial') return 'blocked';
    if (g.batch) return 'batch';
    if (g.cap_n && done >= g.cap_n) return 'cap';
    if (!g.available) return 'none';         // 1.1.9: before the tutorial, so nobody learns a task that has nothing for them yet
    if (!g.tutorial) return 'tutorial';
    return 'start';
  }
  function checkCard(kind, g, first) {
    var T = kind === 'g2' ? G2 : G1, X = T.card, done = kind === 'g2' ? g.rated : g.answered, step = checkStep(g, done), body = '';
    if (step === 'paused') body = note(X.paused, 'bad');
    else if (step === 'blocked') body = note(K.errText({ code: g.block }), 'bad');
    else if (step === 'tutorial') body = bigBtn(kind + 'Go', X.tutorial, X.tutorialSub);
    else if (step === 'batch') {
      var b = g.batch, a = kind === 'g2' ? b.answered.length : b.units.filter(function (u) { return u.answered; }).length;
      body = bigBtn(kind + 'Go', X.cont, fill(X.contSub, { a: fa(a), n: fa(b.units.length) }));
    } else if (step === 'cap') body = note(X.cap, 'good');
    else if (step === 'none') body = note(X.none);
    else body = bigBtn(kind + 'Go', X.start, X.startSub);
    if (done) body += '<p class="hint small">' + esc(fill(X.done, { n: fa(done) })) + '</p>';
    return task(X.title, X.text, (first ? '<p class="small needed">' + esc(X.needed) + '</p>' : '') + body);
  }
  function homeCards(st) {
    var w = st.writing;
    if (!w || (!w.open && !w.checking) || st.status !== 'active' || st.stage !== 'rating' || st.study_open === false) return '';
    var out = '';
    if (w.rewrites && w.rewrites.length) {
      out += task(fill(W.card.returned, { n: fa(w.rewrites.length) }), '', bigBtn('wRewrites', W.card.returnedGo, W.card.returnedSub), 'hot');
    }
    // 1.2.0 (DR-29): while more texts wait for answers than for ratings, answer-finding comes first, if this person can do it now
    var g1First = w.checking && w.g1 && w.first === 'g1' && ['tutorial', 'start', 'batch'].indexOf(checkStep(w.g1, w.g1.answered)) >= 0;
    if (g1First) out += checkCard('g1', w.g1, true);
    if (w.open) out += writingCard(w);
    if (w.checking && w.g2) out += checkCard('g2', w.g2);
    if (w.checking && w.g1 && !g1First) out += checkCard('g1', w.g1);
    return out;
  }
  function homeActs() {
    return {
      wGo: function (btn) { wGo(btn); },
      wRewrites: function () { rewriteScreen(0); },
      g2Go: function (btn) { checkGo('g2', btn); },
      g1Go: function (btn) { checkGo('g1', btn); }
    };
  }

  /* ------------------------------------------------------------ shared tutorial screen */
  function tutorial(steps, storeKey, doneLabel, onDone, guideHtml, guideTitle) {
    var i = Math.max(0, Math.min(steps.length - 1, store.get(key(storeKey)) || 0));
    function show(j) {
      i = Math.max(0, Math.min(steps.length - 1, j));
      store.set(key(storeKey), i);
      guideFor(guideHtml, guideTitle);
      acts({ next: function () { show(i + 1); }, back: function () { show(i - 1); }, done: onDone });
      var dots = steps.map(function (s, k) { return '<i class="' + (k === i ? 'on' : '') + '"></i>'; }).join('');
      var last = i === steps.length - 1;
      screen('<div class="steps" aria-hidden="true">' + dots + '</div><div class="card">' + K.wrapTables(steps[i]) + '</div>' +
        '<div class="row">' + (i > 0 ? '<button class="btn ghost" data-act="back">' + esc(C.tutorial.back) + '</button>' : '') +
        '<button class="btn primary grow" data-act="' + (last ? 'done' : 'next') + '">' + esc(last ? doneLabel : C.tutorial.next) + '</button></div>');
    }
    show(i);
  }

  /* ------------------------------------------------------------ writing: consent, guide, practice */
  function wGo(btn) {
    var w = ws(), step = writingStep(w);
    if (step === 'consent') return consentScreen();
    if (step === 'tutorial') {
      return tutorial(W.tutorial.steps, 'wtut', W.tutorial.done, function (b) {
        b.disabled = true;
        api('wTutorialDone').then(function (r) { S.st = r.state; practiceIntro(); }, function (e) { b.disabled = false; toast(K.errText(e)); });
      }, W.guideHtml, W.card.title);
    }
    if (step === 'practice') return practiceIntro();
    if (step === 'session') return sessionIntro(w.session);
    if (step === 'start') return startSession(btn);
    goHome();
  }
  function consentScreen() {
    var X = W.consent;
    acts({
      next: function (btn) {
        var v = {}, err = document.getElementById('err');
        X.checks.forEach(function (c) { v[c.id] = document.getElementById('wk_' + c.id).checked; });
        if (!v.agree || !v.licence || !v.noai) { err.textContent = X.needAll; return; }
        btn.disabled = true;
        err.textContent = '';
        api('wConsent', { agree: true, licence: true, noai: true, thanks_name: v.thanks ? document.getElementById('wk_name').value.trim() : '' })
          .then(function (r) { S.st = r.state; wGo(); }, function (e) { btn.disabled = false; err.textContent = K.errText(e); });
      },
      back: function () { goHome(); }
    });
    var checks = X.checks.map(function (c) {
      return '<label class="check' + (c.required ? ' req' : '') + '"><input type="checkbox" id="wk_' + c.id + '"><span>' + esc(c.text) + (c.required ? '<b>*</b>' : '') + '</span></label>' +
        (c.id === 'thanks' ? '<input id="wk_name" class="input hidden" style="margin-top:8px" maxlength="80" placeholder="' + esc(C.consent.namePlaceholder) + '">' : '');
    }).join('');
    screen('<div class="card stack"><h2>' + esc(X.title) + '</h2><p class="muted">' + esc(X.intro) + '</p><div class="consent-text">' + X.body + '</div></div>' +
      '<div class="card stack">' + checks + '<p id="err" class="err" role="alert"></p>' +
      '<div class="row"><button class="btn primary grow" data-act="next">' + esc(X.next) + '</button><button class="btn ghost" data-act="back">' + esc(C.resume.back) + '</button></div></div>');
    document.getElementById('wk_thanks').addEventListener('change', function (e) { document.getElementById('wk_name').classList.toggle('hidden', !e.target.checked); });
  }
  /* Same words as the original, whatever the order, spacing or half-spaces: the server's same_as_original check, simplified. */
  function sameWords(a, b) {
    var w = function (s) { return String(s).replace(/[\u200c\u200f\u200e]/g, '').replace(/[؟?،,.!«»"':؛;()]/g, ' ').trim().split(/\s+/).sort().join(' '); };
    var flat = function (s) { return String(s).replace(/[\s\u200c\u200f\u200e؟?،,.!«»"':؛;()]/g, ''); };
    return w(a) === w(b) || flat(a) === flat(b);      // reordered words, or only spaces and half-spaces changed
  }
  function practiceIntro() {
    guideFor(W.guideHtml, W.card.title);
    acts({ start: function () { practiceItem(); } });
    screen('<div class="card stack"><h2>' + esc(W.practice.title) + '</h2>' + W.practice.intro +
      '<button class="btn primary block" data-act="start">' + esc(W.practice.start) + '</button></div>');
  }
  function practiceItem() {
    var P = W.practice, items = P.items, st = store.get(key('wpr')) || { i: 0, ans: [] };
    var i = Math.max(0, Math.min(st.i || 0, items.length - 1)), it = items[i];
    var a = st.ans[i] || (st.ans[i] = { text: '', typing: blankTyping(), shown: false }), tr = null, ta = null;
    function save() { store.set(key('wpr'), st); }
    guideFor(W.guideHtml, W.card.title);
    acts({
      show: function () {
        tr.flush();
        var t = ta.value.trim();
        if (!t) { document.getElementById('err').textContent = C.errors.empty; return; }
        a.text = t;
        a.shown = true;
        a.same = sameWords(t, it.original);           // 1.1.8: the session would refuse this text; say so here already
        save();
        practiceItem();
      },
      next: function (btn) {
        if (i < items.length - 1) { st.i = i + 1; save(); practiceItem(); return; }
        btn.disabled = true;
        api('wPractice', { answers: st.ans.map(function (x, k) { return { item: k, version: items[k].version, text: x.text, typing: typing(x.typing) }; }) })
          .then(function (r) { store.del(key('wpr')); S.st = r.state; practiceDone(); }, function (e) { btn.disabled = false; toast(K.errText(e)); });
      }
    });
    var model = '';
    if (a.shown) {
      model = (a.same ? '<p class="err" role="alert">' + esc(C.errors.same_as_original) + '</p>' : '') + '<div class="model good"><b>' + esc(P.good) + '</b><ul>' + it.good.map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ul></div>' +
        '<div class="model bad"><b>' + esc(P.bad) + '</b><p>' + esc(it.bad) + '</p><p class="small muted">' + esc(it.why) + '</p></div>' +
        '<div class="model"><b>' + esc(P.selfTitle) + '</b><ul class="selfcheck">' + P.self.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></div>';
    }
    var last = i === items.length - 1;
    screen('<div class="rate-head">' + bar(i + (a.shown ? 1 : 0), items.length) + '<span class="count">' + esc(fill(P.of, { i: fa(i + 1), n: fa(items.length) })) + '</span></div>' +
      '<div class="card qcard"><div class="wmeta">' + esc(fill(W.session.title, { t: it.title })) + '</div>' +
      '<span class="wlabel">' + esc(W.session.original) + '</span><p class="qtext">' + esc(it.original) + '</p>' + vbadge(it.version) +
      '<label class="wlabel" for="wt">' + esc(W.session.write) + '</label>' +
      '<textarea id="wt" class="input wtext" lang="fa" dir="rtl" maxlength="400" autocomplete="off" autocapitalize="off" placeholder="' + esc(W.session.ph) + '"' +
      (a.shown ? ' readonly' : '') + '>' + esc(a.text) + '</textarea><p id="err" class="err" role="alert"></p>' + model +
      '<div class="rate-foot"><span class="spacer"></span>' + (a.shown ? '<button class="btn primary" data-act="next">' + esc(last ? P.finish : P.next) + '</button>'
        : '<button class="btn primary" data-act="show">' + esc(P.show) + '</button>') + '</div></div>', { keepScroll: false });
    ta = document.getElementById('wt');
    tr = track(ta, a.typing, function (t) { a.text = t; save(); });
  }
  function practiceDone() {
    acts({ go: function (btn) { wGo(btn); }, later: function () { goHome(); } });
    screen('<div class="card center stack"><h2>' + esc(W.practice.done) + '</h2><p>' + esc(W.practice.doneText) + '</p>' +
      '<button class="btn primary big block" data-act="go">' + esc(W.card.session) + '<span class="sub">' + esc(sessionSub(ws())) + '</span></button>' +
      '<button class="btn ghost block" data-act="later">' + esc(W.session.later) + '</button></div>');
  }

  /* ------------------------------------------------------------ writing sessions */
  function startSession(btn) {
    if (btn) btn.disabled = true;
    api('wStart').then(function (r) {
      S.st = r.state;
      if (!r.session) return goHome(r.reason === 'cap' ? W.card.cap : r.reason === 'wait_checks' ? fill(W.card.wait, { n: fa(r.state.writing.wait_need) }) : W.card.none);
      sessionIntro(r.session);
    }, function (e) { if (btn) btn.disabled = false; toast(K.errText(e)); });
  }
  function draftKey(sv, it) { return sv.session_id + '|' + it.item_id + '|' + it.version; }
  function sessionIntro(sv) {
    if (sv.items.some(function (it) { return it.text; })) return sessionItem(sv, firstOpen(sv));
    var X = W.session, p2 = sv.pass === 2;
    guideFor(W.guideHtml, W.card.title);
    acts({ go: function () { sessionItem(sv, 0); } });
    screen('<div class="card stack"><h2>' + esc(p2 ? X.pass2Title : X.pass1Title) + '</h2>' + (p2 ? X.pass2Text : X.pass1Text) +
      '<p class="hint small">' + esc(fill(X.left, { h: fa(hoursLeft(sv.expires)) })) + '</p>' +
      '<button class="btn primary block" data-act="go">' + esc(X.go) + '</button></div>');
  }
  function firstOpen(sv) {
    var k = sv.items.findIndex(function (it) { return !it.text; });
    return k < 0 ? sv.items.length - 1 : k;
  }
  function unsaved(sv, it) { var d = getDraft(draftKey(sv, it)); return !it.text || (d && d.text.trim() !== it.text); }
  function sessionItem(sv, i) {
    if (!sv.items.length) return goHome();      // 1.1.8: nothing left to write in this session
    var X = W.session, n = sv.items.length;
    i = Math.max(0, Math.min(n - 1, i));
    var it = sv.items[i], dk = draftKey(sv, it), d = getDraft(dk) || { text: it.text || '', typing: blankTyping() }, ta = null, tr = null;
    var nSaved = sv.items.filter(function (x) { return x.text; }).length;
    function keep() { if (tr) tr.flush(); d.text = ta.value; setDraft(dk, d); }
    function advance() {
      var j = sv.items.findIndex(function (x, k) { return k > i && unsaved(sv, x); });
      if (j < 0) j = sv.items.findIndex(function (x) { return unsaved(sv, x); });
      if (j < 0) return passSummary(sv);
      sessionItem(sv, j);
    }
    guideFor(W.guideHtml, W.card.title);
    acts({
      save: function (btn) {
        keep();
        var text = ta.value.replace(/\s+/g, ' ').trim(), err = document.getElementById('err');
        err.textContent = '';
        if (!text) { err.textContent = C.errors.empty; return; }
        if (text === it.text) return advance();
        btn.disabled = true;
        var label = btn.textContent;
        btn.textContent = X.saving;
        api('wSubmit', { session_id: sv.session_id, item_id: it.item_id, version: it.version, text: text, edit: it.edit + 1, typing: typing(d.typing), t: new Date().toISOString() })
          .then(function () { it.text = text; it.edit = it.edit + 1; d.text = text; setDraft(dk, d); advance(); },
            function (e) { btn.disabled = false; btn.textContent = label; err.innerHTML = errHtml(e, it.original); });
      },
      prev: function () { keep(); sessionItem(sv, i - 1); },
      list: function () { keep(); passSummary(sv); },
      decline: function () {
        keep();
        K.confirmBox(X.declineQ, X.declineYes, function () {
          var busy = [].slice.call(document.querySelectorAll('main button'));     // 1.1.8: no second tap while the server answers
          busy.forEach(function (x) { x.disabled = true; });
          toast(X.saving);
          api('wDecline', { session_id: sv.session_id, item_id: it.item_id }).then(function (r) {
            S.st = r.state;
            dropDrafts(dk);
            if (!r.session.items.length) return goHome();
            sessionItem(r.session, Math.min(i, r.session.items.length - 1));
          }, function (e) { busy.forEach(function (x) { x.disabled = false; }); toast(K.errText(e)); });
        });
      }
    });
    var saved = !!it.text && d.text.trim() === it.text;
    screen('<div class="rate-head">' + bar(nSaved, n) + '<span class="count">' + esc(fill(X.of, { p: fa(sv.pass), i: fa(i + 1), n: fa(n) })) + '</span></div>' +
      '<div class="card qcard"><div class="wmeta">' + esc(fill(X.title, { t: it.title })) + '</div>' +
      '<span class="wlabel">' + esc(X.original) + '</span><p class="qtext">' + esc(it.original) + '</p>' + vbadge(it.version) +
      '<label class="wlabel" for="wt">' + esc(X.write) + '</label>' +
      '<textarea id="wt" class="input wtext" lang="fa" dir="rtl" maxlength="400" autocomplete="off" autocapitalize="off" placeholder="' + esc(X.ph) + '">' + esc(d.text) + '</textarea>' +
      '<div id="wstate" class="wstate' + (saved ? ' ok' : '') + '">' + esc(saved ? '✓ ' + X.saved : X.unsaved) + '</div>' +
      '<p id="err" class="err" role="alert"></p>' +
      '<div class="rate-foot">' + (i > 0 ? '<button class="btn ghost" data-act="prev">' + esc(X.prev) + '</button>' : '') +
      '<button class="btn link" data-act="decline">' + esc(X.decline) + '</button>' +
      (nSaved === n ? '<button class="btn link" data-act="list">' + esc(sv.pass === 1 ? X.finish1 : X.finish2) + '</button>' : '') +
      '<span class="spacer"></span><button class="btn primary" data-act="save">' + esc(X.save) + '</button></div></div>' +
      '<p class="hint small center">' + esc(fill(X.left, { h: fa(hoursLeft(sv.expires)) })) + '</p>');
    ta = document.getElementById('wt');
    tr = track(ta, d.typing, function (t) {
      d.text = t;
      setDraft(dk, d);
      var el = document.getElementById('wstate'), ok = !!it.text && t.trim() === it.text;
      el.className = 'wstate' + (ok ? ' ok' : '');
      el.textContent = ok ? '✓ ' + X.saved : X.unsaved;
    });
  }
  function passSummary(sv) {
    var X = W.session, todo = sv.items.filter(function (it) { return unsaved(sv, it); }).length;
    guideFor(W.guideHtml, W.card.title);
    acts({
      go: function (b) { sessionItem(sv, +b.getAttribute('data-i')); },
      finish: function (btn) {
        var doIt = function () {
          btn.disabled = true;
          api('wFinishPass', { session_id: sv.session_id }).then(function (r) {
            S.st = r.state;
            // pass 1 is closed: its drafts leave this device too, so nothing of the first version stays while the second is written
            sv.items.forEach(function (it) { dropDrafts(draftKey(sv, it)); });
            if (r.session) return sessionIntro(r.session);
            dropDrafts(sv.session_id + '|');
            sessionDone(r.done);
          }, function (e) { btn.disabled = false; toast(K.errText(e)); });
        };
        if (sv.pass === 1) K.confirmBox(X.finish1Q, X.finish1, doIt); else doIt();
      }
    });
    var list = sv.items.map(function (it, k) {
      var ok = !unsaved(sv, it);
      return '<li><button data-act="go" data-i="' + k + '"><span class="' + (ok ? 'ok' : 'todo') + '">' + (ok ? '✓' : '•') + '</span><span class="grow">' +
        esc(it.original) + '<br><small class="muted">' + esc(W.versions[it.version].name) + '</small></span></button></li>';
    }).join('');
    screen('<div class="card stack"><h2>' + esc(sv.pass === 1 ? X.pass1Title : X.pass2Title) + '</h2><ul class="wlist">' + list + '</ul>' +
      (todo ? '<p class="err">' + esc(fill(X.missing, { n: fa(todo) })) + '</p>' : '') +
      '<button class="btn primary block" data-act="finish"' + (todo ? ' disabled' : '') + '>' + esc(sv.pass === 1 ? X.finish1 : X.finish2) + '</button></div>');
  }
  function sessionDone(n) {
    var X = W.session, w = ws(), more = writingStep(w) === 'start';
    acts({ more: function (btn) { startSession(btn); }, later: function () { goHome(); } });
    screen('<div class="card center stack"><h2>' + esc(X.doneTitle) + '</h2><p>' + esc(fill(X.doneText, { n: fa(n || 0) })) + '</p>' +
      (more ? '<button class="btn primary big block" data-act="more">' + esc(X.more) + '<span class="sub">' + esc(sessionSub(w)) + '</span></button>' : '') +
      '<button class="btn ghost block" data-act="later">' + esc(more ? X.later : C.menu.close) + '</button></div>');
  }

  /* ------------------------------------------------------------ rewrites of returned versions */
  function reasonList(r) {
    var R = W.reasons, out = [], letters = [];
    (r.why || []).forEach(function (c) {
      if (c.indexOf('meaning_') === 0) { letters.push(R.meaning[c.slice(8)] || c.slice(8)); return; }
      if (c === 'g2_register') out.push(R['g2_register_' + r.version]);
      else if (R[c]) out.push(R[c]);
    });
    if (letters.length) out.push(R.meaningLead + letters.join('، '));
    return out;
  }
  function rewriteScreen(i) {
    var list = ws().rewrites || [], X = W.rewrite;
    if (!list.length) return goHome(X.allDone);
    i = Math.max(0, Math.min(list.length - 1, i || 0));
    var r = list[i], dk = 'R|' + r.item_id + '|' + r.version, d = getDraft(dk) || { text: '', typing: blankTyping() }, ta = null, tr = null;
    var left = r.due - Date.now(), due = left > 86400000 ? fill(X.due, { d: fa(Math.ceil(left / 86400000)) }) : fill(X.dueHours, { h: fa(hoursLeft(r.due)) });
    guideFor(W.guideHtml, W.card.title);
    acts({
      send: function (btn) {
        tr.flush();
        d.text = ta.value;
        setDraft(dk, d);
        var text = ta.value.replace(/\s+/g, ' ').trim(), err = document.getElementById('err');
        err.textContent = '';
        if (!text) { err.textContent = C.errors.empty; return; }
        btn.disabled = true;
        api('wRewrite', { item_id: r.item_id, version: r.version, text: text, typing: typing(d.typing), t: new Date().toISOString() }).then(function (res) {
          S.st = res.state;
          dropDrafts(dk);
          toast(X.sent);
          rewriteScreen(0);
        }, function (e) { btn.disabled = false; err.innerHTML = errHtml(e, r.original); });
      },
      prev: function () { rewriteScreen(i - 1); },
      next: function () { rewriteScreen(i + 1); }
    });
    var reasons = reasonList(r).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');
    screen('<h2 style="margin:14px 0 0">' + esc(X.title) + '</h2><p class="muted small">' + esc(X.intro) + '</p>' +
      '<div class="card qcard"><div class="row"><span class="wmeta grow">' + esc(fill(W.session.title, { t: r.title })) + '</span>' +
      (list.length > 1 ? '<span class="count">' + esc(fill(X.of, { i: fa(i + 1), n: fa(list.length) })) + '</span>' : '') + '</div>' +
      '<span class="wlabel">' + esc(W.session.original) + '</span><p class="qtext">' + esc(r.original) + '</p>' + vbadge(r.version) +
      '<span class="wlabel">' + esc(X.yours) + '</span><div class="old">' + esc(r.text) + '</div>' +
      '<div class="reasons"><b>' + esc(X.why) + '</b><ul>' + reasons + '</ul></div>' +
      '<label class="wlabel" for="wt">' + esc(W.session.write) + '، ' + esc(due) + '</label>' +
      '<textarea id="wt" class="input wtext" lang="fa" dir="rtl" maxlength="400" autocomplete="off" autocapitalize="off" placeholder="' + esc(X.ph) + '">' + esc(d.text) + '</textarea>' +
      '<p id="err" class="err" role="alert"></p><div class="rate-foot">' +
      (i > 0 ? '<button class="btn ghost" data-act="prev">' + esc(W.session.prev) + '</button>' : '') +
      (i < list.length - 1 ? '<button class="btn link" data-act="next">' + esc(C.rate.next) + '</button>' : '') +
      '<span class="spacer"></span><button class="btn primary" data-act="send">' + esc(X.send) + '</button></div></div>');
    ta = document.getElementById('wt');
    tr = track(ta, d.typing, function (t) { d.text = t; setDraft(dk, d); });
  }

  /* ------------------------------------------------------------ the checks: entry */
  function checkGo(kind, btn) {
    var g = ws()[kind], T = kind === 'g2' ? G2 : G1;
    if (!g) return goHome();
    if (!g.tutorial) {
      return tutorial(T.tutorial.steps, kind + 'tut', T.tutorial.done, function () { if (kind === 'g2') g2Try(0, []); else g1Try({}); }, T.guideHtml, T.card.title);
    }
    startCheck(kind, btn);
  }
  function startCheck(kind, btn) {
    var T = kind === 'g2' ? G2 : G1;
    if (btn) btn.disabled = true;
    K.loading();
    api(kind + 'Start').then(function (r) {
      S.st = r.state;
      if (!r.batch) return goHome(r.reason === 'cap' ? T.card.cap : T.card.none);
      if (kind === 'g2') g2Batch(r.batch); else g1Batch(r.batch);
    }, function (e) { K.failScreen(e, function () { startCheck(kind); }); });
  }
  function tutorialDone(kind, btn) {
    btn.disabled = true;
    api(kind + 'TutorialDone').then(function (r) { S.st = r.state; startCheck(kind); }, function (e) { btn.disabled = false; toast(K.errText(e)); });
  }
  function doneCheck(kind, n) {
    var T = kind === 'g2' ? G2 : G1, g = (S.st && S.st.writing && S.st.writing[kind]) || {};
    var step = checkStep(g, kind === 'g2' ? g.rated : g.answered);
    var next = step === 'paused' ? note(T.card.paused, 'bad') : step === 'cap' ? note(T.card.cap, 'good') : step === 'none' ? note(T.card.none)
      : '<button class="btn primary big block" data-act="more">' + esc(T.card.start) + '<span class="sub">' + esc(T.card.startSub) + '</span></button>';
    acts({ more: function (btn) { startCheck(kind, btn); }, later: function () { goHome(); } });
    screen('<div class="card center stack"><h2>' + esc(T.doneTitle) + '</h2><p>' + esc(fill(T.doneText, { n: fa(n) })) + '</p>' + next +
      '<button class="btn ghost block" data-act="later">' + esc(W.session.later) + '</button></div>');
  }

  /* ------------------------------------------------------------ G2: register, naturalness, meaning */
  function g2Complete(a) { return !!(a && (a.remote || (a.register && a.naturalness && a.meaning && (a.meaning === 'S' || a.reason)))); }
  /** The form for one rewrite. With `expect` (the try-it), the answer is compared with the guide once it is complete. */
  function g2Form(u, a, expect) {
    // DR-26 (2026-12-09): a colloquial text (expected 3) is on target with 2 or 3, as the server's G2 rule
    var regOk = function (v) { return !!expect && (expect.register === '3' ? (v === '2' || v === '3') : v === expect.register); };
    var choice = function (field, v, label, extra) {
      var sel = a[field] === v, cls = 'choice';
      if (expect && g2Complete(a) && field !== 'naturalness' && field !== 'reason') {
        var right = expect[field] === v || (field === 'register' && sel && regOk(v));
        if (right) cls += ' right'; else if (sel) cls += ' wrong';
      }
      return '<button class="' + cls + '" aria-pressed="' + sel + '" data-act="pick" data-f="' + field + '" data-v="' + v + '"' + (extra || '') + '>' + label + '</button>';
    };
    var fb = '';
    if (expect && g2Complete(a)) {
      var ok = regOk(a.register) && a.meaning === expect.meaning && (expect.meaning === 'S' || a.reason === expect.reason);
      var rl = C.rate.fOpts.filter(function (o) { return o.v === expect.register; })[0].t;
      var ml = G2.mOpts.filter(function (o) { return o.v === expect.meaning; })[0].t;
      fb = '<div class="feedback ' + (ok ? 'ok' : 'no') + '" role="status"><b>' + esc(ok ? C.rate.correct : C.rate.wrong) + '</b>' +
        esc(fill(G2.expect, { r: rl, m: ml })) + '<br>' + esc(expect.why) + '<br><span class="small muted">' + esc(G2.natNote) + '</span></div>';
    }
    var nat = '';
    for (var k = 1; k <= 5; k++) nat += choice('naturalness', String(k), fa(k));
    return '<span class="wlabel">' + esc(G2.original) + '</span><p class="otext">' + esc(u.original) + '</p>' +
      '<span class="wlabel">' + esc(G2.rewrite) + '</span><div class="rewrite-box" lang="fa">' + esc(u.rewrite) + '</div>' +
      '<div class="group"><div class="group-label"><span>' + esc(G2.register) + '</span></div><div class="choices f">' +
      C.rate.fOpts.map(function (o) { return choice('register', o.v, esc(o.t)); }).join('') + '</div></div>' +
      '<div class="group"><div class="group-label"><span>' + esc(G2.natural) + '</span></div><div class="choices n">' + nat + '</div>' +
      '<div class="n-ends"><span>' + esc(G2.naturalEnds[0]) + '</span><span>' + esc(G2.naturalEnds[1]) + '</span></div></div>' +
      '<div class="group"><div class="group-label"><span>' + esc(G2.meaning) + '</span></div><div class="choices m">' +
      G2.mOpts.map(function (o) { return choice('meaning', o.v, esc(o.t)); }).join('') + '</div></div>' +
      (a.meaning === 'C' ? '<div class="group"><div class="group-label"><span>' + esc(G2.reason) + '</span></div><div class="chips">' +
        G2.rOpts.map(function (o) { return '<button type="button" class="chip" aria-pressed="' + (a.reason === o[0]) + '" data-act="pick" data-f="reason" data-v="' + o[0] + '">' + esc(o[1]) + '</button>'; }).join('') +
        '</div></div>' : '') + fb;
  }
  function g2Try(i, answers) {
    var items = G2.tryit, ex = items[i], a = answers[i] || (answers[i] = {});
    guideFor(G2.guideHtml, G2.card.title);
    acts({
      pick: function (el) {
        if (g2Complete(a)) return;            // answered: the feedback stays
        a[el.getAttribute('data-f')] = el.getAttribute('data-v');
        if (a.meaning === 'S') a.reason = '';
        g2Try(i, answers);
      },
      next: function (btn) { if (i < items.length - 1) g2Try(i + 1, answers); else tutorialDone('g2', btn); }
    });
    screen('<h2 style="margin:14px 0 0">' + esc(G2.tryTitle) + '</h2><p class="muted small">' + esc(G2.tryText) + '</p>' +
      '<div class="rate-head">' + bar(i + (g2Complete(a) ? 1 : 0), items.length) + '<span class="count">' + esc(fill(G2.of, { i: fa(i + 1), n: fa(items.length) })) + '</span></div>' +
      '<div class="card qcard">' + g2Form(ex, a, ex) + '<div class="rate-foot"><span class="spacer"></span><button class="btn primary" data-act="next"' +
      (g2Complete(a) ? '' : ' disabled') + '>' + esc(i < items.length - 1 ? C.rate.next : G2.card.start) + '</button></div></div>',
      { anim: g2Try.last !== i, keepScroll: g2Try.last === i });
    g2Try.last = i;
  }
  function g2Batch(b) {
    var keep = store.get(key('g2')), L = keep && keep.batch_id === b.batch_id ? keep.ans || {} : {};
    b.answered.forEach(function (k) { if (!L[k]) L[k] = { remote: true }; });     // answered on another device
    S.g2 = { b: b, L: L, shown: -1 };
    var first = b.units.findIndex(function (u) { return !g2Complete(L[u.key]); });
    g2Unit(first < 0 ? b.units.length - 1 : first);
  }
  function g2Save() { store.set(key('g2'), { batch_id: S.g2.b.batch_id, ans: S.g2.L }); }
  function g2Unit(i) {
    var b = S.g2.b, L = S.g2.L, n = b.units.length;
    i = Math.max(0, Math.min(n - 1, i));
    var u = b.units[i], a = L[u.key] || (L[u.key] = {}), t0 = Date.now(), same = S.g2.shown === i;
    S.g2.shown = i;
    var nDone = b.units.filter(function (x) { return g2Complete(L[x.key]); }).length;
    function tick() { a.ms = (a.ms || 0) + (Date.now() - t0); t0 = Date.now(); }
    function readNote() { var nt = document.getElementById('note'); if (nt) a.notes = nt.value.trim().slice(0, 500); }
    function commit() {
      readNote();
      if (!g2Complete(a) || a.remote) return;
      var sig = [a.register, a.naturalness, a.meaning, a.reason || '', a.notes || ''].join('|');
      if (sig === a.sent) return;
      a.edit = a.edit == null ? 0 : a.edit + 1;
      a.sent = sig;
      g2Save();
      wqPush({ batch_id: b.batch_id, key: u.key, register: a.register, naturalness: a.naturalness, meaning: a.meaning, reason: a.reason || '',
        notes: a.notes || '', ms: Math.round(a.ms || 0), edit: a.edit });
    }
    function finish() {
      var j = b.units.findIndex(function (x) { return !g2Complete(L[x.key]); });
      if (j >= 0) return g2Unit(j);
      g2Finish();
    }
    guideFor(G2.guideHtml, G2.card.title);
    acts({
      pick: function (el) {
        tick();
        readNote();
        if (a.remote) a = L[u.key] = {};
        a[el.getAttribute('data-f')] = el.getAttribute('data-v');
        if (a.meaning === 'S') a.reason = '';
        g2Save();
        g2Unit(i);
      },
      note: function () { var w = document.getElementById('notewrap'); w.classList.toggle('hidden'); if (!w.classList.contains('hidden')) document.getElementById('note').focus(); },
      prev: function () { tick(); commit(); g2Unit(i - 1); },
      next: function () { tick(); commit(); if (i < n - 1) g2Unit(i + 1); else finish(); },
      end: function () { K.confirmBox(G2.endQ, G2.end, function () { tick(); commit(); g2Finish(); }); }
    });
    screen('<div class="rate-head">' + bar(nDone, n) + '<span class="count">' + esc(fill(G2.of, { i: fa(i + 1), n: fa(n) })) + '</span></div>' +
      '<div class="card qcard">' + g2Form(u, a, null) +
      '<div id="notewrap" class="notewrap' + (a.notes ? '' : ' hidden') + '"><textarea id="note" class="input" maxlength="500" placeholder="' + esc(C.rate.notePh) + '">' + esc(a.notes || '') + '</textarea></div>' +
      '<div class="rate-foot">' + (i > 0 ? '<button class="btn ghost" data-act="prev">' + esc(C.rate.back) + '</button>' : '') +
      '<button class="btn link" data-act="note">' + esc(C.rate.note) + '</button><span class="spacer"></span>' +
      '<button class="btn primary" data-act="next"' + (g2Complete(a) ? '' : ' disabled') + '>' + esc(i < n - 1 ? C.rate.next : C.rate.finish) + '</button></div></div>' +
      '<p class="center"><button class="btn link small" data-act="end">' + esc(G2.end) + '</button></p>', { anim: !same, keepScroll: same });
  }
  function g2Finish() {
    var b = S.g2 && S.g2.b;
    if (!b) return goHome();
    screen('<div class="card center stack"><div class="spinner" style="margin:20px auto"></div><p>' + esc(fill(C.sync.waitEnd, { n: fa(q().length) })) + '</p></div>');
    wqFlush(90000).then(function (ok) {
      if (!ok) return K.failScreen({ code: 'network' }, g2Finish);
      api('g2Finish', { batch_id: b.batch_id }).then(function (r) {
        S.st = r.state;
        var n = b.units.filter(function (u) { var a = S.g2.L[u.key]; return g2Complete(a) && !a.remote; }).length;
        store.del(key('g2'));
        S.g2 = null;
        doneCheck('g2', n);
      }, function (e) { K.failScreen(e, g2Finish); });
    });
  }

  /* ------------------------------------------------------------ G1: blind answer in two steps */
  function sChoices(sel, locked) {
    return '<div class="choices s">' + C.rate.sOpts.map(function (o) {
      return '<button class="choice" aria-pressed="' + (sel === o.v) + '" data-act="pick" data-v="' + o.v + '"' + (locked ? ' disabled' : '') + '>' + esc(o.t) + '</button>';
    }).join('') + '</div>';
  }
  function passageBox(title, passage) {
    return '<span class="wlabel">' + esc(fill(G1.passageOf, { t: title })) + '</span><div class="passage" lang="fa">' + esc(passage) + '</div>';
  }
  function g1Try(st) {
    var ex = G1.tryit;
    guideFor(G1.guideHtml, G1.card.title);
    acts({
      pick: function (el) { if (st.revealed) return; st.s = el.getAttribute('data-v'); g1Try(st); },
      reveal: function () { if (st.s) { st.revealed = true; g1Try(st); } },
      check: function () { st.answer = (document.getElementById('ans').value || '').trim() || '-'; st.checked = true; g1Try(st); },
      notIn: function () { st.answer = '-'; st.checked = true; g1Try(st); },
      next: function (btn) { tutorialDone('g1', btn); }
    });
    var body = '<p class="qtext">' + esc(ex.question) + '</p><div class="group"><div class="group-label"><span>' + esc(G1.step1) + '</span></div>' +
      sChoices(st.s, st.revealed) + (st.revealed ? '<p class="hint small">' + esc(G1.locked) + '</p>' : '') + '</div>';
    if (!st.revealed) body += '<div class="rate-foot"><span class="spacer"></span><button class="btn primary" data-act="reveal"' + (st.s ? '' : ' disabled') + '>' + esc(G1.reveal) + '</button></div>';
    else {
      body += passageBox(ex.title, ex.passage) + '<div class="group"><div class="group-label"><span>' + esc(G1.step2) + '</span></div>' +
        '<input id="ans" class="input" lang="fa" dir="rtl" maxlength="300" placeholder="' + esc(G1.ph) + '" value="' + esc(st.answer && st.answer !== '-' ? st.answer : '') + '"' + (st.checked ? ' readonly' : '') + '></div>';
      if (!st.checked) {
        body += '<div class="rate-foot"><button class="btn ghost" data-act="notIn">' + esc(G1.notIn) + '</button><span class="spacer"></span>' +
          '<button class="btn primary" data-act="check">' + esc(G1.tryCheck) + '</button></div>';
      } else {
        var ok = st.s === ex.standalone && st.answer.replace(/\s+/g, '') === ex.answer.replace(/\s+/g, '');
        var sl = C.rate.sOpts.filter(function (o) { return o.v === ex.standalone; })[0].t;
        body += '<div class="feedback ' + (ok ? 'ok' : 'no') + '" role="status"><b>' + esc(ok ? C.rate.correct : C.rate.wrong) + '</b>' +
          esc(fill(G1.expect, { s: sl, a: ex.answer })) + '<br>' + esc(ex.why) + '</div>' +
          '<div class="rate-foot"><span class="spacer"></span><button class="btn primary" data-act="next">' + esc(G1.card.start) + '</button></div>';
      }
    }
    screen('<h2 style="margin:14px 0 0">' + esc(G1.tryTitle) + '</h2><div class="card qcard">' + body + '</div>', { anim: false, keepScroll: true });
  }
  function g1Batch(b) {
    S.g1 = { b: b, t: {} };
    var first = b.units.findIndex(function (u) { return !u.answered; });
    g1Unit(first < 0 ? b.units.length - 1 : first);
  }
  function g1Unit(i) {
    var b = S.g1.b, n = b.units.length;
    i = Math.max(0, Math.min(n - 1, i));
    var u = b.units[i], loc = S.g1.t[u.key] || (S.g1.t[u.key] = { s: u.standalone || '', ms1: 0, ms2: 0 }), t0 = Date.now();
    var nDone = b.units.filter(function (x) { return x.answered; }).length;
    function advance() {
      var j = b.units.findIndex(function (x, k) { return k > i && !x.answered; });
      if (j < 0) j = b.units.findIndex(function (x) { return !x.answered; });
      if (j < 0) return g1Finish();
      g1Unit(j);
    }
    function send(ans, btn) {
      btn.disabled = true;
      loc.ms2 += Date.now() - t0;
      loc.aEdit = loc.aEdit == null ? (u.answered ? 1 : 0) : loc.aEdit + 1;
      api('g1Answer', { batch_id: b.batch_id, key: u.key, answer: ans, ms: Math.round(loc.ms2), edit: loc.aEdit }).then(function () {
        u.answered = true;
        loc.answer = ans;
        advance();
      }, function (e) { btn.disabled = false; toast(K.errText(e)); });
    }
    guideFor(G1.guideHtml, G1.card.title);
    acts({
      pick: function (el) { if (u.revealed) return; loc.ms1 += Date.now() - t0; loc.s = el.getAttribute('data-v'); g1Unit(i); },
      reveal: function (btn) {
        if (!loc.s || u.revealed) return;
        btn.disabled = true;
        loc.ms1 += Date.now() - t0;
        var first = loc.s === u.standalone ? Promise.resolve() : (function () {
          loc.sEdit = loc.sEdit == null ? (u.standalone ? 1 : 0) : loc.sEdit + 1;
          return api('g1Standalone', { batch_id: b.batch_id, key: u.key, standalone: loc.s, ms: Math.round(loc.ms1), edit: loc.sEdit });
        })();
        first.then(function () {
          u.standalone = loc.s;
          return api('g1Passage', { batch_id: b.batch_id, key: u.key });
        }).then(function (r) {
          u.revealed = true;
          u.title = r.title;
          u.passage = r.passage;
          g1Unit(i);
        }, function (e) { btn.disabled = false; toast(K.errText(e)); });
      },
      notIn: function (btn) { send('-', btn); },
      save: function (btn) {
        var v = document.getElementById('ans').value.replace(/\s+/g, ' ').trim();
        if (!v) { toast(C.errors.empty); return; }
        send(v, btn);
      },
      prev: function () { g1Unit(i - 1); },
      next: function () { g1Unit(i + 1); },
      end: function () { K.confirmBox(G1.endQ, G1.end, g1Finish); }
    });
    var body = '<p class="qtext" lang="fa">' + esc(u.question) + '</p><div class="group"><div class="group-label"><span>' + esc(G1.step1) + '</span></div>' +
      sChoices(loc.s, u.revealed) + (u.revealed ? '<p class="hint small">' + esc(G1.locked) + '</p>' : '') + '</div>';
    if (!u.revealed) {
      body += '<div class="rate-foot">' + (i > 0 ? '<button class="btn ghost" data-act="prev">' + esc(C.rate.back) + '</button>' : '') +
        '<span class="spacer"></span><button class="btn primary" data-act="reveal"' + (loc.s ? '' : ' disabled') + '>' + esc(G1.reveal) + '</button></div>';
    } else {
      body += passageBox(u.title, u.passage) + '<div class="group"><label class="group-label" for="ans"><span>' + esc(G1.answer) + '</span></label>' +
        '<input id="ans" class="input" lang="fa" dir="rtl" maxlength="300" autocomplete="off" placeholder="' + esc(G1.ph) + '" value="' +
        esc(loc.answer && loc.answer !== '-' ? loc.answer : '') + '"></div>' +
        '<div class="rate-foot">' + (i > 0 ? '<button class="btn ghost" data-act="prev">' + esc(C.rate.back) + '</button>' : '') +
        '<button class="btn ghost" data-act="notIn">' + esc(G1.notIn) + '</button><span class="spacer"></span>' +
        (u.answered && i < n - 1 ? '<button class="btn link" data-act="next">' + esc(C.rate.next) + '</button>' : '') +
        '<button class="btn primary" data-act="save">' + esc(G1.save) + '</button></div>';
    }
    screen('<div class="rate-head">' + bar(nDone, n) + '<span class="count">' + esc(fill(G1.of, { i: fa(i + 1), n: fa(n) })) + '</span></div>' +
      '<div class="card qcard">' + body + '</div><p class="center"><button class="btn link small" data-act="end">' + esc(G1.end) + '</button></p>');
    var inp = document.getElementById('ans');
    if (inp) {
      inp.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var btn = document.querySelector('[data-act="save"]');
        if (btn && !btn.disabled) btn.click();
      });
    }
  }
  function g1Finish() {
    var b = S.g1 && S.g1.b;
    if (!b) return goHome();
    K.loading();
    api('g1Finish', { batch_id: b.batch_id }).then(function (r) {
      S.st = r.state;
      S.g1 = null;
      doneCheck('g1', r.answered || 0);
    }, function (e) { K.failScreen(e, g1Finish); });
  }

  /* ------------------------------------------------------------ what app.js uses */
  function forget(token) {
    ['wq', 'wd', 'wpr', 'g2', 'wtut', 'g2tut', 'g1tut'].forEach(function (k) { store.del(k + ':' + token); });
    S.wq = [];
    S.wqFor = null;
  }
  return { homeCards: homeCards, acts: homeActs, forget: forget, queued: function () { return S.token ? q().length : 0; } };
};
