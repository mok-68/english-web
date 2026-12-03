/* ==========================================================
   WordQuest · Oxford 3000 — เกมเรียนคำศัพท์
   ไม่ต้องใช้ build tool เปิด index.html ได้เลย
   ========================================================== */
(function () {
  'use strict';

  var VOCAB = window.VOCAB || [];
  var LEVELS = ['A1', 'A2', 'B1', 'B2'];
  var SESSION = 20;
  var GOAL = 20;
  var KEY = 'wordquest.ox3000.v1';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var byId = {};
  VOCAB.forEach(function (w) { byId[w.id] = w; });

  /* ================= storage ================= */
  var store = {
    known: {}, xp: 0, best: 0, right: 0, level: 'all', sound: true, theme: 'light',
    stat: {},      // 'w12' -> {r, w, last}  สถิติรายคำ
    days: {},      // 'YYYY-MM-DD' -> {r, w}
    wrong: [],     // ประวัติตอบผิด [{id, ans, at, m}]
    badges: {},    // key -> timestamp
    goal: { d: '', n: 0 },
    flags: {}
  };

  try {
    var rawSaved = localStorage.getItem(KEY);
    if (rawSaved) {
      var s = JSON.parse(rawSaved);
      if (s && typeof s === 'object') {
        store.known = s.known || {};
        store.xp = s.xp || 0;
        store.best = s.best || 0;
        store.right = s.right || 0;
        store.level = s.level || 'all';
        store.sound = s.sound !== false;
        store.theme = s.theme || 'light';
        store.stat = s.stat || {};
        store.days = s.days || {};
        store.wrong = Array.isArray(s.wrong) ? s.wrong : [];
        store.badges = s.badges || {};
        store.goal = s.goal && s.goal.d ? s.goal : { d: '', n: 0 };
        store.flags = s.flags || {};
      }
    }
  } catch (e) { /* เล่นได้แต่ไม่บันทึก */ }

  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {}
  }
  function kkey(id) { return 'k' + id; }
  function isKnown(id) { return !!store.known[kkey(id)]; }
  function setKnown(id, val) {
    if (val) store.known[kkey(id)] = 1; else delete store.known[kkey(id)];
    persist();
  }
  function knownCount() { return Object.keys(store.known).length; }
  function updateXp() { var el = $('#xpVal'); if (el) el.textContent = store.xp; }
  function addXp(n) { store.xp += n; updateXp(); persist(); }

  /* ================= date + stats helpers ================= */
  function dayKey(d) {
    return d.getFullYear() + '-' + (d.getMonth() < 9 ? '0' : '') + (d.getMonth() + 1) + '-' +
      (d.getDate() < 10 ? '0' : '') + d.getDate();
  }
  function ensureGoal() {
    var t = dayKey(new Date());
    if (!store.goal || store.goal.d !== t) store.goal = { d: t, n: 0 };
    return store.goal;
  }
  function pruneDays() {
    var ks = Object.keys(store.days).sort();
    while (ks.length > 40) delete store.days[ks.shift()];
  }

  /** บันทึกทุกคำตอบ — ทั้งถูกและผิด ใช้ทั้งสถิติและประวัติข้อผิดพลาด */
  function recordAnswer(id, ok, mode, ans) {
    var k = 'w' + id;
    var st = store.stat[k] || (store.stat[k] = { r: 0, w: 0, last: 0 });
    if (ok) { st.r++; store.right++; } else { st.w++; }
    st.last = Date.now();

    var t = dayKey(new Date());
    var day = store.days[t] || (store.days[t] = { r: 0, w: 0 });
    if (ok) day.r++; else day.w++;

    ensureGoal().n++;

    if (!ok) {
      store.wrong.unshift({ id: id, ans: String(ans == null ? '' : ans), at: Date.now(), m: mode || '' });
      if (store.wrong.length > 200) store.wrong.length = 200;
    }
    pruneDays();
    persist();
    checkBadges();
  }

  function accTotals(filter) {
    var r = 0, w = 0;
    Object.keys(store.stat).forEach(function (k) {
      var wd = byId[Number(k.slice(1))];
      if (!wd) return;
      if (filter && !filter(wd)) return;
      r += store.stat[k].r;
      w += store.stat[k].w;
    });
    return { r: r, w: w, n: r + w, acc: (r + w) ? r / (r + w) : 0 };
  }
  function pct(x) { return Math.round(x * 100) + '%'; }

  /** คำที่ตอบผิดบ่อย เรียงตามความจำเป็นในการทบทวน */
  function weakWords() {
    var out = [];
    Object.keys(store.stat).forEach(function (k) {
      var s = store.stat[k];
      var wd = byId[Number(k.slice(1))];
      if (!wd || !s.w) return;
      out.push({ w: wd, r: s.r, w: s.w, score: s.w * 2 - s.r });
    });
    out.sort(function (a, b) { return b.score - a.score || b.w - a.w; });
    return out;
  }
  function reviewQueue() {
    return weakWords().slice(0, SESSION).map(function (x) { return x.w; });
  }

  /* ================= achievements ================= */
  var BADGES = [
    { k: 'start', icon: '🌱', name: 'ก้าวแรก', desc: 'รู้คำแรกแล้ว', test: function () { return knownCount() >= 1; } },
    { k: 'k10', icon: '🌿', name: 'สิบคำแรก', desc: 'รู้แล้ว 10 คำ', test: function () { return knownCount() >= 10; } },
    { k: 'k50', icon: '🍀', name: 'ห้าสิบคำ', desc: 'รู้แล้ว 50 คำ', test: function () { return knownCount() >= 50; } },
    { k: 'k100', icon: '🌳', name: 'ร้อยคำ', desc: 'รู้แล้ว 100 คำ', test: function () { return knownCount() >= 100; } },
    { k: 'k300', icon: '🏅', name: 'สามร้อยคำ', desc: 'รู้แล้ว 300 คำ', test: function () { return knownCount() >= 300; } },
    { k: 'k1000', icon: '👑', name: 'พันคำ', desc: 'รู้แล้ว 1,000 คำ', test: function () { return knownCount() >= 1000; } },
    { k: 's5', icon: '🔥', name: 'สตรีค 5', desc: 'ตอบถูกติดกัน 5 ข้อ', test: function () { return store.best >= 5; } },
    { k: 's10', icon: '⚡', name: 'สตรีค 10', desc: 'ตอบถูกติดกัน 10 ข้อ', test: function () { return store.best >= 10; } },
    { k: 's20', icon: '🚀', name: 'สตรีค 20', desc: 'ตอบถูกติดกัน 20 ข้อ', test: function () { return store.best >= 20; } },
    { k: 'a50', icon: '✅', name: 'ตอบถูก 50', desc: 'สะสมคำตอบถูก 50 ครั้ง', test: function () { return store.right >= 50; } },
    { k: 'a200', icon: '💪', name: 'ตอบถูก 200', desc: 'สะสมคำตอบถูก 200 ครั้ง', test: function () { return store.right >= 200; } },
    { k: 'd3', icon: '📅', name: 'ขยัน 3 วัน', desc: 'เล่นคนละ 3 วัน', test: function () { return Object.keys(store.days).length >= 3; } },
    { k: 'perfect', icon: '💎', name: 'เพอร์เฟกต์', desc: 'ตอบถูกครบทั้งชุด 20 ข้อ', test: function () { return !!store.flags.perfect; } }
  ];

  function checkBadges() {
    var fresh = [];
    BADGES.forEach(function (b) {
      if (store.badges[b.k]) return;
      var ok = false;
      try { ok = !!b.test(); } catch (e) { ok = false; }
      if (!ok) return;
      store.badges[b.k] = Date.now();
      store.xp += 50;
      fresh.push(b);
    });
    if (fresh.length) {
      persist();
      updateXp();
      fresh.forEach(function (b) {
        queueToast(b.icon, 'ปลดล็อก: ' + b.name, b.desc + ' · +50 XP');
      });
      confetti(28);
    }
  }

  /* ================= toast + confetti ================= */
  var toastQueue = [], toastBusy = false;
  function queueToast(icon, title, sub) {
    toastQueue.push({ icon: icon, title: title, sub: sub });
    pumpToast();
  }
  function pumpToast() {
    if (toastBusy || !toastQueue.length) return;
    toastBusy = true;
    var t = toastQueue.shift();
    var el = $('#toast');
    $('#toastIcon').textContent = t.icon;
    $('#toastTitle').textContent = t.title;
    $('#toastSub').textContent = t.sub || '';
    el.hidden = false;
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () {
        el.hidden = true;
        toastBusy = false;
        pumpToast();
      }, 320);
    }, 2400);
  }

  var CONF_COLORS = ['#6d63d6', '#3aab8f', '#dd9c3f', '#d9637a', '#4f92c9', '#b06ad4'];
  function confetti(n) {
    var layer = $('#fx');
    if (!layer) return;
    for (var i = 0; i < n; i++) {
      var p = document.createElement('span');
      p.className = 'confetti-piece';
      p.style.left = Math.random() * 100 + '%';
      p.style.background = CONF_COLORS[i % CONF_COLORS.length];
      p.style.animationDelay = (Math.random() * 0.25) + 's';
      p.style.animationDuration = (1.4 + Math.random() * 0.7) + 's';
      p.style.transform = 'rotate(' + Math.random() * 180 + 'deg)';
      layer.appendChild(p);
      (function (node) { setTimeout(function () { node.remove(); }, 2600); })(p);
    }
  }

  /* ================= utils ================= */
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function mmss(ms) {
    var t = Math.max(0, Math.floor(ms / 1000));
    return pad(Math.floor(t / 60)) + ':' + pad(t % 60);
  }
  function ago(ts) {
    var s = Math.floor((Date.now() - ts) / 1000);
    if (s < 60) return 'เมื่อสักครู่';
    if (s < 3600) return Math.floor(s / 60) + ' นาทีที่แล้ว';
    if (s < 86400) return Math.floor(s / 3600) + ' ชั่วโมงที่แล้ว';
    return Math.floor(s / 86400) + ' วันที่แล้ว';
  }
  var POS = {
    n: 'n.', v: 'v.', adj: 'adj.', adv: 'adv.', prep: 'prep.', conj: 'conj.',
    pron: 'pron.', det: 'det.', art: 'art.', exclam: 'exclam.', num: 'num.', phr: 'phr.'
  };
  function posLabel(p) { return !p ? '' : (POS[p] || p + '.'); }
  function mainMeaning(w) { return (w.s && w.s[0] && w.s[0].m) || ''; }
  function allExamples(w) {
    var out = [];
    (w.s || []).forEach(function (s) {
      (s.e || []).forEach(function (e) { if (e && e[0]) out.push({ en: e[0], th: e[1] || '' }); });
    });
    return out;
  }
  function firstExample(w) { return allExamples(w)[0] || null; }

  /* ================= audio ================= */
  function speak(text) {
    if (!store.sound || !window.speechSynthesis || !text) return;
    try {
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = 0.88;
      var vs = window.speechSynthesis.getVoices() || [];
      for (var i = 0; i < vs.length; i++) {
        if (/en[-_]US/i.test(vs[i].lang)) { u.voice = vs[i]; break; }
      }
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }
  var actx = null;
  function beep(freq, dur, type, vol) {
    if (!store.sound) return;
    try {
      if (!actx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        actx = new AC();
      }
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      g.gain.value = vol == null ? 0.06 : vol;
      o.connect(g); g.connect(actx.destination);
      var now = actx.currentTime;
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      o.start(now); o.stop(now + dur + 0.02);
    } catch (e) {}
  }
  function sfxOk() { beep(760, 0.09); setTimeout(function () { beep(1180, 0.11); }, 80); }
  function sfxNo() { beep(200, 0.16, 'sawtooth', 0.05); }

  /* ================= pool / sessions ================= */
  function pool() {
    if (store.level === 'all') return VOCAB;
    return VOCAB.filter(function (w) { return w.lv === store.level; });
  }
  function pickSession(n) {
    var p = pool();
    var unk = shuffle(p.filter(function (w) { return !isKnown(w.id); }));
    var kn = shuffle(p.filter(function (w) { return isKnown(w.id); }));
    var picked = unk.slice(0, Math.ceil(n * 0.85)).concat(kn.slice(0, n));
    if (picked.length < n) picked = picked.concat(shuffle(p.slice())).slice(0, n);
    return shuffle(picked).slice(0, Math.min(n, p.length));
  }

  /* ================= routing ================= */
  var activeView = 'home';
  function go(view) {
    activeView = view;
    $$('.view').forEach(function (v) { v.classList.remove('active'); });
    var el = $('#view-' + view);
    if (el) el.classList.add('active');
    window.scrollTo(0, 0);
    if (view === 'home') renderHome();
    if (view === 'cards') startCards();
    if (view === 'fill') startFill();
    if (view === 'quiz') startQuiz();
    if (view === 'match') startMatch();
    if (view === 'browse') renderBrowse(true);
    if (view === 'stats') renderStats();
  }

  document.addEventListener('click', function (e) {
    var nav = e.target.closest('[data-nav]');
    if (nav) { go(nav.getAttribute('data-nav')); return; }
    var mode = e.target.closest('[data-mode]');
    if (mode) { go(mode.getAttribute('data-mode')); return; }
  });

  /* ================= chips ================= */
  function renderChips() {
    var total = VOCAB.length;
    var html = '<button class="chip" data-lv="all" aria-pressed="' + (store.level === 'all') + '">ทั้งหมด<span class="chip-sub">' + total + '</span></button>';
    LEVELS.forEach(function (lv) {
      var n = VOCAB.filter(function (w) { return w.lv === lv; }).length;
      html += '<button class="chip" data-lv="' + lv + '" aria-pressed="' + (store.level === lv) + '">' + lv +
        '<span class="chip-sub">' + n + '</span></button>';
    });
    ['#homeLevels', '#bwChips'].forEach(function (sel) {
      var box = $(sel);
      if (box) box.innerHTML = html;
    });
  }
  document.addEventListener('click', function (e) {
    var chip = e.target.closest('.chip[data-lv]');
    if (!chip) return;
    store.level = chip.getAttribute('data-lv');
    persist();
    renderChips();
    if (activeView === 'home') renderHome();
    if (activeView === 'browse') renderBrowse(true);
    if (activeView === 'stats') renderStats();
  });

  /* ================= home ================= */
  function renderGoal() {
    var g = ensureGoal();
    var n = Math.min(g.n, GOAL);
    var done = g.n >= GOAL;
    $('#goalSub').textContent = done ? 'ครบเป้าหมายแล้ว 🎉 เยี่ยมมาก' : 'อีก ' + (GOAL - g.n) + ' ข้อก็ครบเป้าหมาย';
    $('#goalCount').textContent = n + ' / ' + GOAL;
    $('#goalFill').style.width = (n / GOAL * 100) + '%';
  }

  function renderHome() {
    updateXp();
    renderGoal();

    var known = knownCount(), total = VOCAB.length;
    var p = total ? known / total : 0;
    $('#knownCount').textContent = known;
    var ring = $('#ringFg');
    if (ring) ring.style.strokeDashoffset = String(327 - 327 * p);

    var acc = accTotals();
    $('#statAcc').textContent = acc.n ? pct(acc.acc) : '–';
    $('#statBest').textContent = store.best;

    var msg;
    if (known === 0) msg = 'ยังไม่ได้เริ่ม — เลือกเกมสักอันแล้วไปกันเลย!';
    else if (p < 0.1) msg = 'เริ่มต้นได้ดีแล้ว! เป้าหมายต่อไปคือ 300 คำแรก';
    else if (p < 0.35) msg = 'กำลังไปได้สวย เล่นวันละ 20 คำก็เห็นผลชัด';
    else if (p < 0.7) msg = 'เก่งมาก! ผ่านครึ่งทางแล้ว ทำต่ออีกนิด';
    else if (p < 1) msg = 'ใกล้ครบ 3,000 คำแล้ว อีกนิดเดียว!';
    else msg = 'ครบทั้ง 3,000 คำแล้ว 🎉 ทบทวนด้วยเกมจับคู่ได้เลย';
    $('#progressMsg').textContent = msg;

    var bars = '';
    LEVELS.forEach(function (lv) {
      var all = VOCAB.filter(function (w) { return w.lv === lv; });
      var kn = all.filter(function (w) { return isKnown(w.id); }).length;
      var pv = all.length ? Math.round((kn / all.length) * 100) : 0;
      bars += '<div class="lv-row"><span class="lv-name">' + lv + '</span>' +
        '<span class="lv-track"><span class="lv-fill" style="width:' + pv + '%;background:var(--' + lv.toLowerCase() + ')"></span></span>' +
        '<span class="lv-num">' + kn + '/' + all.length + '</span></div>';
    });
    $('#levelBars').innerHTML = bars;

    renderChips();
    renderWotd();
  }

  function renderWotd() {
    if (!VOCAB.length) return;
    var d = new Date();
    var seed = d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate();
    var w = VOCAB[seed % VOCAB.length];
    var ex = firstExample(w);
    var box = $('#wotd');
    box.innerHTML =
      '<div class="wotd-tag">คำประจำวัน</div>' +
      '<div class="wotd-word">' + esc(w.w) + '</div>' +
      '<div class="wotd-ipa">' + esc(w.ipa) + '</div>' +
      '<div class="wotd-read">' + esc(w.read) + '</div>' +
      '<div class="wotd-mean">' + esc(mainMeaning(w)) + '</div>' +
      (ex ? '<div class="wotd-ex">' + esc(ex.en) + '</div>' : '') +
      '<div class="wotd-foot"><button class="speak-btn small" id="wotdSpeak">🔊 ฟังเสียง</button>' +
      '<span class="badge" data-lv="' + w.lv + '">' + w.lv + '</span></div>';
    var sp = $('#wotdSpeak');
    if (sp) sp.addEventListener('click', function () { speak(w.w); });
  }

  /* ================= flashcards ================= */
  var fc = { deck: [], i: 0, flipped: false, ok: 0, no: 0 };

  function startCards() {
    fc = { deck: pickSession(SESSION), i: 0, flipped: false, ok: 0, no: 0 };
    if (!fc.deck.length) return;
    showCard();
  }

  function showCard() {
    var w = fc.deck[fc.i];
    if (!w) return finishCards();
    fc.flipped = false;
    $('#fcCard').classList.remove('flipped');

    var lvEl = $('#fcLevel'); lvEl.textContent = w.lv; lvEl.setAttribute('data-lv', w.lv);
    $('#fcPos').textContent = posLabel(w.pos);
    $('#fcWord').textContent = w.w;
    $('#fcIpa').textContent = w.ipa;
    $('#fcRead').textContent = w.read;

    $('#fcLevelB').textContent = w.lv;
    $('#fcLevelB').setAttribute('data-lv', w.lv);
    $('#fcWordB').textContent = w.w;
    $('#fcMeaning').textContent = mainMeaning(w);

    var ex = firstExample(w);
    var exBox = $('#fcExample');
    if (ex) {
      exBox.style.display = '';
      $('.ex-en', exBox).textContent = ex.en;
      $('.ex-th', exBox).textContent = ex.th;
    } else {
      exBox.style.display = 'none';
    }

    var extra = '';
    if (w.ph) extra += '<div><span class="kb">วลี</span>' + esc(w.ph) + '</div>';
    if (w.note) extra += '<div><span class="kb">จำให้แม่น</span>' + esc(w.note) + '</div>';
    $('#fcExtra').innerHTML = extra;

    $('#fcCount').textContent = (fc.i + 1) + ' / ' + fc.deck.length;
    $('#fcBar').style.width = (fc.i / fc.deck.length * 100) + '%';
  }

  function flipCard() {
    fc.flipped = !fc.flipped;
    $('#fcCard').classList.toggle('flipped', fc.flipped);
  }

  function markCard(known) {
    var w = fc.deck[fc.i];
    if (!w) return;
    setKnown(w.id, known);
    recordAnswer(w.id, known, 'card', known ? 'รู้แล้ว' : 'ยังไม่รู้');
    if (known) { fc.ok++; addXp(10); sfxOk(); speak(w.w); }
    else { fc.no++; sfxNo(); }
    fc.i++;
    if (fc.i >= fc.deck.length) {
      $('#fcBar').style.width = '100%';
      finishCards();
    } else {
      showCard();
    }
  }

  function finishCards() {
    var acc = fc.deck.length ? Math.round(fc.ok / (fc.ok + fc.no || 1) * 100) : 0;
    openModal(
      '<h3 style="font-size:1.24rem">จบชุดแล้ว 🎉</h3>' +
      '<p class="muted" style="margin-top:6px">ชุดนี้ ' + fc.deck.length + ' คำ · รู้จริง ' + acc + '%</p>' +
      '<div class="m-stats">' +
      '<div class="stat"><span class="stat-num" style="color:var(--ok-fg)">' + fc.ok + '</span><span class="stat-label">รู้แล้ว</span></div>' +
      '<div class="stat"><span class="stat-num" style="color:var(--bad-fg)">' + fc.no + '</span><span class="stat-label">ยังไม่รู้</span></div>' +
      '<div class="stat"><span class="stat-num">' + (fc.ok * 10) + '</span><span class="stat-label">XP ที่ได้</span></div>' +
      '</div>' +
      (fc.no ? '<p class="muted" style="margin-top:14px;font-size:.84rem">คำที่ตอบว่า “ยังไม่รู้” ถูกบันทึกไว้ใน <b>คำที่ต้องทบทวน</b> แล้ว</p>' : '') +
      '<div class="m-actions"><button class="btn primary" data-act="again">เล่นชุดใหม่</button>' +
      '<button class="btn ghost" data-act="stats">ดูพัฒนาการ</button>' +
      '<button class="btn ghost" data-act="home">กลับหน้าหลัก</button></div>'
    );
  }

  $('#fcCard').addEventListener('click', function (e) {
    if (e.target.closest('.speak-btn')) return;
    flipCard();
  });
  $('#fcFlip').addEventListener('click', flipCard);
  $('#fcKnown').addEventListener('click', function () { markCard(true); });
  $('#fcUnknown').addEventListener('click', function () { markCard(false); });
  $('#fcSpeak').addEventListener('click', function (e) {
    e.stopPropagation();
    var w = fc.deck[fc.i];
    if (w) speak(w.w);
  });
  $('#fcSpeakB').addEventListener('click', function (e) {
    e.stopPropagation();
    var w = fc.deck[fc.i];
    var ex = w && firstExample(w);
    if (w) speak(ex ? ex.en : w.w);
  });

  /* ================= fill in the blank ================= */
  var fl = { queue: [], i: 0, answered: false, ok: 0, tried: 0, correctAnswer: '' };

  function startFill() {
    var usable = pool().filter(function (w) { return w.fz; });
    var unk = shuffle(usable.filter(function (w) { return !isKnown(w.id); }));
    var kn = shuffle(usable.filter(function (w) { return isKnown(w.id); }));
    var picked = unk.slice(0, Math.ceil(SESSION * 0.85)).concat(kn.slice(0, SESSION));
    if (picked.length < SESSION) picked = picked.concat(shuffle(usable.slice()));
    fl = { queue: shuffle(picked).slice(0, Math.min(SESSION, usable.length)), i: 0, answered: false, ok: 0, tried: 0, correctAnswer: '' };
    if (!fl.queue.length) {
      $('#fillSentence').textContent = 'ยังไม่มีคำในระดับนี้ที่ใช้เกมเติมคำได้';
      return;
    }
    showFill();
  }

  function showFill() {
    var w = fl.queue[fl.i];
    if (!w) return finishFill();
    fl.answered = false;
    fl.tried = 0;
    fl.correctAnswer = w.fz[1];

    var lvEl = $('#fillLevel'); lvEl.textContent = w.lv; lvEl.setAttribute('data-lv', w.lv);

    var parts = w.fz[0].split('_____');
    var html = '';
    parts.forEach(function (p, idx) {
      html += esc(p);
      if (idx < parts.length - 1) html += '<span class="blank">?</span>';
    });
    $('#fillSentence').innerHTML = html;
    $('#fillTh').textContent = w.fz[2] || '';

    var inp = $('#fillInput');
    inp.value = '';
    inp.className = '';
    inp.disabled = false;
    inp.focus();
    $('#fillFeedback').textContent = '';
    $('#fillFeedback').className = 'feedback';
    $('#fillNext').hidden = true;
    $('#fillCheck').disabled = false;
    $('#fillHint').disabled = false;
    $('#fillCount').textContent = (fl.i + 1) + ' / ' + fl.queue.length;
    $('#fillBar').style.width = (fl.i / fl.queue.length * 100) + '%';
  }

  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z']/g, ''); }

  function checkFill() {
    if (fl.answered) return;
    var w = fl.queue[fl.i];
    if (!w) return;
    var inp = $('#fillInput');
    var typed = inp.value;
    var val = norm(typed);
    if (!val) { inp.focus(); return; }
    fl.tried++;

    var target = norm(fl.correctAnswer);
    var base = norm(w.w);
    var good = val === target || val === base;
    var fb = $('#fillFeedback');

    if (good) {
      fl.ok++;
      if (fl.tried === 1) { addXp(12); setKnown(w.id, true); } else { addXp(6); }
      recordAnswer(w.id, true, 'fill', typed);
      inp.className = 'ok';
      inp.disabled = true;
      fb.className = 'feedback ok';
      fb.innerHTML = 'ถูกต้อง! ' + esc(w.w) + ' = ' + esc(mainMeaning(w)) +
        '<small>' + esc(fl.correctAnswer) + ' · ' + esc(w.read) + '</small>';
      sfxOk();
      speak(w.w);
      fl.answered = true;
      $('#fillNext').hidden = false;
      $('#fillCheck').disabled = true;
      $('#fillHint').disabled = true;
      $('#fillNext').focus();
      $('#fillBar').style.width = ((fl.i + 1) / fl.queue.length * 100) + '%';
    } else {
      inp.className = 'bad';
      fb.className = 'feedback bad';
      if (fl.tried >= 2) {
        fb.innerHTML = 'คำตอบคือ “' + esc(fl.correctAnswer) + '” — ' + esc(w.w) + ' = ' + esc(mainMeaning(w)) +
          '<small>บันทึกไว้ในคำที่ต้องทบทวนแล้ว</small>';
        inp.value = fl.correctAnswer;
        inp.className = 'ok';
        inp.disabled = true;
        setKnown(w.id, false);
        recordAnswer(w.id, false, 'fill', typed || '(เว้นว่าง)');
        sfxNo();
        fl.answered = true;
        $('#fillNext').hidden = false;
        $('#fillCheck').disabled = true;
        $('#fillHint').disabled = true;
        $('#fillNext').focus();
        $('#fillBar').style.width = ((fl.i + 1) / fl.queue.length * 100) + '%';
      } else {
        fb.innerHTML = 'ยังไม่ถูก ลองอีกครั้ง หรือกดขอคำใบ้ 💡';
        sfxNo();
      }
    }
  }

  function nextFill() {
    fl.i++;
    if (fl.i >= fl.queue.length) finishFill(); else showFill();
  }

  function finishFill() {
    var acc = fl.queue.length ? Math.round(fl.ok / fl.queue.length * 100) : 0;
    openModal(
      '<h3 style="font-size:1.24rem">จบชุดแล้ว ✍️</h3>' +
      '<p class="muted" style="margin-top:6px">ตอบถูก ' + fl.ok + ' จาก ' + fl.queue.length + ' ข้อ (' + acc + '%)</p>' +
      '<div class="m-actions"><button class="btn primary" data-act="again">เล่นชุดใหม่</button>' +
      '<button class="btn ghost" data-act="stats">ดูพัฒนาการ</button>' +
      '<button class="btn ghost" data-act="home">กลับหน้าหลัก</button></div>'
    );
  }

  $('#fillForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (fl.answered) nextFill(); else checkFill();
  });
  $('#fillNext').addEventListener('click', nextFill);
  $('#fillHint').addEventListener('click', function () {
    var w = fl.queue[fl.i];
    if (!w) return;
    var a = fl.correctAnswer;
    var shown = a.slice(0, Math.min(2, a.length)) + '•'.repeat(Math.max(0, a.length - 2));
    var fb = $('#fillFeedback');
    fb.className = 'feedback';
    fb.innerHTML = 'คำใบ้: ' + esc(shown) + ' (' + a.length + ' ตัวอักษร) · ' + esc(w.read);
  });

  /* ================= quiz (+ review) ================= */
  var qz = { queue: [], i: 0, right: 0, streak: 0, answered: false, t0: 0, timer: null, mode: 'quiz' };
  var quizPreset = null;

  function startQuiz() {
    clearInterval(qz.timer);
    var preset = quizPreset;
    quizPreset = null;
    qz = {
      queue: preset || pickSession(SESSION), i: 0, right: 0, streak: 0,
      answered: false, t0: Date.now(), timer: null, mode: preset ? 'review' : 'quiz'
    };
    if (!qz.queue.length) return;
    $('#qzTime').textContent = '00:00';
    var pm = $('#qzMode');
    if (qz.mode === 'review') {
      pm.hidden = false;
      pm.textContent = '🔁 ทบทวนคำที่เคยพลาด';
    } else {
      pm.hidden = true;
    }
    qz.timer = setInterval(function () {
      $('#qzTime').textContent = mmss(Date.now() - qz.t0);
    }, 1000);
    showQuiz();
  }

  function showQuiz() {
    var w = qz.queue[qz.i];
    if (!w) return finishQuiz();
    qz.answered = false;
    $('#qzStreak').textContent = qz.streak;
    $('#qzRight').textContent = qz.right;
    $('#qzCount').textContent = (qz.i + 1) + ' / ' + qz.queue.length;
    $('#qzBar').style.width = (qz.i / qz.queue.length * 100) + '%';
    $('#qzFeedback').textContent = '';
    $('#qzFeedback').className = 'feedback';
    $('#qzNext').hidden = true;

    var wordToMeaning = qz.i % 2 === 0;
    var others = shuffle(pool().filter(function (o) { return o.id !== w.id; }));
    var distract = [], seen = {};
    seen[mainMeaning(w)] = 1;
    for (var i = 0; i < others.length && distract.length < 3; i++) {
      var m = mainMeaning(others[i]);
      if (!m || seen[m]) continue;
      seen[m] = 1;
      distract.push(others[i]);
    }
    var opts = shuffle(distract.concat([w]));

    $('#qzQuestion').innerHTML = wordToMeaning
      ? '<p class="quiz-q">คำนี้แปลว่าอะไร</p><div class="quiz-word">' + esc(w.w) + '</div>' +
        '<div class="quiz-sub">' + esc(w.ipa) + ' · ' + esc(w.read) + '</div>'
      : '<p class="quiz-q">คำใดแปลว่า</p><div class="quiz-word" style="font-size:1.45rem">' + esc(mainMeaning(w)) + '</div>' +
        '<div class="quiz-sub">' + posLabel(w.pos) + ' · ระดับ ' + w.lv + '</div>';

    var html = '';
    opts.forEach(function (o, idx) {
      var label = wordToMeaning ? mainMeaning(o) : o.w;
      html += '<button class="option" data-id="' + o.id + '">' +
        '<span class="key">' + (idx + 1) + '</span><span>' + esc(label) + '</span></button>';
    });
    $('#qzOptions').innerHTML = html;
  }

  function answerQuiz(id) {
    if (qz.answered) return;
    var w = qz.queue[qz.i];
    if (!w) return;
    qz.answered = true;
    var correct = String(id) === String(w.id);
    var opts = $$('#qzOptions .option');
    var choseLabel = '';
    opts.forEach(function (b) {
      b.disabled = true;
      if (b.getAttribute('data-id') === String(w.id)) b.classList.add('correct');
      if (b.getAttribute('data-id') === String(id)) choseLabel = b.textContent.replace(/^\s*\d\s*/, '').trim();
    });
    var fb = $('#qzFeedback');

    if (correct) {
      qz.right++; qz.streak++;
      if (qz.streak > store.best) store.best = qz.streak;
      var gain = 12 + Math.min(qz.streak, 10);
      addXp(gain);
      setKnown(w.id, true);
      recordAnswer(w.id, true, qz.mode, '');
      fb.className = 'feedback ok';
      fb.textContent = 'ถูกต้อง! +' + gain + ' XP';
      sfxOk();
      if (qz.streak === 5 || qz.streak === 10 || qz.streak === 20) confetti(18);
    } else {
      qz.streak = 0;
      var wrongBtn = opts.filter(function (b) { return b.getAttribute('data-id') === String(id); })[0];
      if (wrongBtn) wrongBtn.classList.add('wrong');
      fb.className = 'feedback bad';
      fb.innerHTML = 'ยังไม่ใช่ — ' + esc(w.w) + ' = ' + esc(mainMeaning(w)) +
        '<small>บันทึกไว้ในคำที่ต้องทบทวนแล้ว</small>';
      recordAnswer(w.id, false, qz.mode, choseLabel || '(ไม่ได้ตอบ)');
      sfxNo();
    }
    $('#qzStreak').textContent = qz.streak;
    $('#qzRight').textContent = qz.right;
    $('#qzBar').style.width = ((qz.i + 1) / qz.queue.length * 100) + '%';
    $('#qzNext').hidden = false;
    $('#qzNext').focus();
  }

  function nextQuiz() {
    qz.i++;
    if (qz.i >= qz.queue.length) finishQuiz(); else showQuiz();
  }

  function finishQuiz() {
    clearInterval(qz.timer);
    $('#qzBar').style.width = '100%';
    var total = qz.queue.length;
    if (total >= SESSION && qz.right === total) {
      store.flags.perfect = 1;
      persist();
      checkBadges();
    }
    var acc = total ? Math.round(qz.right / total * 100) : 0;
    openModal(
      '<h3 style="font-size:1.24rem">' + (qz.mode === 'review' ? 'ทบทวนเสร็จแล้ว 🔁' : 'จบควิซแล้ว 🎯') + '</h3>' +
      '<p class="muted" style="margin-top:6px">ตอบถูก ' + qz.right + '/' + total + ' (' + acc + '%)</p>' +
      '<div class="m-stats">' +
      '<div class="stat"><span class="stat-num">' + mmss(Date.now() - qz.t0) + '</span><span class="stat-label">เวลา</span></div>' +
      '<div class="stat"><span class="stat-num">' + store.best + '</span><span class="stat-label">สตรีคสูงสุด</span></div>' +
      '<div class="stat"><span class="stat-num">' + knownCount() + '</span><span class="stat-label">คำที่รู้แล้ว</span></div>' +
      '</div>' +
      '<div class="m-actions"><button class="btn primary" data-act="again">เล่นอีกชุด</button>' +
      '<button class="btn ghost" data-act="stats">ดูพัฒนาการ</button>' +
      '<button class="btn ghost" data-act="home">กลับหน้าหลัก</button></div>'
    );
  }

  $('#qzOptions').addEventListener('click', function (e) {
    var b = e.target.closest('.option');
    if (b) answerQuiz(b.getAttribute('data-id'));
  });
  $('#qzNext').addEventListener('click', nextQuiz);

  /* ================= match ================= */
  var mt = { pairs: [], sel: null, matched: 0, t0: 0, timer: null, locked: false };

  function startMatch() {
    clearInterval(mt.timer);
    var p = pool();
    var seen = {}, cand = [];
    shuffle(p.slice()).forEach(function (w) {
      var m = mainMeaning(w);
      if (!m || seen[m]) return;
      seen[m] = 1;
      cand.push(w);
    });
    mt = { pairs: cand.slice(0, 6), sel: null, matched: 0, t0: 0, timer: null, locked: false };
    $('#mtFeedback').textContent = '';
    $('#mtFeedback').className = 'feedback';
    $('#mtTime').textContent = '00:00';
    $('#mtCount').textContent = '0 / ' + mt.pairs.length + ' คู่';
    $('#mtBar').style.width = '0%';
    renderMatch();
  }

  function renderMatch() {
    var left = shuffle(mt.pairs.slice());
    var right = shuffle(mt.pairs.slice());
    $('#mtLeft').innerHTML = left.map(function (w) {
      return '<button class="tile en" data-side="l" data-id="' + w.id + '">' + esc(w.w) + '</button>';
    }).join('');
    $('#mtRight').innerHTML = right.map(function (w) {
      return '<button class="tile th" data-side="r" data-id="' + w.id + '">' + esc(mainMeaning(w)) + '</button>';
    }).join('');
  }

  function startMatchTimer() {
    if (mt.timer) return;
    mt.t0 = Date.now();
    mt.timer = setInterval(function () {
      $('#mtTime').textContent = mmss(Date.now() - mt.t0);
    }, 250);
  }

  function tileClick(el) {
    if (mt.locked || el.classList.contains('done')) return;
    startMatchTimer();
    var side = el.getAttribute('data-side');
    var id = el.getAttribute('data-id');

    if (!mt.sel) {
      mt.sel = { el: el, side: side, id: id };
      el.classList.add('sel');
      return;
    }
    if (mt.sel.el === el) {
      el.classList.remove('sel');
      mt.sel = null;
      return;
    }
    if (mt.sel.side === side) {
      mt.sel.el.classList.remove('sel');
      mt.sel = { el: el, side: side, id: id };
      el.classList.add('sel');
      return;
    }
    var a = mt.sel.el, b = el;
    if (mt.sel.id === id) {
      a.classList.remove('sel');
      a.classList.add('done');
      b.classList.add('done');
      mt.sel = null;
      mt.matched++;
      addXp(8);
      setKnown(id, true);
      recordAnswer(id, true, 'match', '');
      sfxOk();
      var wd = byId[Number(id)];
      if (wd) speak(wd.w);
      $('#mtCount').textContent = mt.matched + ' / ' + mt.pairs.length + ' คู่';
      $('#mtBar').style.width = (mt.matched / mt.pairs.length * 100) + '%';
      if (mt.matched === mt.pairs.length) {
        clearInterval(mt.timer);
        mt.timer = null;
        var secs = Math.round((Date.now() - mt.t0) / 1000);
        $('#mtFeedback').className = 'feedback ok';
        $('#mtFeedback').textContent = 'เก่งมาก! จับคู่ครบ ' + mt.pairs.length + ' คู่ ใน ' + mmss(secs * 1000);
        beep(880, 0.09); setTimeout(function () { beep(1170, 0.09); }, 90);
        setTimeout(function () { beep(1560, 0.16); }, 180);
        confetti(24);
      }
    } else {
      mt.locked = true;
      a.classList.add('bad');
      b.classList.add('bad');
      sfxNo();
      var wrongWord = byId[Number(id)];
      if (wrongWord) recordAnswer(wrongWord.id, false, 'match', 'จับคู่ผิด');
      setTimeout(function () {
        a.classList.remove('bad', 'sel');
        b.classList.remove('bad');
        mt.sel = null;
        mt.locked = false;
      }, 520);
    }
  }

  $('.match-grid').addEventListener('click', function (e) {
    var t = e.target.closest('.tile');
    if (t) tileClick(t);
  });
  $('#mtRestart').addEventListener('click', startMatch);

  /* ================= browse ================= */
  var bw = { q: '', shown: 0, list: [], step: 40 };

  function filterBrowse() {
    var q = bw.q.trim().toLowerCase();
    return pool().filter(function (w) {
      if (!q) return true;
      if (w.w.toLowerCase().indexOf(q) >= 0) return true;
      if (w.read && w.read.indexOf(q) >= 0) return true;
      if (w.ipa && w.ipa.toLowerCase().indexOf(q) >= 0) return true;
      return (w.s || []).some(function (x) { return (x.m || '').toLowerCase().indexOf(q) >= 0; });
    });
  }

  function renderBrowse(reset) {
    if (reset) { bw.shown = 0; bw.list = filterBrowse(); }
    renderChips();
    var list = bw.list;
    $('#bwCount').textContent = list.length.toLocaleString('en-US') + ' คำ';
    if (!list.length) {
      $('#bwList').innerHTML = '<p class="empty-state">ไม่พบคำที่ค้นหา ลองพิมพ์คำอื่น</p>';
      $('#bwMore').hidden = true;
      return;
    }
    var start = bw.shown;
    var end = Math.min(list.length, start + bw.step);
    var html = '';
    for (var i = start; i < end; i++) {
      var w = list[i];
      html += '<button class="wrow" data-word="' + w.id + '">' +
        '<span class="badge" data-lv="' + w.lv + '">' + w.lv + '</span>' +
        '<span class="w-main"><span class="w-en">' + esc(w.w) + '</span>' +
        '<span class="w-ipa">' + esc(w.ipa) + ' · ' + esc(w.read) + '</span></span>' +
        '<span class="w-th">' + esc(mainMeaning(w)) + (isKnown(w.id) ? ' <span class="tick">✓</span>' : '') + '</span>' +
        '</button>';
    }
    if (reset) $('#bwList').innerHTML = html;
    else $('#bwList').insertAdjacentHTML('beforeend', html);
    bw.shown = end;
    $('#bwMore').hidden = end >= list.length;
  }

  var searchTimer = null;
  $('#bwSearch').addEventListener('input', function (e) {
    bw.q = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { renderBrowse(true); }, 130);
  });
  $('#bwMore').addEventListener('click', function () { renderBrowse(false); });
  $('#bwList').addEventListener('click', function (e) {
    var row = e.target.closest('[data-word]');
    if (row) openWord(row.getAttribute('data-word'));
  });

  /* ================= stats screen ================= */
  function renderStats() {
    var all = accTotals();
    var weak = weakWords();
    var g = ensureGoal();

    $('#statsRange').textContent = all.n ? 'ตอบไปแล้ว ' + all.n.toLocaleString('en-US') + ' ครั้ง' : '';

    $('#statTiles').innerHTML =
      tile('ความแม่นยำรวม', all.n ? pct(all.acc) : '–', all.n ? 'ถูก ' + all.r + ' · ผิด ' + all.w : 'ยังไม่มีข้อมูล') +
      tile('วันนี้', g.n, 'เป้าหมาย ' + GOAL + ' ข้อ') +
      tile('คำที่รู้แล้ว', knownCount(), 'จาก ' + VOCAB.length.toLocaleString('en-US') + ' คำ') +
      tile('ต้องทบทวน', weak.length, weak.length ? 'คำที่เคยตอบผิด' : 'ยังไม่มีข้อผิดพลาด');

    renderChart();
    renderAccLevels();
    renderReview(weak);
    renderWrongLog();
    renderBadges();
  }

  function tile(label, num, sub) {
    return '<div class="tile-stat"><div class="t-label">' + esc(label) + '</div>' +
      '<div class="t-num">' + esc(num) + '</div><div class="t-sub">' + esc(sub) + '</div></div>';
  }

  function renderChart() {
    var days = [], any = false, sumR = 0, sumN = 0;
    for (var i = 13; i >= 0; i--) {
      var d = new Date();
      d.setDate(d.getDate() - i);
      var k = dayKey(d);
      var v = store.days[k];
      var r = v ? v.r : 0, w = v ? v.w : 0, n = r + w;
      if (n) { any = true; sumR += r; sumN += n; }
      days.push({ d: d, r: r, w: w, n: n, acc: n ? r / n : 0 });
    }
    var cap = $('#chartCaption');
    if (!any) {
      $('#accChart').innerHTML = '<p class="empty-state">ยังไม่มีข้อมูล 14 วัน — เล่นสักชุดแล้วกลับมาดูพัฒนาการได้เลย</p>';
      cap.textContent = '';
      return;
    }
    cap.textContent = 'เฉลี่ย ' + pct(sumR / (sumN || 1));

    var todayK = dayKey(new Date());
    var html = '';
    days.forEach(function (x) {
      var h = x.n ? Math.max(6, Math.round(x.acc * 100)) : 0;
      var cls = !x.n ? 'empty' : (x.acc >= 0.8 ? '' : (x.acc >= 0.5 ? ' mid' : ' low'));
      var lab = x.d.getDate();
      var isToday = dayKey(x.d) === todayK;
      var title = x.n
        ? x.d.getDate() + '/' + (x.d.getMonth() + 1) + ' · ถูก ' + x.r + ' ผิด ' + x.w + ' · ' + pct(x.acc)
        : x.d.getDate() + '/' + (x.d.getMonth() + 1) + ' · ไม่ได้เล่น';
      html += '<div class="cbar" title="' + esc(title) + '">' +
        '<div class="cbar-track' + (x.n ? '' : ' empty') + '">' +
        '<div class="cbar-fill' + cls + '" style="height:' + h + '%"></div></div>' +
        '<div class="cbar-lab' + (isToday ? ' today' : '') + '">' + lab + '</div></div>';
    });
    $('#accChart').innerHTML = html;
  }

  function renderAccLevels() {
    var html = '';
    LEVELS.forEach(function (lv) {
      var t = accTotals(function (w) { return w.lv === lv; });
      html += '<div class="lv-row"><span class="lv-name">' + lv + '</span>' +
        '<span class="lv-track"><span class="lv-fill" style="width:' + (t.acc * 100) + '%;background:var(--' + lv.toLowerCase() + ')"></span></span>' +
        '<span class="lv-num">' + (t.n ? pct(t.acc) : '–') + '</span></div>';
    });
    $('#accLevels').innerHTML = html;
  }

  function renderReview(weak) {
    $('#reviewMeta').textContent = weak.length ? weak.length + ' คำ' : '';
    $('#reviewStart').disabled = !weak.length;
    if (!weak.length) {
      $('#reviewList').innerHTML = '<p class="empty-state">ยังไม่มีคำที่ตอบผิด 🎉 ถ้าตอบพลาดเมื่อไร คำนั้นจะมาโผล่ที่นี่</p>';
      return;
    }
    var html = '';
    weak.slice(0, 10).forEach(function (x) {
      html += '<button class="review-item" data-word="' + x.w.id + '">' +
        '<span class="badge" data-lv="' + x.w.lv + '">' + x.w.lv + '</span>' +
        '<span><span class="r-en">' + esc(x.w.w) + '</span>' +
        '<span class="r-th"> — ' + esc(mainMeaning(x.w)) + '</span></span>' +
        '<span class="r-count"><span class="w">✗' + x.w + '</span> <span class="r">✓' + x.r + '</span></span>' +
        '</button>';
    });
    $('#reviewList').innerHTML = html;
    $$('#reviewList .review-item').forEach(function (b) {
      b.addEventListener('click', function () { openWord(b.getAttribute('data-word')); });
    });
  }

  function renderWrongLog() {
    if (!store.wrong.length) {
      $('#wrongList').innerHTML = '<p class="empty-state">ยังไม่มีข้อผิดพลาดให้บันทึก — สะอาดมาก!</p>';
      return;
    }
    var html = '';
    store.wrong.slice(0, 12).forEach(function (x) {
      var w = byId[x.id];
      if (!w) return;
      html += '<div class="wrong-item">' +
        '<span class="badge" data-lv="' + w.lv + '">' + w.lv + '</span>' +
        '<span><span class="w-en">' + esc(w.w) + '</span> — ' + esc(mainMeaning(w)) +
        (x.ans ? '<span class="w-ans"> · ตอบว่า “' + esc(x.ans) + '”</span>' : '') + '</span>' +
        '<time>' + esc(ago(x.at)) + '</time></div>';
    });
    $('#wrongList').innerHTML = html;
  }

  function renderBadges() {
    var got = Object.keys(store.badges).length;
    $('#badgeMeta').textContent = 'ปลดล็อก ' + got + ' / ' + BADGES.length;
    var html = '';
    BADGES.forEach(function (b) {
      var on = !!store.badges[b.k];
      html += '<div class="badge-item ' + (on ? 'unlocked' : 'locked') + '">' +
        '<span class="b-icon">' + b.icon + '</span>' +
        '<span class="b-name">' + esc(b.name) + '</span>' +
        '<span class="b-desc">' + esc(b.desc) + '</span></div>';
    });
    $('#badgeGrid').innerHTML = html;
  }

  $('#reviewStart').addEventListener('click', function () {
    var q = reviewQueue();
    if (!q.length) return;
    quizPreset = q;
    go('quiz');
  });

  $('#resetBtn').addEventListener('click', function () {
    if (!confirm('ล้างความคืบหน้าทั้งหมด? คำที่รู้แล้ว สถิติ และความสำเร็จจะหายไปทั้งหมด')) return;
    try { localStorage.removeItem(KEY); } catch (e) {}
    location.reload();
  });

  /* ================= modal ================= */
  function openModal(html) {
    $('#modalBody').innerHTML = html;
    $('#modal').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    $('#modal').hidden = true;
    $('#modalBody').innerHTML = '';
    document.body.style.overflow = '';
  }
  $('#modalClose').addEventListener('click', closeModal);
  $('#modal').addEventListener('click', function (e) {
    if (e.target.getAttribute('data-close')) closeModal();
    var act = e.target.closest('[data-act]');
    if (act) {
      var a = act.getAttribute('data-act');
      closeModal();
      if (a === 'again') {
        if (activeView === 'cards') startCards();
        if (activeView === 'fill') startFill();
        if (activeView === 'quiz') startQuiz();
        if (activeView === 'match') startMatch();
      } else if (a === 'home') {
        go('home');
      } else if (a === 'stats') {
        go('stats');
      }
    }
  });

  function openWord(id) {
    var w = byId[Number(id)];
    if (!w) return;
    var st = store.stat['w' + w.id];
    var senses = (w.s || []).map(function (s) {
      var ex = (s.e || []).map(function (e) {
        return '<div class="m-ex"><div class="en">' + esc(e[0]) + '</div>' + (e[1] ? '<div class="th">' + esc(e[1]) + '</div>' : '') + '</div>';
      }).join('');
      return '<div class="m-sense"><div class="m-pos">' + esc(posLabel(s.p)) + '</div>' +
        '<div class="m-mean">' + esc(s.m) + '</div>' + ex + '</div>';
    }).join('');

    openModal(
      '<div class="m-word">' + esc(w.w) + '</div>' +
      '<div class="m-ipa">' + esc(w.ipa) + '</div>' +
      '<div class="m-read">' + esc(w.read) + (w.hint ? ' · (' + esc(w.hint) + ')' : '') + '</div>' +
      '<div class="m-tags"><span class="badge" data-lv="' + w.lv + '">' + w.lv + '</span>' +
      (isKnown(w.id) ? '<span class="badge" data-lv="A1">✓ รู้แล้ว</span>' : '') +
      (st && st.w ? '<span class="badge" data-lv="B2">✗ พลาด ' + st.w + ' ครั้ง</span>' : '') + '</div>' +
      senses +
      (w.ph ? '<div class="m-note phrase"><b>วลี:</b> ' + esc(w.ph) + '</div>' : '') +
      (w.note ? '<div class="m-note"><b>จำให้แม่น:</b> ' + esc(w.note) + '</div>' : '') +
      '<div class="m-actions">' +
      '<button class="btn primary small" data-speak="' + w.id + '">🔊 ฟังเสียง</button>' +
      '<button class="btn ghost small" data-known="' + w.id + '">' + (isKnown(w.id) ? 'เอาออกจากคำที่รู้แล้ว' : 'ทำเครื่องหมายว่ารู้แล้ว') + '</button>' +
      '</div>'
    );

    var sp = $('#modalBody [data-speak]');
    if (sp) sp.addEventListener('click', function () { speak(w.w); });
    var kb = $('#modalBody [data-known]');
    if (kb) kb.addEventListener('click', function () {
      setKnown(w.id, !isKnown(w.id));
      openWord(w.id);
      if (activeView === 'browse') renderBrowse(true);
      if (activeView === 'stats') renderStats();
      renderHome();
    });
  }

  /* ================= theme + sound ================= */
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', store.theme);
    var b = $('#themeBtn');
    if (b) {
      b.textContent = store.theme === 'dim' ? '☀️' : '🌙';
      b.title = store.theme === 'dim' ? 'กลับโหมดสว่าง' : 'โหมดหรี่ตา';
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', store.theme === 'dim' ? '#1e2030' : '#eef0f7');
  }
  $('#themeBtn').addEventListener('click', function () {
    store.theme = store.theme === 'dim' ? 'light' : 'dim';
    persist();
    applyTheme();
  });

  function syncSound() {
    var b = $('#soundBtn');
    b.textContent = store.sound ? '🔊' : '🔇';
    b.classList.toggle('off', !store.sound);
  }
  $('#soundBtn').addEventListener('click', function () {
    store.sound = !store.sound;
    persist();
    syncSound();
    if (!store.sound && window.speechSynthesis) window.speechSynthesis.cancel();
  });

  /* ================= keyboard ================= */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('#modal').hidden) { closeModal(); return; }
    var tag = (e.target.tagName || '').toLowerCase();
    var typing = tag === 'input' || tag === 'textarea';

    if (activeView === 'cards' && !typing) {
      if (e.code === 'Space') { e.preventDefault(); flipCard(); return; }
      if (e.key === 'ArrowRight' || e.key === 'd') { e.preventDefault(); markCard(true); return; }
      if (e.key === 'ArrowLeft' || e.key === 'a') { e.preventDefault(); markCard(false); return; }
      if (e.key === 's' || e.key === 'S') { var w = fc.deck[fc.i]; if (w) speak(w.w); return; }
    }
    if (activeView === 'quiz' && !typing && !qz.answered) {
      if (e.key >= '1' && e.key <= '4') {
        var btn = $$('#qzOptions .option')[Number(e.key) - 1];
        if (btn) { e.preventDefault(); answerQuiz(btn.getAttribute('data-id')); }
      }
    }
  });

  /* ================= boot ================= */
  if (!VOCAB.length) {
    document.body.insertAdjacentHTML('afterbegin',
      '<p style="padding:20px;font-weight:700;color:#a83247">ไม่พบข้อมูลคำศัพท์ (assets/words.js) — รัน <code>python tools/gen_data.py</code> ก่อน</p>');
    return;
  }
  applyTheme();
  syncSound();
  ensureGoal();
  renderHome();
  go('home');
})();
