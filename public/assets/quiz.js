(function () {
  'use strict';
  var Q = window.QUIZ;
  if (!Q) return;
  var LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
  var app = document.getElementById('app');
  var key = 'qz:' + Q.slug;

  function $(sel, root) { return (root || app).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || app).querySelectorAll(sel)); }
  function bind(name) { return $('[data-bind="' + name + '"]'); }

  function load(k, fallback) {
    try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } }

  function visitorId() {
    var id = load('qz:vid', null);
    if (!id) {
      id = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(12)), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
      save('qz:vid', id);
    }
    return id;
  }

  function post(url, body) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); });
  }

  var state = load(key, null) || { answers: [], step: -1 };
  var pollTimer = null;
  var tickTimer = null;

  function persist() { save(key, state); }

  function show(name) {
    $$('[data-screen]').forEach(function (s) { s.hidden = s.getAttribute('data-screen') !== name; });
    document.body.classList.toggle('is-dark', name === 'wait');
    window.scrollTo(0, 0);
    if (name !== 'wait') stopWait();
  }

  // ---------- Questions ----------
  function renderQuestion() {
    var i = state.step;
    var q = Q.questions[i];
    if (!q) return finish();
    bind('count').textContent = (i + 1) + ' / ' + Q.questions.length;
    bind('progress').style.width = (i / Q.questions.length * 100) + '%';
    bind('question').textContent = q.q;
    var box = bind('answers');
    box.innerHTML = '';
    box.classList.toggle('answers-list', q.options.some(function (o) { return o.length > 60; }) || q.options.length > 4);
    q.options.forEach(function (opt, idx) {
      if (!opt) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'answer' + (state.answers[i] === idx ? ' picked' : '');
      var l = document.createElement('span');
      l.className = 'answer-letter';
      l.textContent = LETTERS[idx];
      var t = document.createElement('span');
      t.className = 'answer-text';
      t.textContent = opt;
      b.appendChild(l);
      b.appendChild(t);
      b.addEventListener('click', function () { pick(idx, b); });
      box.appendChild(b);
    });
    show('question');
  }

  var picking = false;
  function pick(idx, btn) {
    if (picking) return;
    picking = true;
    state.answers[state.step] = idx;
    $$('.answer').forEach(function (b) { b.classList.remove('picked'); });
    btn.classList.add('picked');
    setTimeout(function () {
      picking = false;
      state.step += 1;
      persist();
      if (state.step >= Q.questions.length) finish(); else renderQuestion();
    }, 320);
  }

  function computeResult() {
    var counts = {};
    state.answers.forEach(function (idx) {
      var L = LETTERS[idx];
      counts[L] = (counts[L] || 0) + 1;
    });
    var available = LETTERS.filter(function (L) { return Q.results[L]; });
    var best = 0, top = [];
    available.forEach(function (L) {
      var c = counts[L] || 0;
      if (c > best) { best = c; top = [L]; } else if (c === best && c > 0) { top.push(L); }
    });
    var letter = top[0] || available[0];
    if (top.length > 1 && Q.tiebreak && Q.tiebreak !== 'first' && Q.results[Q.tiebreak]) letter = Q.tiebreak;
    return { letter: letter, count: counts[letter] || 0 };
  }

  function finish() {
    var r = computeResult();
    state.result = r.letter;
    state.resultCount = r.count;
    state.finishedAt = Date.now();
    state.unlocked = false;
    state.refCode = state.refCode || null;
    persist();
    if (Q.refNeeded > 0 && !state.refCode) {
      post(Q.api.ref, { action: 'create', quiz: Q.slug, visitor: visitorId() }).then(function (res) {
        if (res && res.code) { state.refCode = res.code; persist(); }
      }).catch(function () {});
    }
    startWait();
  }

  // ---------- Waiting ----------
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function startWait() {
    show('wait');
    tick();
    tickTimer = setInterval(tick, 1000);
    if (Q.refNeeded > 0) { pollRefs(); pollTimer = setInterval(pollRefs, 6000); }
  }
  function stopWait() {
    clearInterval(tickTimer); clearInterval(pollTimer);
    tickTimer = pollTimer = null;
  }

  function tick() {
    var left = state.finishedAt + Q.timerMinutes * 60000 - Date.now();
    if (left <= 0) return unlock();
    var s = Math.floor(left / 1000);
    bind('countdown').textContent = Math.floor(s / 3600) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
  }

  function pollRefs() {
    if (!state.refCode) return;
    fetch(Q.api.ref + '?code=' + encodeURIComponent(state.refCode), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        var n = Math.min(res.count || 0, Q.refNeeded);
        bind('refcount').textContent = n + ' / ' + Q.refNeeded;
        bind('refbar').style.width = (n / Q.refNeeded * 100) + '%';
        if (n >= Q.refNeeded) unlock();
      }).catch(function () {});
  }

  function shareLink(withRef) {
    return Q.shareUrl + (withRef && state.refCode ? '?r=' + encodeURIComponent(state.refCode) : '');
  }

  function share(url, text, note) {
    if (navigator.share) {
      navigator.share({ title: Q.title, text: text, url: url }).catch(function () {});
      return;
    }
    var done = function () { if (note) note.textContent = 'Link copied. Paste it in your group chat.'; };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { window.prompt('Copy this link', url); });
    else window.prompt('Copy this link', url);
  }

  function unlock() {
    state.unlocked = true;
    persist();
    showResult();
  }

  // ---------- Result ----------
  function showResult() {
    var r = Q.results[state.result];
    if (!r) { show('intro'); return; }
    bind('rname').textContent = r.name;
    bind('rdesc').textContent = r.desc;
    var img = bind('rimg');
    img.innerHTML = '';
    if (r.image) {
      var el = document.createElement('img');
      el.src = r.image; el.alt = r.alt;
      img.appendChild(el);
    }
    bind('rstat').textContent = 'you picked ' + state.result + ' on ' + state.resultCount + ' of ' + Q.questions.length + ' cards';
    show('result');
  }

  // ---------- Events ----------
  app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-action]');
    if (!t) return;
    var a = t.getAttribute('data-action');
    if (a === 'start') { state = { answers: [], step: 0, refCode: state.refCode || null }; persist(); renderQuestion(); }
    if (a === 'back') { if (state.step > 0) { state.step -= 1; persist(); renderQuestion(); } else show('intro'); }
    if (a === 'share-ref') share(shareLink(true), 'who are you in ' + Q.title.replace(/\?$/, '') + '? take it and help me unlock mine', bind('refnote'));
    if (a === 'share') {
      var r = Q.results[state.result];
      share(shareLink(false), 'I got ' + (r ? r.name : 'mine') + '. who are you?', null);
    }
    // 'Skip the time' and 'Get the password' only open your link in a new tab.
    // They never reveal the result: only the password, the timer or the friend referrals do.
    if (a === 'retake') { state = { answers: [], step: 0, refCode: state.refCode || null }; persist(); renderQuestion(); }
  });

  var form = $('[data-action="code"]');
  if (form) {
    var boxes = $$('input', form);
    boxes.forEach(function (input, i) {
      input.addEventListener('input', function () {
        input.value = input.value.replace(/\D/g, '').slice(-1);
        if (input.value && boxes[i + 1]) boxes[i + 1].focus();
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Backspace' && !input.value && boxes[i - 1]) boxes[i - 1].focus();
      });
      input.addEventListener('paste', function (e) {
        var txt = (e.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '').slice(0, 4);
        if (txt.length) {
          e.preventDefault();
          txt.split('').forEach(function (c, j) { if (boxes[j]) boxes[j].value = c; });
          (boxes[txt.length] || boxes[3]).focus();
        }
      });
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var code = boxes.map(function (b) { return b.value; }).join('');
      var err = bind('codeerror');
      err.textContent = '';
      post(Q.api.unlock, { quiz: Q.slug, code: code }).then(function (res) {
        if (res.ok) unlock();
        else { err.textContent = res.error || 'Wrong password. Try again.'; boxes.forEach(function (b) { b.value = ''; }); boxes[0].focus(); }
      }).catch(function () { err.textContent = 'Could not check the password. Try again.'; });
    });
  }

  // ---------- Start ----------
  var params = new URLSearchParams(location.search);
  var ref = params.get('r');
  if (ref) {
    post(Q.api.ref, { action: 'visit', code: ref, visitor: visitorId() }).catch(function () {});
    history.replaceState(null, '', location.pathname);
  }

  if (state.unlocked && state.result) showResult();
  else if (state.finishedAt && state.result) startWait();
  else if (state.step >= 0 && state.step < Q.questions.length && state.answers.length) renderQuestion();
  else show('intro');
})();
