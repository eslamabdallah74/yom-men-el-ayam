/* يوم من الأيام — reader
   Chapters come from content/chapters.json. Nothing about a chapter's
   length or file names is written in this file. */
(function () {
  'use strict';

  var AR = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  function ar(n) { return String(n).replace(/[0-9]/g, function (d) { return AR[+d]; }); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var K_PROGRESS = 'ymd.progress.v1';
  var K_HINT = 'ymd.hint.v2';

  var store = {
    get: function (k, fb) {
      try { var v = localStorage.getItem(k); return v === null ? fb : JSON.parse(v); }
      catch (e) { return fb; }
    },
    set: function (k, v) {
      try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
    }
  };

  var manifest = { series: {}, chapters: [] };
  var progress = store.get(K_PROGRESS, {}) || {};
  var cur = null;          // { ch, page, total }
  var chromeTimer = 0;
  var swipedAt = 0;
  var zoom = 1;
  var noteTimer = 0;

  var $ = function (id) { return document.getElementById(id); };

  boot();

  function boot() {
    fetch('content/chapters.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('manifest ' + r.status); return r.json(); })
      .then(function (data) {
        manifest = data || manifest;
        if (!Array.isArray(manifest.chapters)) manifest.chapters = [];
        manifest.chapters.forEach(function (ch, i) { ch._index = i; });
      })
      .catch(function () {
        $('homeList').innerHTML = '<li class="empty">مش قادر أحمّل قايمة الفصول. حدّث الصفحة وجرّب تاني.</li>';
      })
      .then(function () {
        var s = manifest.series || {};
        document.title = s.title || 'يوم من الأيام';
        bind();
        route();
      });
  }

  /* ---------- routing ---------- */

  function route() {
    var raw = location.hash.replace(/^#\/?/, '');
    var m = raw.match(/^c\/([^/]+)(?:\/(\d+))?/);
    if (m) openReader(m[1], m[2] ? parseInt(m[2], 10) : null);
    else showHome();
  }

  function showHome() {
    cur = null;
    document.body.classList.remove('reading');
    $('reader').hidden = true;
    $('home').hidden = false;
    $('end').hidden = true;
    renderHome();
    window.scrollTo(0, 0);
  }

  /* ---------- data ---------- */

  function chapterById(id) {
    var list = manifest.chapters || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function nextChapter(ch) {
    var list = manifest.chapters || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === ch.id) return list[i + 1] || null;
    }
    return null;
  }

  function dirOf(ch) { return ch.dir || ch.id; }

  function pageUrl(ch, n) {
    var pad = ch.pad == null ? 2 : ch.pad;
    var num = String(n);
    while (num.length < pad) num = '0' + num;
    return 'content/' + dirOf(ch) + '/' + num + '.' + (ch.ext || 'jpg');
  }

  function thumbUrl(ch) {
    return 'content/' + dirOf(ch) + '/' + (ch.thumb || 'thumb.jpg');
  }

  function chapterLabel(ch) {
    return 'الفصل ' + ar(ch._index + 1) + (ch.title ? ' · ' + ch.title : '');
  }

  function pageCount(ch) {
    if (ch.pages) return Promise.resolve(ch.pages);
    if (ch._total) return Promise.resolve(ch._total);
    // No page count in the manifest: count the files until one is missing.
    var n = 1;
    function step() {
      return fetch(pageUrl(ch, n), { method: 'HEAD', cache: 'no-store' }).then(function (r) {
        if (r.ok) { n++; if (n > 400) return n - 1; return step(); }
        return n - 1;
      }, function () { return n - 1; });
    }
    return step().then(function (total) { ch._total = total; return total; });
  }

  function saveProgress(ch, page, total) {
    progress[ch.id] = { page: page, total: total, at: Date.now() };
    store.set(K_PROGRESS, progress);
  }

  function lastRead() {
    var best = null;
    (manifest.chapters || []).forEach(function (ch) {
      var p = progress[ch.id];
      if (!p || !p.page) return;
      if (!best || (p.at || 0) > (best.at || 0)) {
        best = { chapter: ch.id, page: p.page, at: p.at || 0 };
      }
    });
    return best;
  }

  /* ---------- home ---------- */

  function renderHome() {
    var s = manifest.series || {};
    $('seriesTitle').textContent = s.title || 'يوم من الأيام';
    $('seriesSub').textContent = s.subtitle || '';

    var chs = manifest.chapters || [];
    var list = $('homeList');
    list.innerHTML = '';

    var last = lastRead();
    var cont = $('continue');
    if (last) {
      var lastCh = chapterById(last.chapter);
      if (lastCh) {
        var total = lastCh.pages || (progress[last.chapter] && progress[last.chapter].total) || 0;
        var page = total ? Math.min(last.page, total) : last.page;
        cont.hidden = false;
        cont.innerHTML = '';
        var a = document.createElement('a');
        a.className = 'resume';
        a.href = '#/c/' + lastCh.id + '/' + page;
        a.innerHTML =
          '<span class="resume-label">كمّل من حيث وقفت</span>' +
          '<span class="resume-main">' + esc(chapterLabel(lastCh)) + ' · صفحة ' + ar(page) + '</span>';
        cont.appendChild(a);
      } else cont.hidden = true;
    } else cont.hidden = true;

    chs.forEach(function (ch) {
      var p = progress[ch.id];
      var total = ch.pages || (p && p.total) || 0;
      var planned = Math.max(total, ch.total || total);
      var page = p ? (total ? Math.min(p.page, total) : p.page) : 0;
      var pct = planned && page ? Math.round(page / planned * 100) : 0;

      var li = document.createElement('li');
      var link = document.createElement('a');
      link.className = 'chapter';
      link.href = '#/c/' + ch.id + '/' + (page || 1);

      var img = document.createElement('img');
      img.className = 'thumb';
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = thumbUrl(ch);
      img.onerror = function () { img.onerror = null; img.src = pageUrl(ch, 1); };

      var body = document.createElement('div');
      body.className = 'ch-body';
      body.innerHTML =
        '<div class="ch-kicker">الفصل ' + ar(ch._index + 1) + '</div>' +
        '<div class="ch-name">' + esc(ch.title || '') + '</div>' +
        '<div class="ch-meta">' +
          (total ? (planned > total ? ar(total) + ' من ' + ar(planned) + ' صفحة' : ar(total) + ' صفحة') : '') +
          (page ? (total ? ' · وقفت عند صفحة ' + ar(page) : 'وقفت عند صفحة ' + ar(page)) : '') +
        '</div>' +
        '<div class="ch-progress"><i style="width:' + pct + '%"></i></div>';

      link.appendChild(img);
      link.appendChild(body);
      li.appendChild(link);
      list.appendChild(li);
    });

    $('footNote').textContent = chs.length
      ? ar(chs.length) + ' فصل · صفحة واحدة في المرة · مكانك محفوظ على الجهاز ده'
      : '';
  }

  /* ---------- reader ---------- */

  function openReader(id, wanted) {
    var ch = chapterById(id);
    if (!ch) { location.replace('#/'); return; }

    $('home').hidden = true;
    $('reader').hidden = false;
    document.body.classList.add('reading');

    pageCount(ch).then(function (total) {
      if (!total) {
        $('pageError').hidden = false;
        $('chromeTitle').textContent = chapterLabel(ch);
        $('chromeCount').textContent = '';
        return;
      }
      var saved = progress[ch.id] && progress[ch.id].page;
      var start = wanted || saved || 1;
      start = Math.max(1, Math.min(start, total));
      cur = { ch: ch, page: start, total: total, planned: Math.max(total, ch.total || total) };
      $('chromeTitle').textContent = chapterLabel(ch);
      $('end').hidden = true;
      setPage(start, true);
      showHintOnce();
      showChrome();
    });
  }

  function setZoom(z, ax, ay) {
    var stage = $('stage');
    var img = $('page');
    z = Math.max(1, Math.min(3, z));
    var rect = stage.getBoundingClientRect();
    if (ax == null) { ax = rect.width / 2; ay = rect.height / 2; }
    var relX = (stage.scrollLeft + ax) / (stage.scrollWidth || 1);
    var relY = (stage.scrollTop + ay) / (stage.scrollHeight || 1);
    zoom = z;
    img.style.width = (zoom * 100) + '%';
    stage.classList.toggle('zoomed', zoom > 1.01);
    stage.scrollLeft = relX * stage.scrollWidth - ax;
    stage.scrollTop = relY * stage.scrollHeight - ay;
  }

  function resetZoom() {
    var stage = $('stage');
    zoom = 1;
    $('page').style.width = '100%';
    stage.classList.remove('zoomed');
    stage.scrollTop = 0;
    stage.scrollLeft = 0;
  }

  function setPage(n, first) {
    if (!cur) return;
    if (n < 1) n = 1;
    if (n > cur.total) { pastEnd(); return; }
    cur.page = n;

    var img = $('page');
    var url = pageUrl(cur.ch, n);
    img.classList.add('loading');
    img.onload = function () {
      img.classList.remove('loading');
      $('pageError').hidden = true;
    };
    img.onerror = function () {
      img.classList.remove('loading');
      $('pageError').hidden = false;
    };
    img.alt = 'صفحة ' + ar(n) + ' من ' + ar(cur.planned);
    resetZoom();
    img.src = url;

    $('chromeCount').textContent = ar(n) + ' من ' + ar(cur.planned);
    $('barFill').style.width = (n / cur.planned * 100) + '%';
    $('end').hidden = true;

    saveProgress(cur.ch, n, cur.total);
    try { history.replaceState(null, '', '#/c/' + cur.ch.id + '/' + n); } catch (e) {}

    preload(n + 1);
    preload(n - 1);
    preload(n + 2);
    if (n >= cur.total - 1) {
      var nxt = nextChapter(cur.ch);
      if (nxt) { var probe = new Image(); probe.src = pageUrl(nxt, 1); }
    }
    if (!first) showChrome();
  }

  function preload(n) {
    if (!cur || n < 1 || n > cur.total) return;
    var im = new Image();
    im.src = pageUrl(cur.ch, n);
  }

  function goNext() {
    if (!cur) return;
    if (cur.page >= cur.total) { pastEnd(); return; }
    setPage(cur.page + 1);
  }

  function goPrev() {
    if (!cur) return;
    if (cur.page <= 1) { showChrome(); return; }
    setPage(cur.page - 1);
  }

  function pastEnd() {
    if (!cur) return;
    if (cur.planned > cur.total) { showNote(); return; }
    if (cur.ch && cur.ch.endCard === false) { showChrome(); return; }
    showEnd();
  }

  function showNote() {
    var note = $('note');
    note.textContent = 'الباقي لسه مش مرسوم';
    note.hidden = false;
    note.classList.remove('hide');
    clearTimeout(noteTimer);
    noteTimer = setTimeout(function () {
      note.classList.add('hide');
      noteTimer = setTimeout(function () { note.hidden = true; }, 300);
    }, 2200);
  }

  function showEnd() {
    if (!cur) return;
    $('endTitle').textContent = chapterLabel(cur.ch);
    var nxt = nextChapter(cur.ch);
    var btn = $('endNext');
    if (nxt) {
      btn.hidden = false;
      btn.textContent = 'الفصل اللي بعده: ' + (nxt.title || '');
      btn.setAttribute('href', '#/c/' + nxt.id + '/1');
    } else {
      btn.hidden = true;
    }
    $('end').hidden = false;
    hideChrome();
  }

  function showChrome() {
    var top = $('chromeTop');
    top.classList.remove('hidden');
    clearTimeout(chromeTimer);
    chromeTimer = setTimeout(hideChrome, 4000);
  }

  function hideChrome() {
    $('chromeTop').classList.add('hidden');
    clearTimeout(chromeTimer);
  }

  function showHintOnce() {
    if (store.get(K_HINT, false)) return;
    $('hint').hidden = false;
    hideChrome();
  }

  /* ---------- events ---------- */

  function bind() {
    window.addEventListener('hashchange', route);

    $('edgeNext').addEventListener('click', function (e) { e.stopPropagation(); goNext(); });
    $('edgePrev').addEventListener('click', function (e) { e.stopPropagation(); goPrev(); });
    $('retry').addEventListener('click', function () { if (cur) setPage(cur.page); });
    $('hintOk').addEventListener('click', function () {
      store.set(K_HINT, true);
      $('hint').hidden = true;
      showChrome();
    });

    document.addEventListener('keydown', function (e) {
      if (!cur || $('reader').hidden) return;
      var k = e.key;
      if (k === 'ArrowLeft' || k === 'ArrowDown' || k === ' ' || k === 'PageDown' || k === 'Enter') {
        e.preventDefault(); goNext();
      } else if (k === 'ArrowRight' || k === 'ArrowUp' || k === 'PageUp') {
        e.preventDefault(); goPrev();
      } else if (k === 'Home') {
        e.preventDefault(); setPage(1);
      } else if (k === 'End') {
        e.preventDefault();
        if (cur.ch && cur.ch.endCard === false) { setPage(cur.total); } else { showEnd(); }
      } else if (k === 'Escape') {
        location.hash = '#/';
      }
    });

    var stage = $('stage');
    var lastTap = 0, tapX = 0, tapY = 0, tapTimer = 0, swallowClick = false;
    var startX = 0, startY = 0, tracking = false;
    var pinch = null;

    stage.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      tracking = true; startX = e.clientX; startY = e.clientY;
    });

    stage.addEventListener('pointerup', function (e) {
      if (!tracking) return;
      tracking = false;
      if (zoom > 1.01) return;
      var dx = e.clientX - startX, dy = e.clientY - startY;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        swallowClick = true;
        swipedAt = Date.now();
        if (dx > 0) goNext(); else goPrev();
      }
    });

    stage.addEventListener('pointercancel', function () { tracking = false; });

    stage.addEventListener('click', function (e) {
      if (swallowClick) { swallowClick = false; return; }
      if (Date.now() - swipedAt < 400) return;
      var rect = stage.getBoundingClientRect();
      var x = e.clientX - rect.left, y = e.clientY - rect.top;
      var now = Date.now();
      if (now - lastTap < 300 && Math.abs(x - tapX) < 45 && Math.abs(y - tapY) < 45) {
        clearTimeout(tapTimer);
        lastTap = 0;
        if (zoom > 1.01) resetZoom(); else setZoom(2.2, x, y);
        return;
      }
      lastTap = now; tapX = x; tapY = y;
      clearTimeout(tapTimer);
      tapTimer = setTimeout(function () {
        if (zoom > 1.01) return;
        if (x < rect.width * 0.42) goNext();
        else if (x > rect.width * 0.58) goPrev();
        else if ($('chromeTop').classList.contains('hidden')) showChrome();
        else hideChrome();
      }, 240);
    });

    stage.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) {
        clearTimeout(tapTimer);
        lastTap = 0;
        pinch = { d: touchDist(e.touches), z: zoom };
      }
    }, { passive: true });

    stage.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2 && pinch) {
        e.preventDefault();
        var mid = touchMid(e.touches, stage);
        setZoom(pinch.z * touchDist(e.touches) / pinch.d, mid.x, mid.y);
      }
    }, { passive: false });

    stage.addEventListener('touchend', function (e) {
      if (pinch && e.touches.length < 2) {
        pinch = null;
        if (zoom < 1.06) resetZoom();
      }
    }, { passive: true });
  }

  function touchDist(t) {
    var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY;
    return Math.sqrt(dx * dx + dy * dy) || 1;
  }

  function touchMid(t, el) {
    var r = el.getBoundingClientRect();
    return {
      x: (t[0].clientX + t[1].clientX) / 2 - r.left,
      y: (t[0].clientY + t[1].clientY) / 2 - r.top
    };
  }
})();
