(function () {
  'use strict';
  // Ask before deleting.
  document.querySelectorAll('form[data-confirm]').forEach(function (f) {
    f.addEventListener('submit', function (e) { if (!window.confirm(f.getAttribute('data-confirm'))) e.preventDefault(); });
  });

  // Character counters next to SEO fields.
  function counters() {
    document.querySelectorAll('[data-count]').forEach(function (c) {
      var el = document.getElementById(c.getAttribute('data-count'));
      if (!el) return;
      var min = +c.getAttribute('data-min'), max = +c.getAttribute('data-max');
      var upd = function () {
        var n = el.value.length;
        c.textContent = n + ' / ' + max;
        c.className = 'counter ' + (n >= min && n <= max ? 'ok' : 'no');
      };
      el.addEventListener('input', upd); upd();
    });
  }
  counters();

  // Shrink big photos in the browser before upload, so pages load fast and storage stays free.
  function shrink(file, maxSide) {
    return new Promise(function (resolve) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || !window.createImageBitmap) return resolve(file);
      createImageBitmap(file).then(function (bmp) {
        var scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
        if (scale === 1 && file.size < 400 * 1024) return resolve(file);
        var c = document.createElement('canvas');
        c.width = Math.round(bmp.width * scale);
        c.height = Math.round(bmp.height * scale);
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        c.toBlob(function (blob) {
          if (!blob) return resolve(file);
          resolve(new File([blob], file.name.replace(/\.\w+$/, '') + '.webp', { type: 'image/webp' }));
        }, 'image/webp', 0.84);
      }).catch(function () { resolve(file); });
    });
  }

  document.querySelectorAll('input[type=file]').forEach(function (inp) {
    inp.addEventListener('change', function () {
      var file = inp.files[0];
      if (!file) return;
      shrink(file, +(inp.getAttribute('data-resize') || 1600)).then(function (small) {
        if (small !== file && window.DataTransfer) {
          var dt = new DataTransfer();
          dt.items.add(small);
          inp.files = dt.files;
        }
        var up = inp.closest('.upload');
        var box = up && up.querySelector('.upload-preview');
        if (!box) return;
        box.innerHTML = '';
        var img = document.createElement('img');
        img.src = URL.createObjectURL(small);
        img.alt = '';
        box.appendChild(img);
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      });
    });
  });

  var form = document.getElementById('editor');
  if (!form || !document.getElementById('questions')) return;

  // ---------- Questions: add, remove, move ----------
  var list = document.getElementById('questions');
  var tpl = document.getElementById('q-tpl');
  var counter = list.children.length;
  function renumber() {
    Array.prototype.forEach.call(list.children, function (row, i) { row.querySelector('.q-num').textContent = 'Q' + (i + 1); });
    document.getElementById('q-count').textContent = '(' + list.children.length + ')';
    seo();
  }
  document.getElementById('add-q').addEventListener('click', function () {
    var html = tpl.innerHTML.replace(/__i__/g, 'n' + (counter++));
    var wrap = document.createElement('div');
    wrap.innerHTML = html.trim();
    var row = wrap.firstChild;
    list.appendChild(row);
    renumber();
    row.querySelector('.q-text').focus();
  });
  list.addEventListener('click', function (e) {
    var b = e.target.closest('[data-q]');
    if (!b) return;
    var row = b.closest('.q-row');
    var a = b.getAttribute('data-q');
    if (a === 'remove') { if (list.children.length > 1) row.remove(); else row.querySelectorAll('input').forEach(function (i) { i.value = ''; }); }
    if (a === 'up' && row.previousElementSibling) list.insertBefore(row, row.previousElementSibling);
    if (a === 'down' && row.nextElementSibling) list.insertBefore(row.nextElementSibling, row);
    renumber();
  });

  // Show result rows for the chosen number of options.
  var oc = document.getElementById('f-optcount');
  oc.addEventListener('change', function () {
    var n = +oc.value;
    document.querySelectorAll('[data-letter-row]').forEach(function (r) { r.hidden = +r.getAttribute('data-letter-row') >= n; });
  });

  // ---------- Live Google preview + SEO checker ----------
  var $ = function (id) { return document.getElementById(id); };
  var site = form.getAttribute('data-site');
  var siteName = form.getAttribute('data-sitename');
  function slugify(s) { return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
  function words(s) { return (s.trim().match(/\S+/g) || []).length; }
  function seo() {
    var title = $('f-seotitle').value.trim() || $('f-title').value.trim();
    var desc = $('f-seodesc').value.trim();
    var slug = $('f-slug').value.trim() || slugify($('f-title').value);
    var intro = $('f-intro').value;
    $('gp-name').textContent = siteName;
    $('gp-url').textContent = site.replace(/^https?:\/\//, '') + ' › quiz › ' + slug;
    $('gp-title').textContent = (title || 'Your quiz title') + ' · ' + siteName;
    $('gp-desc').textContent = desc || intro.trim().slice(0, 155) || 'Write a Google description so this part says exactly what you want.';

    var hasCover = !!form.querySelector('.upload-preview img');
    var imgs = 0, alts = 0;
    if (hasCover) { imgs++; if ($('f-alt').value.trim()) alts++; }
    document.querySelectorAll('.result-row:not([hidden])').forEach(function (r) {
      if (r.querySelector('.upload-preview img')) { imgs++; if (r.querySelector('.alt-input').value.trim()) alts++; }
    });
    var qs = Array.prototype.filter.call(list.querySelectorAll('.q-text'), function (i) { return i.value.trim(); }).length;
    var checks = [
      [title.length >= 30 && title.length <= 60, 'Google title is 30 to 60 characters (now ' + title.length + ')'],
      [desc.length >= 110 && desc.length <= 160, 'Google description is 110 to 160 characters (now ' + desc.length + ')'],
      [words(intro) >= 80, 'Intro text has at least 80 words (now ' + words(intro) + ')'],
      [hasCover, 'Has a cover image'],
      [imgs === alts, 'Every image has alt text (' + alts + ' of ' + imgs + ')'],
      [slug.length <= 60 && (slug.match(/-/g) || []).length >= 2, 'Page link is short and has words in it'],
      [qs >= 5, 'Has at least 5 questions (now ' + qs + ')']
    ];
    var ul = $('seo-list');
    ul.innerHTML = '';
    var ok = 0;
    checks.forEach(function (c) {
      var li = document.createElement('li');
      li.className = c[0] ? 'ok' : 'no';
      li.textContent = c[1];
      ul.appendChild(li);
      if (c[0]) ok++;
    });
    var score = Math.round(ok / checks.length * 100);
    var b = $('seo-score');
    b.textContent = score + '%';
    b.className = 'badge ' + (score >= 85 ? 'b-green' : score >= 55 ? 'b-amber' : 'b-red');
  }
  form.addEventListener('input', seo);
  form.addEventListener('change', function () { setTimeout(seo, 50); });
  renumber();
})();
