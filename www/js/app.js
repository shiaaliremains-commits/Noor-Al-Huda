(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const store = {
    get: (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function normAr(s) {
    return (s || '')
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  // ===== VFX Ripple =====
  document.addEventListener('pointerdown', e => {
    const target = e.target.closest('.tile, .btn, .icon-btn, .list-item');
    if (!target || !settings.anim) return;
    const rect = target.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const span = document.createElement('span');
    span.className = 'ripple';
    span.style.width = span.style.height = size + 'px';
    span.style.left = (e.clientX - rect.left - size / 2) + 'px';
    span.style.top = (e.clientY - rect.top - size / 2) + 'px';
    target.appendChild(span);
    setTimeout(() => span.remove(), 560);
  });

  // ===== Settings & State =====
  let settings = store.get('nur_settings', {
    theme: 'dark', accent: '#087F5B', font: "'Cairo', sans-serif", size: 20,
    anim: true, sfx: true, sfxVol: 0.75, remMorning: '06:30', remEvening: '17:30'
  });
  let favs = store.get('nur_favs', { items: [], collections: ['أدعيتي اليومية', 'أعمال الجمعة'] });
  let historyLog = store.get('nur_history', []);

  // ===== Sound FX Engine (صامت تلقائياً أثناء التلاوة والصوتيات) =====
  let audioCtx = null;
  function isMediaPlaying() {
    const q = $('quran-audio'), a = $('ap-audio'), p = $('practice-audio'), d = $('dua-tts-audio'), d2 = $('dua-tts-audio-buf');
    return (q && !q.paused) || (a && !a.paused) || (p && !p.paused) || (d && !d.paused) || (d2 && !d2.paused);
  }
  function getCtx() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }
  const SFX = {
    play(type) {
      if (!settings.sfx || settings.sfxVol <= 0 || isMediaPlaying()) return;
      try {
        const ctx = getCtx(), now = ctx.currentTime, v = settings.sfxVol;
        const tone = (freq1, freq2, dur, wave, gainPeak, delay = 0) => {
          const osc = ctx.createOscillator(), g = ctx.createGain();
          osc.type = wave;
          osc.frequency.setValueAtTime(freq1, now + delay);
          osc.frequency.exponentialRampToValueAtTime(freq2, now + delay + dur);
          g.gain.setValueAtTime(0.0001, now + delay);
          g.gain.linearRampToValueAtTime(gainPeak * v, now + delay + 0.008);
          g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
          osc.connect(g); g.connect(ctx.destination);
          osc.start(now + delay); osc.stop(now + delay + dur + 0.02);
        };
        if (type === 'agate') { tone(520, 175, 0.055, 'triangle', 0.22); tone(1280, 620, 0.025, 'sine', 0.08); }
        else if (type === 'pearl') { tone(980, 420, 0.04, 'sine', 0.16); tone(1920, 920, 0.02, 'triangle', 0.05); }
        else if (type === 'soft') { tone(310, 180, 0.065, 'sine', 0.13); }
        else if (type === 'round') {
          tone(523.25, 523.25, 0.35, 'triangle', 0.16, 0);
          tone(659.25, 659.25, 0.38, 'sine', 0.14, 0.08);
          tone(783.99, 783.99, 0.5, 'sine', 0.16, 0.16);
        } else if (type === 'nav') { tone(380, 480, 0.045, 'sine', 0.05); }
        else if (type === 'ui') { tone(620, 480, 0.03, 'sine', 0.05); }
      } catch {}
    }
  };

  // ===== IndexedDB =====
  const DB_NAME = 'NurAdiahDB', DB_VER = 2;
  let idb = null;
  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('duas')) db.createObjectStore('duas', { keyPath: 'id' });
      };
      req.onsuccess = e => { idb = e.target.result; resolve(idb); };
      req.onerror = () => reject(req.error);
    });
  }
  function dbGetAllDuas() {
    return new Promise((resolve, reject) => {
      const tx = idb.transaction('duas', 'readonly');
      const req = tx.objectStore('duas').getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }
  function dbPutManyDuas(items) {
    return new Promise((resolve, reject) => {
      const tx = idb.transaction('duas', 'readwrite');
      const os = tx.objectStore('duas');
      items.forEach(it => os.put(it));
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }
  function dbDeleteDua(id) {
    return new Promise(resolve => {
      const tx = idb.transaction('duas', 'readwrite');
      tx.objectStore('duas').delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  // ===== App State =====
  let allDuas = [], filteredDuas = [];
  let currentFilter = 'الكل', currentSection = 'all', renderLimit = 30;
  let activeDua = null, surahs = [];
  let currentSurahAyahs = [], currentSurahAudio = [], audioIdx = 0;

  // أيقونات مخصصة وفريدة لكل قسم
  const SECTIONS = [
    { id: 'duas', label: 'الأدعية', icon: '<path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/><path d="M10 8h6M10 12h4"/>' },
    { id: 'quran', label: 'القرآن الكريم', nav: 'quran', icon: '<path d="M2 4h6a4 4 0 014 4v12a3 3 0 00-3-3H2z"/><path d="M22 4h-6a4 4 0 00-4 4v12a3 3 0 013-3h7z"/>' },
    { id: 'tasbih', label: 'السبحة الإلكترونية', nav: 'tasbih', icon: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="4" r="1.4" fill="currentColor"/><circle cx="20" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="20" r="1.4" fill="currentColor"/><circle cx="4" cy="12" r="1.4" fill="currentColor"/>' },
    { id: 'audio', label: 'الأدعية الصوتية', nav: 'audio', icon: '<path d="M3 18v-6a9 9 0 0118 0v6"/><path d="M21 19a2 2 0 01-2 2h-1a2 2 0 01-2-2v-3a2 2 0 012-2h3zM3 19a2 2 0 002 2h1a2 2 0 002-2v-3a2 2 0 00-2-2H3z"/>' },
    { id: 'academy', label: 'تعليم القرآن الكريم', nav: 'academy', icon: '<path d="M22 10l-10-5L2 10l10 5 10-5z"/><path d="M6 12v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5"/>' },
    { id: 'ahlulbayt', label: 'أدعية أهل البيت', icon: '<path d="M12 2l2.8 6.4L22 9.3l-5.2 4.8L18.2 21 12 17.3 5.8 21l1.4-6.9L2 9.3l7.2-.9L12 2z"/>' },
    { id: 'ziyarat', label: 'الزيارات', icon: '<path d="M4 21V9a8 8 0 0116 0v12"/><path d="M9 21v-6a3 3 0 016 0v6M2 21h20"/>' },
    { id: 'munajat', label: 'المناجيات', icon: '<path d="M21 12.79A9 9 0 1111.21 3a7 7 0 009.79 9.79z"/><circle cx="17" cy="7" r="1" fill="currentColor"/>' },
    { id: 'morning', label: 'أذكار الصباح', icon: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>' },
    { id: 'evening', label: 'أذكار المساء', icon: '<path d="M12 3a6 6 0 009 9 9 9 0 11-9-9z"/><path d="M19 3v4M21 5h-4"/>' },
    { id: 'days', label: 'أعمال الأيام', icon: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01"/>' },
    { id: 'months', label: 'أعمال الشهور', icon: '<path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2z"/>' },
    { id: 'mustajab', label: 'الأدعية المستجابة', icon: '<path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 000-7.78z"/>' },
    { id: 'istighfar', label: 'الاستغفار', icon: '<path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8"/><path d="M3 3v5h5"/>' },
    { id: 'salawat', label: 'الصلوات', icon: '<path d="M12 3c2 3 6 4 6 8a6 6 0 11-12 0c0-4 4-5 6-8z"/><path d="M12 11v6"/>' },
    { id: 'favs', label: 'المفضلة', nav: 'more', more: 'favs', icon: '<path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z"/>' },
    { id: 'history', label: 'سجل القراءة', nav: 'more', more: 'history', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>' },
    { id: 'calendar', label: 'المناسبات الإسلامية', nav: 'more', more: 'calendar', icon: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 11h18"/>' }
  ];

  const DAILY_VERSES = [
    { text: 'أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ', ref: 'سورة الرعد: 28' },
    { text: 'وَقَالَ رَبُّكُمُ ادْعُونِي أَسْتَجِبْ لَكُمْ', ref: 'سورة غافر: 60' },
    { text: 'فَإِنَّ مَعَ الْعُسْرِ يُسْرًا ۝ إِنَّ مَعَ الْعُسْرِ يُسْرًا', ref: 'سورة الشرح: 5-6' },
    { text: 'وَإِذَا سَأَلَكَ عِبَادِي عَنِّي فَإِنِّي قَرِيبٌ', ref: 'سورة البقرة: 186' },
    { text: 'فَاذْكُرُونِي أَذْكُرْكُمْ وَاشْكُرُوا لِي وَلَا تَكْفُرُونِ', ref: 'سورة البقرة: 152' },
    { text: 'وَمَنْ يَتَّقِ اللَّهَ يَجْعَلْ لَهُ مَخْرَجًا', ref: 'سورة الطلاق: 2' },
    { text: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً', ref: 'سورة البقرة: 201' }
  ];

  const CATEGORIES = [
    'الكل', 'دعاء الفرج', 'دعاء الرزق', 'دعاء الحفظ', 'دعاء الخوف', 'دعاء الحزن',
    'دعاء التوبة', 'دعاء المغفرة', 'دعاء الشفاء', 'دعاء النجاح', 'دعاء الامتحانات',
    'دعاء السفر', 'دعاء قضاء الحوائج', 'دعاء تفريج الهموم', 'دعاء الحماية من الحسد',
    'دعاء الحماية من العين', 'دعاء بعد الصلاة', 'دعاء شهر رمضان', 'دعاء للوالدين',
    'أذكار الصباح', 'أذكار المساء', 'الصلوات على محمد وآل محمد'
  ];

  const OCCASIONS = [
    { date: '1 محرم', title: 'رأس السنة الهجرية', note: 'مطلع العام الهجري والدعاء بالخير والثبات.' },
    { date: '10 محرم', title: 'يوم عاشوراء', note: 'زيارة عاشوراء وإحياء ذكرى الإمام الحسين عليه السلام.' },
    { date: '20 صفر', title: 'أربعين الإمام الحسين (ع)', note: 'زيارة الأربعين المأثورة.' },
    { date: '17 ربيع الأول', title: 'المولد النبوي ومولد الإمام الصادق (ع)', note: 'تُستحب الصلاة على محمد وآل محمد.' },
    { date: '1 رجب', title: 'بداية شهر رجب الأصب', note: 'شهر الاستغفار والأدعية المأثورة.' },
    { date: '15 شعبان', title: 'مولد الإمام المهدي (عج)', note: 'قراءة دعاء الفرج وإحياء ليلة النصف من شعبان.' },
    { date: '1 رمضان', title: 'شهر رمضان المبارك', note: 'شهر القرآن وليالي القدر (19 و21 و23).' },
    { date: '9 ذو الحجة', title: 'يوم عرفة', note: 'دعاء الإمام الحسين عليه السلام في يوم عرفة.' },
    { date: '18 ذو الحجة', title: 'عيد الغدير الأغر', note: 'زيارة أمير المؤمنين عليه السلام وأعمال يوم الغدير.' }
  ];

  function applySettings() {
    const isLight = settings.theme === 'light';
    document.body.classList.toggle('light-theme', isLight);
    document.body.classList.toggle('no-anim', !settings.anim);
    document.documentElement.style.setProperty('--emerald', settings.accent);
    document.documentElement.style.setProperty('--font-main', settings.font);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isLight ? '#F6F1E5' : '#080D0C');
    const btnTheme = $('btn-theme');
    if (btnTheme) {
      btnTheme.innerHTML = isLight
        ? '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1111.21 3a7 7 0 009.79 9.79z"/></svg>'
        : '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l1.41-1.41M19.07 4.93l1.41-1.41"/></svg>';
      btnTheme.title = isLight ? 'التحويل إلى الوضع الليلي' : 'التحويل إلى الوضع الصباحي';
    }
    $('btn-mode-dark')?.classList.toggle('active', !isLight);
    $('btn-mode-light')?.classList.toggle('active', isLight);
    if ($('set-font')) $('set-font').value = settings.font;
    if ($('set-vol')) $('set-vol').value = Math.round(settings.sfxVol * 100);
    if ($('set-vol-val')) $('set-vol-val').textContent = Math.round(settings.sfxVol * 100);
    if ($('btn-toggle-sfx')) $('btn-toggle-sfx').textContent = 'المؤثرات الصوتية: ' + (settings.sfx ? 'تشغيل' : 'إيقاف');
    if ($('btn-toggle-anim')) $('btn-toggle-anim').textContent = 'الأنيميشن: ' + (settings.anim ? 'تشغيل' : 'إيقاف');
    if ($('rem-morning')) $('rem-morning').value = settings.remMorning || '06:30';
    if ($('rem-evening')) $('rem-evening').value = settings.remEvening || '17:30';
  }

  function navigate(pageId) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    $('page-' + pageId)?.classList.add('active');
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.nav === pageId));
    window.scrollTo({ top: 0, behavior: settings.anim ? 'smooth' : 'auto' });
    SFX.play('nav');
    if (pageId === 'quran' && !surahs.length) loadSurahList();
    if (pageId === 'academy') renderAcademy();
    if (pageId === 'audio') renderPlaylist();
    if (pageId === 'more') renderMore(currentMoreTab);
    if (pageId === 'settings') updateDBInfo();
  }

  function initHome() {
    const now = new Date();
    try {
      $('hijri-date').textContent = new Intl.DateTimeFormat('ar-IQ-u-ca-islamic', { day: 'numeric', month: 'long', year: 'numeric' }).format(now) + ' هـ';
    } catch { $('hijri-date').textContent = 'التقويم الهجري'; }
    $('greg-date').textContent = new Intl.DateTimeFormat('ar-IQ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);

    const v = DAILY_VERSES[Math.floor(now.getTime() / 86400000) % DAILY_VERSES.length];
    $('daily-verse-text').textContent = v.text;
    $('daily-verse-ref').textContent = v.ref;

    const grid = $('home-grid');
    grid.innerHTML = '';
    SECTIONS.forEach((s, i) => {
      const btn = document.createElement('button');
      btn.className = 'tile';
      btn.style.animationDelay = `${Math.min(i * 32, 360)}ms`;
      btn.innerHTML = `<div class="tile-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${s.icon}</svg></div><span>${s.label}</span>`;
      btn.onclick = () => {
        if (s.nav === 'more') { currentMoreTab = s.more; navigate('more'); }
        else if (s.nav) navigate(s.nav);
        else openSection(s.id, s.label);
      };
      grid.appendChild(btn);
    });
  }

  function refreshDailyDua() {
    if (!allDuas.length) return;
    const pick = allDuas[Math.floor(Date.now() / 86400000) % allDuas.length];
    $('daily-dua-title').textContent = pick.title;
    $('daily-dua-snippet').textContent = pick.text.slice(0, 125) + (pick.text.length > 125 ? '...' : '');
    $('daily-dua-card').onclick = () => openDuaModal(pick);
    $('db-count-badge').textContent = `${allDuas.length} نص موثق`;
    updateDBInfo();
  }

  function updateDBInfo() {
    const el = $('settings-db-info');
    if (el) el.textContent = `إجمالي النصوص الموثقة المحفوظة محلياً (بدون تكرار): ${allDuas.length}`;
  }

  // ===== مكتبة الأدعية (تم إصلاح فلتر 'الكل') =====
  function openSection(secId, title) {
    currentSection = secId;
    currentFilter = 'الكل';
    $('duas-page-title').textContent = title || 'مكتبة الأدعية';
    navigate('duas');
    renderDuaChips();
    applyDuaFilters();
  }

  function renderDuaChips() {
    const wrap = $('dua-chips');
    wrap.innerHTML = '';
    CATEGORIES.forEach(cat => {
      const b = document.createElement('button');
      b.className = 'chip' + (currentFilter === cat ? ' active' : '');
      b.textContent = cat;
      b.onclick = () => {
        currentFilter = cat;
        currentSection = 'all';
        SFX.play('ui');
        renderDuaChips();
        applyDuaFilters();
      };
      wrap.appendChild(b);
    });
  }

  function applyDuaFilters() {
    const q = normAr($('dua-search').value);
    renderLimit = 30;
    filteredDuas = allDuas.filter(d => {
      if (currentSection !== 'all' && currentSection !== 'duas') {
        if (d.section !== currentSection) {
          if (currentSection === 'ziyarat' && d.category === 'الزيارات') {}
          else if (currentSection === 'munajat' && d.category === 'المناجيات') {}
          else if (currentSection === 'days' && normAr(d.category + d.title).includes('يوم')) {}
          else if (currentSection === 'months' && normAr(d.category + d.title + d.source).includes('رمضان')) {}
          else return false;
        }
      }
      if (currentFilter !== 'الكل' && d.category !== currentFilter) return false;
      if (q && !normAr(`${d.title} ${d.text} ${d.source} ${d.attribution} ${d.category}`).includes(q)) return false;
      return true;
    });
    renderDuaList();
  }

  function renderDuaList() {
    const list = $('dua-list');
    list.innerHTML = '';
    $('duas-summary').textContent = `عرض ${Math.min(renderLimit, filteredDuas.length)} من أصل ${filteredDuas.length} نص موثق`;
    if (!filteredDuas.length) {
      list.innerHTML = `<div class="card" style="text-align:center;color:var(--muted);line-height:1.8">
        لا توجد نصوص ضمن هذا التصنيف حالياً.<br>
        يمكنك الضغط على <b style="color:var(--gold)">جلب أدعية قرآنية</b> بالأعلى أو استيراد ملف أدعية موثق (JSON) من الإعدادات لتوسعة المكتبة إلى 5000+ نص بدون تكرار.
      </div>`;
    } else {
      filteredDuas.slice(0, renderLimit).forEach((d, i) => {
        const el = document.createElement('div');
        el.className = 'list-item';
        el.innerHTML = `<div style="flex:1;min-width:0"><h4>${d.title}</h4><p>${d.attribution} · ${d.category}</p></div><div class="badge-num">${i + 1}</div>`;
        el.onclick = () => openDuaModal(d);
        list.appendChild(el);
      });
    }
    $('btn-load-more').style.display = filteredDuas.length > renderLimit ? 'inline-flex' : 'none';
    const last = store.get('nur_last_dua', null);
    $('btn-show-last-dua').style.display = last ? 'inline-flex' : 'none';
  }

  // جلب آيات دعائية موثقة حرفياً من AlQuran Cloud API
  async function expandQuranDuas() {
    toast('جارٍ جلب آيات الأدعية الموثقة من القرآن الكريم...');
    try {
      const queries = ['ربنا', 'ربي اني', 'رب اغفر', 'رب هب', 'رب اجعل'];
      const seen = new Set(allDuas.map(d => normAr(d.text)));
      const newItems = [];
      for (const kw of queries) {
        const res = await fetch(`https://api.alquran.cloud/v1/search/${encodeURIComponent(kw)}/all/quran-uthmani`);
        if (!res.ok) continue;
        const json = await res.json();
        const matches = json?.data?.matches || [];
        for (const m of matches) {
          const text = (m.text || '').trim();
          const k = normAr(text);
          if (k.length < 10 || seen.has(k)) continue;
          seen.add(k);
          newItems.push({
            id: `qapi_${m.surah?.number}_${m.numberInSurah}`,
            title: `دعاء قرآني — ${m.surah?.name || ''} (${m.numberInSurah})`,
            text,
            source: `القرآن الكريم - ${m.surah?.name || ''}: ${m.numberInSurah} (AlQuran Cloud)`,
            attribution: 'القرآن الكريم',
            category: kw.includes('اغفر') ? 'دعاء المغفرة' : kw.includes('هب') ? 'دعاء قضاء الحوائج' : 'دعاء الفرج',
            section: 'duas',
            license: 'نص القرآن الكريم'
          });
        }
      }
      if (newItems.length) {
        await dbPutManyDuas(newItems);
        allDuas = await dbGetAllDuas();
        refreshDailyDua();
        applyDuaFilters();
        toast(`✓ تمت إضافة ${newItems.length} آية دعائية موثقة بدون تكرار!`);
      } else {
        toast('جميع آيات البحث موجودة مسبقاً في المكتبة.');
      }
    } catch {
      toast('تعذر الاتصال لجلب الآيات. تحقق من الإنترنت.');
    }
  }

  function openDuaModal(d) {
    activeDua = d;
    $('m-title').textContent = d.title;
    $('m-meta').textContent = `${d.attribution} · المصدر: ${d.source} · التصنيف: ${d.category}` + (d.license ? ` · ${d.license}` : '');
    $('m-text').textContent = d.text;
    $('m-fav').textContent = favs.items.some(f => f.id === d.id) ? 'في المفضلة ✓' : 'إضافة للمفضلة';
    $('dua-modal').classList.add('open');
    SFX.play('ui');
    store.set('nur_last_dua', d.id);
    historyLog = [{ id: d.id, title: d.title, type: 'دعاء', time: new Date().toLocaleString('ar-IQ') }, ...historyLog.filter(h => h.id !== d.id)].slice(0, 50);
    store.set('nur_history', historyLog);
  }

  function initSearch() {
    $('dua-search').addEventListener('input', applyDuaFilters);
    $('global-search').addEventListener('input', () => {
      const q = normAr($('global-search').value);
      const out = $('global-search-results');
      out.innerHTML = '';
      if (q.length < 2) return;
      const matches = allDuas.filter(d => normAr(`${d.title} ${d.text} ${d.attribution} ${d.category}`).includes(q)).slice(0, 6);
      matches.forEach(d => {
        const el = document.createElement('div');
        el.className = 'list-item';
        el.innerHTML = `<div><h4>${d.title}</h4><p>${d.category} · ${d.source}</p></div>`;
        el.onclick = () => openDuaModal(d);
        out.appendChild(el);
      });
    });
  }

  // ===== 1) السبحة الإلكترونية المصلّحة بالكامل =====
  const DHIKRS = [
    'سبحان الله', 'الحمد لله', 'الله أكبر', 'أستغفر الله ربي وأتوب إليه',
    'اللهم صل على محمد وآل محمد', 'لا إله إلا الله', 'لا حول ولا قوة إلا بالله',
    'سبحان الله والحمد لله ولا إله إلا الله والله أكبر'
  ];
  const BEAD_THEMES = [
    { name: 'الزمرد الأخضر', mid: '#087F5B', edge: '#032018', glow: 'rgba(8,127,91,0.65)' },
    { name: 'العقيق الأحمر', mid: '#b91c1c', edge: '#3f0707', glow: 'rgba(185,28,28,0.6)' },
    { name: 'الفيروز', mid: '#0ea5e9', edge: '#082f49', glow: 'rgba(14,165,233,0.6)' },
    { name: 'اللؤلؤ', mid: '#f1ede3', edge: '#7d786c', glow: 'rgba(245,241,232,0.55)' },
    { name: 'الكهرمان', mid: '#d97706', edge: '#451a03', glow: 'rgba(217,119,6,0.6)' },
    { name: 'العقيق الأسود', mid: '#4b5563', edge: '#030712', glow: 'rgba(156,163,175,0.48)' },
    { name: 'الذهبي', mid: '#D4AF37', edge: '#5c4609', glow: 'rgba(212,175,55,0.7)' },
    { name: 'البنفسجي المضيء', mid: '#8b5cf6', edge: '#2e1065', glow: 'rgba(139,92,246,0.62)' }
  ];
  const ZAHRA_STEPS = [
    { text: 'الله أكبر', goal: 34 },
    { text: 'الحمد لله', goal: 33 },
    { text: 'سبحان الله', goal: 33 }
  ];

  let tasbih = store.get('nur_tasbih', {
    count: 0, goal: 33, rounds: 0, dhikr: 'سبحان الله', themeIdx: 0,
    soundType: 'agate', vibe: true, total: 0, zahra: false, zahraStep: 0,
    pendingReset: false, daily: {}
  });
  // إصلاح أي تعارض قديم بين الإجمالي ومجموع الأيام
  if (typeof tasbih.rounds !== 'number') tasbih.rounds = 0;
  if (!tasbih.soundType) tasbih.soundType = tasbih.sound === false ? 'off' : 'agate';
  const sumDaily = () => Object.values(tasbih.daily || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  if (tasbih.total < sumDaily()) tasbih.total = sumDaily();

  function spawnRoundVFX() {
    if (!settings.anim) return;
    const stage = $('tasbih-stage');
    stage.classList.remove('round-done');
    void stage.offsetWidth;
    stage.classList.add('round-done');
    for (let i = 0; i < 16; i++) {
      const p = document.createElement('span');
      p.className = 'vfx-particle';
      const angle = (i / 16) * Math.PI * 2;
      const dist = 85 + Math.random() * 65;
      p.style.left = '50%'; p.style.top = '48%';
      p.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      p.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
      stage.appendChild(p);
      setTimeout(() => p.remove(), 780);
    }
  }

  function renderBeads() {
    const layer = $('beads-layer');
    layer.innerHTML = '';
    const count = 33, r = 128;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
      const cx = 150 + Math.cos(angle) * r;
      const cy = 150 + Math.sin(angle) * r;
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      c.setAttribute('cx', cx.toFixed(1));
      c.setAttribute('cy', cy.toFixed(1));
      c.setAttribute('r', i === 0 ? '10.6' : '8.2');
      c.setAttribute('fill', 'url(#beadGrad)');
      c.setAttribute('stroke', i === 0 ? '#f4d87a' : 'rgba(255,255,255,0.22)');
      c.setAttribute('stroke-width', i === 0 ? '1.8' : '0.7');
      layer.appendChild(c);
    }
  }

  function updateTasbihUI() {
    const th = BEAD_THEMES[tasbih.themeIdx] || BEAD_THEMES[0];
    $('beadColorMid').setAttribute('stop-color', th.mid);
    $('beadColorEdge').setAttribute('stop-color', th.edge);
    $('tasbih-stage').style.setProperty('--tasbih-glow', th.glow);

    const goal = tasbih.zahra ? ZAHRA_STEPS[tasbih.zahraStep].goal : tasbih.goal;
    $('tasbih-dhikr-label').textContent = tasbih.zahra ? ZAHRA_STEPS[tasbih.zahraStep].text : tasbih.dhikr;
    $('tasbih-count').textContent = tasbih.count;
    $('tasbih-goal-label').textContent = tasbih.pendingReset
      ? 'اكتملت الجولة ✓ اضغط لبدء جولة جديدة'
      : (tasbih.zahra ? `المرحلة ${tasbih.zahraStep + 1}/3 · الهدف: ${goal}` : `الهدف: ${goal}`);
    $('tasbih-hint').textContent = tasbih.pendingReset
      ? 'اضغط لبدء الجولة التالية تلقائياً'
      : 'اضغط في أي مكان داخل الدائرة للتسبيح';

    const pills = $('zahra-pills');
    pills.classList.toggle('show', !!tasbih.zahra);
    if (tasbih.zahra) {
      pills.innerHTML = ZAHRA_STEPS.map((st, idx) =>
        `<span class="zahra-pill ${idx === tasbih.zahraStep ? 'active' : idx < tasbih.zahraStep ? 'done' : ''}">${st.text} (${st.goal})</span>`
      ).join('');
    }

    const circ = 640.88;
    const pct = Math.min(1, tasbih.count / Math.max(1, goal));
    $('tasbih-progress').setAttribute('stroke-dashoffset', (circ * (1 - pct)).toFixed(2));
    $('beads-layer').style.transform = `rotate(${((tasbih.total % 33) * (360 / 33)).toFixed(2)}deg)`;

    $('tasbih-sound-type').value = tasbih.soundType;
    $('btn-tasbih-vibe').textContent = 'الاهتزاز: ' + (tasbih.vibe ? 'تشغيل' : 'إيقاف');
    $('btn-zahra-mode').classList.toggle('btn-gold', tasbih.zahra);

    const todayKey = new Date().toISOString().slice(0, 10);
    $('stat-rounds').textContent = tasbih.rounds;
    $('stat-today').textContent = tasbih.daily[todayKey] || 0;
    $('stat-total').textContent = tasbih.total;

    const chart = $('tasbih-chart');
    chart.innerHTML = '';
    let weekSum = 0, vals = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const k = d.toISOString().slice(0, 10);
      const v = tasbih.daily[k] || 0;
      weekSum += v;
      vals.push({ label: d.getDate() + '/' + (d.getMonth() + 1), v });
    }
    $('stat-week').textContent = weekSum;
    const maxV = Math.max(1, ...vals.map(x => x.v));
    vals.forEach(x => {
      const col = document.createElement('div');
      col.className = 'bar-col';
      col.innerHTML = `<div class="bar-fill" style="height:${Math.round((x.v / maxV) * 56)}px"></div><small>${x.label}</small>`;
      chart.appendChild(col);
    });
    store.set('nur_tasbih', tasbih);
  }

  function handleTasbihTap() {
    const goal = tasbih.zahra ? ZAHRA_STEPS[tasbih.zahraStep].goal : tasbih.goal;
    if (tasbih.pendingReset) {
      tasbih.pendingReset = false;
      if (tasbih.zahra) {
        if (tasbih.zahraStep < 2) tasbih.zahraStep++;
        else tasbih.zahraStep = 0;
      }
      tasbih.count = 0;
    }

    tasbih.count++;
    tasbih.total++;
    const tk = new Date().toISOString().slice(0, 10);
    tasbih.daily[tk] = (tasbih.daily[tk] || 0) + 1;

    const stage = $('tasbih-stage'), cnt = $('tasbih-count');
    stage.classList.add('glow');
    cnt.classList.add('bump');
    setTimeout(() => { stage.classList.remove('glow'); cnt.classList.remove('bump'); }, 110);

    const newGoal = tasbih.zahra ? ZAHRA_STEPS[tasbih.zahraStep].goal : tasbih.goal;
    if (tasbih.count >= newGoal) {
      tasbih.pendingReset = true;
      if (!tasbih.zahra || tasbih.zahraStep === 2) tasbih.rounds++;
      spawnRoundVFX();
      if (tasbih.soundType !== 'off') SFX.play('round');
      if (tasbih.vibe && navigator.vibrate) navigator.vibrate([25, 45, 35]);
      toast(tasbih.zahra
        ? (tasbih.zahraStep < 2 ? `✓ أتممت ${ZAHRA_STEPS[tasbih.zahraStep].text} — اضغط للتالي` : '✓ تقبل الله — أتممت تسبيح السيدة الزهراء عليها السلام!')
        : `✓ اكتملت الجولة (${tasbih.rounds}) — اضغط لبدء جولة جديدة`);
    } else {
      if (tasbih.soundType !== 'off') SFX.play(tasbih.soundType);
      if (tasbih.vibe && navigator.vibrate) navigator.vibrate(18);
    }
    updateTasbihUI();
  }

  function initTasbih() {
    renderBeads();
    const sel = $('dhikr-select');
    DHIKRS.forEach(d => { const o = document.createElement('option'); o.value = d; o.textContent = d; sel.appendChild(o); });
    sel.value = DHIKRS.includes(tasbih.dhikr) ? tasbih.dhikr : DHIKRS[0];
    sel.onchange = () => { tasbih.zahra = false; tasbih.pendingReset = false; tasbih.dhikr = sel.value; updateTasbihUI(); };
    $('custom-dhikr').oninput = e => {
      if (e.target.value.trim()) { tasbih.zahra = false; tasbih.pendingReset = false; tasbih.dhikr = e.target.value.trim(); updateTasbihUI(); }
    };
    $('goal-input').value = tasbih.goal;
    $('goal-input').onchange = e => { tasbih.goal = Math.max(1, Number(e.target.value) || 33); tasbih.pendingReset = false; updateTasbihUI(); };
    $('tasbih-sound-type').onchange = e => { tasbih.soundType = e.target.value; updateTasbihUI(); if (tasbih.soundType !== 'off') SFX.play(tasbih.soundType); };

    const sw = $('bead-swatches');
    BEAD_THEMES.forEach((th, idx) => {
      const b = document.createElement('button');
      b.className = 'swatch' + (tasbih.themeIdx === idx ? ' active' : '');
      b.style.background = `radial-gradient(circle at 30% 30%, ${th.mid}, ${th.edge})`;
      b.title = th.name;
      b.onclick = () => {
        tasbih.themeIdx = idx;
        sw.querySelectorAll('.swatch').forEach((s, i) => s.classList.toggle('active', i === idx));
        updateTasbihUI();
      };
      sw.appendChild(b);
    });

    let _tx = 0, _ty = 0, _tmoved = false;
    $('tasbih-stage').addEventListener('pointerdown', e => { _tx = e.clientX; _ty = e.clientY; _tmoved = false; });
    $('tasbih-stage').addEventListener('pointermove', e => { if (Math.hypot(e.clientX - _tx, e.clientY - _ty) > 12) _tmoved = true; });
    $('tasbih-stage').addEventListener('pointerup', () => { if (!_tmoved) handleTasbihTap(); });
    $('btn-tasbih-undo').onclick = () => {
      if (tasbih.count > 0) {
        tasbih.count--;
        tasbih.pendingReset = false;
        tasbih.total = Math.max(0, tasbih.total - 1);
        const tk = new Date().toISOString().slice(0, 10);
        if ((tasbih.daily[tk] || 0) > 0) tasbih.daily[tk]--;
        updateTasbihUI();
      }
    };
    $('btn-tasbih-reset').onclick = () => {
      tasbih.count = 0; tasbih.zahraStep = 0; tasbih.pendingReset = false;
      updateTasbihUI(); toast('تم تصفير الجولة مع حفظ الإجمالي والجولات');
    };
    $('btn-tasbih-vibe').onclick = () => { tasbih.vibe = !tasbih.vibe; updateTasbihUI(); };
    $('btn-zahra-mode').onclick = () => {
      tasbih.zahra = !tasbih.zahra;
      tasbih.zahraStep = 0; tasbih.count = 0; tasbih.pendingReset = false;
      toast(tasbih.zahra ? 'تم تفعيل وضع تسبيح السيدة الزهراء (ع)' : 'العودة للوضع الحر');
      updateTasbihUI();
    };
    updateTasbihUI();
  }

  // ===== 3) مشغل الأدعية الصوتية (مع Media Session للخلفية + الحفظ دون إنترنت) =====
  let playlist = store.get('nur_playlist', [
    { id: 'pl_fatiha', title: 'سورة الفاتحة (تلاوة كاملة)', reciter: 'مشاري العفاسي · AlQuran Cloud', url: 'https://cdn.islamic.network/quran/audio-surah/128/ar.alafasy/1.mp3', source: 'AlQuran Cloud / Islamic Network' },
    { id: 'pl_ikhlas', title: 'سورة الإخلاص', reciter: 'مشاري العفاسي · AlQuran Cloud', url: 'https://cdn.islamic.network/quran/audio-surah/128/ar.alafasy/112.mp3', source: 'AlQuran Cloud / Islamic Network' },
    { id: 'pl_falaq', title: 'سورة الفلق', reciter: 'مشاري العفاسي · AlQuran Cloud', url: 'https://cdn.islamic.network/quran/audio-surah/128/ar.alafasy/113.mp3', source: 'AlQuran Cloud / Islamic Network' },
    { id: 'pl_nas', title: 'سورة الناس', reciter: 'مشاري العفاسي · AlQuran Cloud', url: 'https://cdn.islamic.network/quran/audio-surah/128/ar.alafasy/114.mp3', source: 'AlQuran Cloud / Islamic Network' },
    { id: 'pl_mulk', title: 'سورة الملك', reciter: 'عبد الباسط عبد الصمد · AlQuran Cloud', url: 'https://cdn.islamic.network/quran/audio-surah/128/ar.abdulbasitmurattal/67.mp3', source: 'AlQuran Cloud / Islamic Network' }
  ]);
  let apPositions = store.get('nur_ap_pos', {});
  let activeTrack = null;
  let apRepeat = false;

  function renderPlaylist() {
    const box = $('ap-playlist');
    box.innerHTML = '';
    playlist.forEach((tr, i) => {
      const el = document.createElement('div');
      el.className = 'list-item';
      el.innerHTML = `<div style="flex:1;min-width:0"><h4>${tr.title}</h4><p>${tr.reciter}</p></div>
        <div style="display:flex;gap:6px">
          <button class="btn btn-sm btn-gold">▶</button>
          ${tr.custom ? `<button class="btn btn-sm" data-del="${i}">حذف</button>` : ''}
        </div>`;
      el.onclick = e => {
        if (e.target.dataset.del !== undefined) {
          playlist.splice(Number(e.target.dataset.del), 1);
          store.set('nur_playlist', playlist);
          renderPlaylist();
          return;
        }
        loadAndPlayTrack(tr);
      };
      box.appendChild(el);
    });
  }

  function loadAndPlayTrack(tr) {
    const audio = $('ap-audio');
    activeTrack = tr;
    $('ap-title').textContent = tr.title;
    $('ap-meta').textContent = `${tr.reciter} · ${tr.source || ''}`;
    $('mp-title').textContent = tr.title;
    $('mp-sub').textContent = tr.reciter;
    $('mini-player').classList.add('show');
    if ($('quran-audio')) $('quran-audio').pause();
    audio.src = tr.url;
    audio.playbackRate = Number($('ap-speed').value) || 1;
    audio.currentTime = 0;
    audio.onloadedmetadata = () => {
      const saved = apPositions[tr.id] || 0;
      if (saved > 2 && saved < audio.duration - 2) audio.currentTime = saved;
      $('ap-dur').textContent = fmtTime(audio.duration);
    };
    audio.play().catch(() => toast('تعذر تشغيل الصوت. تحقق من الاتصال أو الرابط.'));
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({ title: tr.title, artist: tr.reciter, album: 'نور الأدعية' });
        navigator.mediaSession.setActionHandler('play', () => audio.play());
        navigator.mediaSession.setActionHandler('pause', () => audio.pause());
        navigator.mediaSession.setActionHandler('seekbackward', () => { audio.currentTime = Math.max(0, audio.currentTime - 15); });
        navigator.mediaSession.setActionHandler('seekforward', () => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 15); });
      } catch {}
    }
  }

  function initAudioPlayer() {
    const audio = $('ap-audio');
    audio.addEventListener('play', () => { $('ap-play').textContent = '⏸'; $('mp-toggle').textContent = '⏸'; });
    audio.addEventListener('pause', () => { $('ap-play').textContent = '▶'; $('mp-toggle').textContent = '▶'; });
    audio.addEventListener('timeupdate', () => {
      if (!audio.duration) return;
      $('ap-seek').value = (audio.currentTime / audio.duration) * 100;
      $('ap-cur').textContent = fmtTime(audio.currentTime);
      $('ap-dur').textContent = fmtTime(audio.duration);
      if (activeTrack && Math.floor(audio.currentTime) % 3 === 0) {
        apPositions[activeTrack.id] = audio.currentTime;
        store.set('nur_ap_pos', apPositions);
      }
    });
    audio.addEventListener('ended', () => {
      if (apRepeat) { audio.currentTime = 0; audio.play(); }
      else if (activeTrack) { apPositions[activeTrack.id] = 0; store.set('nur_ap_pos', apPositions); }
    });
    $('ap-play').onclick = () => {
      if (!activeTrack) { loadAndPlayTrack(playlist[0]); return; }
      audio.paused ? audio.play() : audio.pause();
    };
    $('mp-toggle').onclick = () => audio.paused ? audio.play() : audio.pause();
    $('mp-open').onclick = () => navigate('audio');
    $('mp-close').onclick = () => { audio.pause(); $('mini-player').classList.remove('show'); };
    $('ap-seek').oninput = e => { if (audio.duration) audio.currentTime = (Number(e.target.value) / 100) * audio.duration; };
    $('ap-back15').onclick = () => { audio.currentTime = Math.max(0, audio.currentTime - 15); };
    $('ap-fwd15').onclick = () => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 15); };
    $('ap-speed').onchange = e => { audio.playbackRate = Number(e.target.value) || 1; };
    $('ap-repeat').onclick = () => { apRepeat = !apRepeat; $('ap-repeat').textContent = 'تكرار: ' + (apRepeat ? 'نعم' : 'لا'); };
    $('ap-cache').onclick = async () => {
      if (!activeTrack || activeTrack.url.startsWith('blob:')) return toast('الملف المحلي محفوظ على جهازك بالفعل.');
      try {
        const cache = await caches.open('nur-al-adiah-v2');
        await cache.add(activeTrack.url);
        toast('✓ تم حفظ المقطع للاستماع دون إنترنت');
      } catch { toast('الخادم لا يسمح بالتخزين المباشر دون إنترنت.'); }
    };
    $('ap-add-url-btn').onclick = () => {
      const title = $('ap-add-title').value.trim(), reciter = $('ap-add-reciter').value.trim() || 'تسجيل صوتي', url = $('ap-add-url').value.trim();
      if (!title || !url) return toast('أدخل عنوان المقطع ورابط MP3');
      playlist.unshift({ id: 'cu_' + Date.now(), title, reciter, url, source: 'رابط خارجي مضاف', custom: true });
      store.set('nur_playlist', playlist.filter(p => !p.url.startsWith('blob:')));
      $('ap-add-title').value = ''; $('ap-add-reciter').value = ''; $('ap-add-url').value = '';
      renderPlaylist(); toast('✓ تمت إضافة المقطع للمشغل');
    };
    $('ap-add-file-btn').onclick = () => $('ap-add-file').click();
    $('ap-add-file').onchange = e => {
      const f = e.target.files[0]; if (!f) return;
      const tr = { id: 'loc_' + Date.now(), title: $('ap-add-title').value.trim() || f.name, reciter: $('ap-add-reciter').value.trim() || 'ملف من الجهاز', url: URL.createObjectURL(f), source: 'تخزين الجهاز المحلي', custom: true };
      playlist.unshift(tr); renderPlaylist(); loadAndPlayTrack(tr);
    };
  }

  // ===== 4) أكاديمية تعليم القرآن الكريم =====
  const LETTERS = [
    ['أ','ألف','الجوف/الحلق','أَحَد'],['ب','باء','الشفتان','بِسْمِ'],['ت','تاء','طرف اللسان','تَوْبَة'],
    ['ث','ثاء','طرف اللسان مع أطراف الثنايا','ثُمَّ'],['ج','جيم','وسط اللسان','جَنَّة'],['ح','حاء','وسط الحلق','حَمْد'],
    ['خ','خاء','أدنى الحلق','خَيْر'],['د','دال','طرف اللسان','دِين'],['ذ','ذال','طرف اللسان مع الثنايا','ذِكْر'],
    ['ر','راء','طرف اللسان','رَحِيم'],['ز','زاي','طرف اللسان','زَكَاة'],['س','سين','طرف اللسان','سَلَام'],
    ['ش','شين','وسط اللسان','شَمْس'],['ص','صاد','طرف اللسان (إطباق)','صَلَاة'],['ض','ضاد','حافة اللسان','ضَلَال'],
    ['ط','طاء','طرف اللسان (إطباق)','طَيِّب'],['ظ','ظاء','طرف اللسان مع الثنايا','ظُلْم'],['ع','عين','وسط الحلق','عَلِيم'],
    ['غ','غين','أدنى الحلق','غَفُور'],['ف','فاء','باطن الشفة السفلى','فَلَق'],['ق','قاف','أقصى اللسان','قُرْآن'],
    ['ك','كاف','أقصى اللسان','كَرِيم'],['ل','لام','حافة اللسان','لَطِيف'],['م','ميم','الشفتان','مَلِك'],
    ['ن','نون','طرف اللسان + الخيشوم','نُور'],['هـ','هاء','أقصى الحلق','هُدًى'],['و','واو','الشفتان/الجوف','وَكِيل'],
    ['ي','ياء','وسط اللسان/الجوف','يَوْم']
  ];
  const HARAKAT = [
    { name: 'الفتحة (ـَ)', desc: 'صوت مفتوح قصير فوق الحرف.', ex: 'كَ ـ تَ ـ بَ ← كَتَبَ' },
    { name: 'الكسرة (ـِ)', desc: 'صوت مكسور قصير تحت الحرف.', ex: 'بِ ـ سْ ـ مِ ← بِسْمِ' },
    { name: 'الضمة (ـُ)', desc: 'صوت مضموم قصير فوق الحرف.', ex: 'قُ ـ لْ ← قُلْ' },
    { name: 'التنوين (ـً ـٍ ـٌ)', desc: 'نون ساكنة زائدة تلفظ آخر الاسم ولا تكتب.', ex: 'رَحِيمٌ · هُدًى · خَيْرٍ' },
    { name: 'السكون (ـْ)', desc: 'خلو الحرف من الحركة ووقوف الصوت عليه.', ex: 'مِنْ · أَنْ · الْحَمْدُ' },
    { name: 'الشدة (ـّ)', desc: 'حرفان متماثلان: الأول ساكن والثاني متحرك.', ex: 'رَبِّ · إِيَّاكَ · الصِّرَاطَ' },
    { name: 'المدود (ا و ي)', desc: 'إطالة الصوت بحرف المد بمقدار حركتين أو أكثر.', ex: 'قَالَ · نُورٌ · الرَّحِيمِ' }
  ];
  const QURAN_WORDS = [
    ['بِسْمِ','بِـ + سْـ + مِ'],['الْحَمْدُ','الْـ + حَـ + مْـ + دُ'],['لِلَّهِ','لِـ + لَّـ + هِ'],
    ['رَبِّ','رَ + بِّ'],['الْعَالَمِينَ','الْـ + عَا + لَـ + مِيـ + نَ'],['الرَّحْمَٰنِ','الـ + رَّ + حْـ + مَا + نِ'],
    ['الرَّحِيمِ','الـ + رَّ + حِيـ + مِ'],['مَالِكِ','مَا + لِـ + كِ'],['يَوْمِ','يَـ + وْ + مِ'],
    ['الدِّينِ','الـ + دِّيـ + نِ'],['إِيَّاكَ','إِ + يَّا + كَ'],['نَعْبُدُ','نَـ + عْـ + بُـ + دُ'],
    ['نَسْتَعِينُ','نَـ + سْـ + تَـ + عِيـ + نُ'],['اهْدِنَا','اهْـ + دِ + نَا'],['الصِّرَاطَ','الـ + صِّـ + رَا + طَ']
  ];
  const MAKHARIJ = [
    { name: 'الجوف', letters: 'حروف المد الثلاثة (ا و ي)', desc: 'الفراغ داخل الحلق والفم.' },
    { name: 'الحلق', letters: 'ء هـ · ع ح · غ خ', desc: 'ثلاثة مخارج: أقصى ووسط وأدنى الحلق.' },
    { name: 'اللسان', letters: '18 حرفاً', desc: 'أقصى اللسان، وسطه، حافته، وطرفه.' },
    { name: 'الشفتان', letters: 'ف ب م و', desc: 'تخرج منها الحروف الشفوية.' },
    { name: 'الخيشوم', letters: 'الغنة (في النون والميم)', desc: 'صوت يخرج من أعلى الأنف.' }
  ];
  const TAJWEED = [
    { name: 'الإظهار الحلقي', desc: 'نطق النون الساكنة والتنوين بوضوح عند حروف: ء هـ ع ح غ خ.', ex: 'مِنْ خَوْفٍ · عَلِيمٌ حَكِيمٌ' },
    { name: 'الإدغام', desc: 'إدخال النون الساكنة في حروف (يرملون): بغنة في (ينمو)، وبغير غنة في (ل ر).', ex: 'مِنْ رَبِّهِمْ · مَنْ يَقُولُ' },
    { name: 'الإقلاب', desc: 'قلب النون الساكنة أو التنوين ميماً مخفاة بغنة عند حرف الباء.', ex: 'مِنْ بَعْدِ · سَمِيعٌ بَصِيرٌ' },
    { name: 'الإخفاء الحقيقي', desc: 'حالة بين الإظهار والإدغام مع بقاء الغنة عند باقي الحروف الـ 15.', ex: 'مِنْ قَبْلُ · كُنْتُمْ' },
    { name: 'القلقلة', desc: 'اضطراب الصوت عند النطق بالحرف الساكن من حروف (قطب جد).', ex: 'قُلْ هُوَ اللَّهُ أَحَدٌ' },
    { name: 'المد الطبيعي والفرعي', desc: 'الطبيعي حركتان، والفرعي يزيد بسبب الهمز أو السكون (4 إلى 6 حركات).', ex: 'وَلَا الضَّالِّينَ · السَّمَاءِ' }
  ];

  let acTab = 'letters';
  let acLearned = store.get('nur_ac_learned', []);
  let practiceState = { surah: 1, reciter: 'ar.alafasy', repeat: 3, ayahs: [], audio: [], idx: 0, repLeft: 3 };

  function updateAcProgress() {
    const pct = Math.round((acLearned.length / LETTERS.length) * 100);
    $('ac-progress-label').textContent = `${acLearned.length}/${LETTERS.length} حرف (${pct}%)`;
    $('ac-progress-fill').style.width = pct + '%';
  }
  function speakAr(text) {
    if ('speechSynthesis' in window && !isMediaPlaying()) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ar-SA'; u.rate = 0.8;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } else toast(text);
  }

  function renderAcademy() {
    updateAcProgress();
    document.querySelectorAll('#ac-tabs .chip').forEach(c => c.classList.toggle('active', c.dataset.ac === acTab));
    const box = $('ac-content');
    if (acTab === 'letters') {
      box.innerHTML = `<div class="card" style="margin-bottom:10px;font-size:12.5px;color:var(--muted)">اضغط على أي حرف لسماع نطقه ومعرفة مخرجه ومثاله، ولتعليمه كمكتسب في تقدمك.</div><div class="letters-grid" id="ac-letters-grid"></div><div id="ac-letter-detail" class="card" style="margin-top:10px;display:none"></div>`;
      const g = $('ac-letters-grid');
      LETTERS.forEach(([ch, name, makhraj, ex]) => {
        const done = acLearned.includes(ch);
        const b = document.createElement('button');
        b.className = 'letter-tile' + (done ? ' learned' : '');
        b.innerHTML = `<b>${ch}</b><small>${name}</small>`;
        b.onclick = () => {
          speakAr(name);
          const det = $('ac-letter-detail');
          det.style.display = 'block';
          det.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center">
            <div><h3 style="margin:0;color:var(--gold);font-family:var(--font-quran);font-size:32px">${ch} — ${name}</h3>
            <p style="margin:4px 0;font-size:13px">المخرج: <b style="color:var(--gold)">${makhraj}</b> · مثال قرآني: <b style="font-family:var(--font-quran);font-size:20px">${ex}</b></p></div>
            <button class="btn btn-sm ${acLearned.includes(ch) ? 'btn-emerald' : 'btn-gold'}" id="btn-mark-l">${acLearned.includes(ch) ? 'تم تعلّمه ✓' : 'تحديد كمتعلّم'}</button>
          </div>`;
          $('btn-mark-l').onclick = () => {
            if (!acLearned.includes(ch)) acLearned.push(ch);
            else acLearned = acLearned.filter(x => x !== ch);
            store.set('nur_ac_learned', acLearned);
            renderAcademy();
          };
        };
        g.appendChild(b);
      });
    } else if (acTab === 'harakat') {
      box.innerHTML = '<div class="list">' + HARAKAT.map(h => `<div class="card"><h4 style="margin:0 0 4px;color:var(--gold)">${h.name}</h4><p style="margin:0;font-size:13px;color:var(--muted)">${h.desc}</p><div style="margin-top:8px;font-family:var(--font-quran);font-size:22px;color:var(--text)">${h.ex}</div></div>`).join('') + '</div>';
    } else if (acTab === 'words') {
      box.innerHTML = '<div class="list">' + QURAN_WORDS.map(([w, parts]) => `<div class="list-item"><div style="font-family:var(--font-quran);font-size:28px;color:var(--gold)">${w}</div><div style="font-size:14px;color:var(--muted)">${parts}</div></div>`).join('') + '</div>';
    } else if (acTab === 'makharij') {
      box.innerHTML = '<div class="list">' + MAKHARIJ.map(m => `<div class="card"><h4 style="margin:0 0 4px;color:var(--gold)">${m.name} — ${m.letters}</h4><p style="margin:0;font-size:13px;color:var(--muted)">${m.desc}</p></div>`).join('') + '</div>';
    } else if (acTab === 'tajweed') {
      box.innerHTML = '<div class="list">' + TAJWEED.map(t => `<div class="card"><h4 style="margin:0 0 4px;color:var(--gold)">${t.name}</h4><p style="margin:0;font-size:13px;color:var(--muted)">${t.desc}</p><div style="margin-top:8px;font-family:var(--font-quran);font-size:21px">${t.ex}</div></div>`).join('') + '</div>';
    } else if (acTab === 'practice') {
      box.innerHTML = `<div class="card" style="margin-bottom:10px">
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <select id="pr-surah" class="input-field" style="flex:1;min-width:120px">
            <option value="1">سورة الفاتحة</option>
            <option value="112">سورة الإخلاص</option>
            <option value="113">سورة الفلق</option>
            <option value="114">سورة الناس</option>
            <option value="103">سورة العصر</option>
            <option value="108">سورة الكوثر</option>
            <option value="109">سورة الكافرون</option>
            <option value="110">سورة النصر</option>
            <option value="97">سورة القدر</option>
          </select>
          <select id="pr-reciter" class="input-field" style="flex:1;min-width:120px">
            <option value="ar.alafasy">مشاري العفاسي</option>
            <option value="ar.husary">محمود خليل الحصري (معلم)</option>
            <option value="ar.abdulbasitmurattal">عبد الباسط</option>
            <option value="ar.minshawi">المنشاوي</option>
          </select>
          <select id="pr-repeat" class="input-field" style="max-width:105px">
            <option value="1">تكرار 1x</option>
            <option value="3" selected>تكرار 3x</option>
            <option value="5">تكرار 5x</option>
            <option value="7">تكرار 7x</option>
            <option value="10">تكرار 10x</option>
          </select>
        </div>
        <button class="btn btn-gold" id="pr-load" style="width:100%">تحميل الآيات للتدريب والتكرار</button>
      </div><div id="pr-list" class="list"></div>`;
      $('pr-load').onclick = loadPracticeSurah;
    }
  }

  async function loadPracticeSurah() {
    const sNum = $('pr-surah').value, rec = $('pr-reciter').value, rep = Number($('pr-repeat').value) || 3;
    const list = $('pr-list');
    list.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
    try {
      const [tRes, aRes] = await Promise.all([
        fetch(`https://api.alquran.cloud/v1/surah/${sNum}/quran-uthmani`),
        fetch(`https://api.alquran.cloud/v1/surah/${sNum}/${rec}`)
      ]);
      const tJ = await tRes.json(), aJ = await aRes.json();
      practiceState = { surah: sNum, reciter: rec, repeat: rep, ayahs: tJ.data.ayahs, audio: aJ.data.ayahs.map(x => x.audio), idx: 0, repLeft: rep };
      list.innerHTML = '';
      practiceState.ayahs.forEach((a, i) => {
        const el = document.createElement('div');
        el.className = 'card';
        el.innerHTML = `<div style="font-family:var(--font-quran);font-size:23px;line-height:2">${a.text} <span style="color:var(--gold)">﴿${a.numberInSurah}﴾</span></div>
          <button class="btn btn-sm btn-emerald" style="margin-top:8px">استمع وكرّر (${rep}x)</button>`;
        el.querySelector('button').onclick = () => {
          const pa = $('practice-audio');
          if ($('ap-audio')) $('ap-audio').pause();
          if ($('quran-audio')) $('quran-audio').pause();
          let left = Number($('pr-repeat').value) || rep;
          pa.src = practiceState.audio[i];
          pa.play().catch(() => toast('تعذر تشغيل الصوت'));
          toast(`تكرار الآية ${a.numberInSurah} (${left} مرات)`);
          pa.onended = () => {
            left--;
            if (left > 0) { pa.currentTime = 0; pa.play(); }
            else toast('✓ اكتمل تكرار الآية');
          };
        };
        list.appendChild(el);
      });
    } catch { list.innerHTML = '<div class="card" style="text-align:center;color:var(--muted)">اتصل بالإنترنت لتحميل الآيات الصوتية.</div>'; }
  }

  // ===== القرآن الكريم =====
  async function loadSurahList() {
    const list = $('surah-list');
    list.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
    try {
      const cached = store.get('nur_surahs', null);
      if (cached && cached.length === 114) surahs = cached;
      else {
        const res = await fetch('https://api.alquran.cloud/v1/surah');
        const json = await res.json();
        surahs = json.data || [];
        store.set('nur_surahs', surahs);
      }
      renderSurahs(surahs);
      if (store.get('nur_last_surah', null)) $('btn-quran-resume').style.display = 'inline-flex';
    } catch {
      list.innerHTML = '<div class="card" style="text-align:center;color:var(--muted)">اتصل بالإنترنت مرة واحدة لتحميل المصحف الشريف ثم سيعمل دون إنترنت تلقائياً.</div>';
    }
  }
  function renderSurahs(arr) {
    const list = $('surah-list');
    list.innerHTML = '';
    arr.forEach(s => {
      const el = document.createElement('div');
      el.className = 'list-item';
      el.innerHTML = `<div style="display:flex;align-items:center;gap:12px"><div class="badge-num">${s.number}</div><div><h4>${s.name}</h4><p>${s.revelationType === 'Meccan' ? 'مكية' : 'مدنية'} · ${s.numberOfAyahs} آية</p></div></div>`;
      el.onclick = () => openSurah(s.number);
      list.appendChild(el);
    });
  }
  async function openSurah(num) {
    $('quran-index-view').style.display = 'none';
    $('quran-reader-view').style.display = 'block';
    const box = $('ayahs-container');
    box.innerHTML = '<div class="skeleton"></div><div class="skeleton" style="margin-top:10px"></div>';
    try {
      const res = await fetch(`https://api.alquran.cloud/v1/surah/${num}/editions/quran-uthmani,ar.muyassar`);
      const json = await res.json();
      const [uth, taf] = json.data;
      $('reader-surah-name').textContent = uth.name;
      $('reader-surah-meta').textContent = `${uth.revelationType === 'Meccan' ? 'مكية' : 'مدنية'} · ${uth.numberOfAyahs} آية · التفسير الميسر`;
      currentSurahAyahs = uth.ayahs.map((a, i) => ({ numberInSurah: a.numberInSurah, text: a.text, tafsir: taf.ayahs[i]?.text || '' }));
      box.innerHTML = '';
      currentSurahAyahs.forEach((a, idx) => {
        const row = document.createElement('div');
        row.className = 'ayah-row'; row.id = `ayah-row-${idx}`;
        row.innerHTML = `<div class="ayah-text">${a.text} <span style="color:var(--gold);font-size:0.8em">﴿${a.numberInSurah}﴾</span></div>
          <div style="display:flex;gap:6px;margin-top:6px">
            <button class="btn btn-sm" data-copy-a="${idx}">نسخ</button>
            <button class="btn btn-sm" data-fav-a="${idx}">حفظ</button>
          </div>
          <div class="ayah-tafsir">${a.tafsir}</div>`;
        row.querySelector('[data-copy-a]').onclick = () => { navigator.clipboard?.writeText(a.text); toast('تم نسخ الآية'); };
        row.querySelector('[data-fav-a]').onclick = () => toggleFav({ id: `ayah_${num}_${a.numberInSurah}`, title: `${uth.name} (${a.numberInSurah})`, text: a.text, source: 'القرآن الكريم', attribution: uth.name, category: 'آيات محفوظة' });
        box.appendChild(row);
      });
      store.set('nur_last_surah', num);
      $('btn-quran-resume').style.display = 'inline-flex';
      $('btn-play-surah').onclick = () => playSurahAudio(num);
    } catch { box.innerHTML = '<div style="text-align:center;color:var(--muted)">تعذر التحميل. تحقق من الاتصال بالإنترنت.</div>'; }
  }
  async function playSurahAudio(num) {
    const rec = $('reciter-select').value, audio = $('quran-audio');
    if ($('ap-audio')) $('ap-audio').pause();
    toast('جارٍ تجهيز التلاوة...');
    try {
      const res = await fetch(`https://api.alquran.cloud/v1/surah/${num}/${rec}`);
      const json = await res.json();
      currentSurahAudio = json.data.ayahs.map(a => a.audio);
      audioIdx = 0;
      audio.style.display = 'block';
      const highlight = i => {
        document.querySelectorAll('.ayah-row.playing').forEach(r => r.classList.remove('playing'));
        const row = $('ayah-row-' + i);
        if (row) { row.classList.add('playing'); row.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      };
      audio.src = currentSurahAudio[0]; highlight(0);
      audio.play();
      audio.onended = () => {
        audioIdx++;
        if (audioIdx < currentSurahAudio.length) { audio.src = currentSurahAudio[audioIdx]; highlight(audioIdx); audio.play(); }
      };
    } catch { toast('تعذر تشغيل التلاوة حالياً'); }
  }

  // ===== المزيد: المفضلة / التقويم / السجل / حول / المصادر / الخصوصية =====
  let currentMoreTab = 'favs';
  function toggleFav(item) {
    const idx = favs.items.findIndex(f => f.id === item.id);
    if (idx >= 0) { favs.items.splice(idx, 1); toast('تمت الإزالة من المفضلة'); }
    else { favs.items.unshift({ ...item, collection: favs.collections[0] || 'عام' }); toast('تمت الإضافة للمفضلة'); }
    store.set('nur_favs', favs);
  }
  function renderMore(tab) {
    currentMoreTab = tab;
    document.querySelectorAll('#more-tabs .chip').forEach(c => c.classList.toggle('active', c.dataset.more === tab));
    ['favs','calendar','history','about','sources','privacy'].forEach(t => $('more-' + t).style.display = tab === t ? 'block' : 'none');

    if (tab === 'favs') {
      const w = $('more-favs');
      w.innerHTML = `<div class="card" style="margin-bottom:10px">
        <div style="display:flex;gap:8px"><input id="new-col-name" class="input-field" style="margin:0" placeholder="اسم مجموعة جديدة..." /><button class="btn btn-gold" id="btn-add-col">إضافة</button></div>
        <div style="margin-top:8px;font-size:12px;color:var(--muted)">المجموعات: ${favs.collections.join(' · ')}</div>
      </div><div class="list" id="fav-items-list"></div>`;
      $('btn-add-col').onclick = () => {
        const n = $('new-col-name').value.trim();
        if (n && !favs.collections.includes(n)) { favs.collections.push(n); store.set('nur_favs', favs); renderMore('favs'); }
      };
      const fl = $('fav-items-list');
      if (!favs.items.length) fl.innerHTML = '<div class="card" style="text-align:center;color:var(--muted)">المفضلة فارغة حالياً.</div>';
      favs.items.forEach(it => {
        const el = document.createElement('div');
        el.className = 'list-item';
        el.innerHTML = `<div style="flex:1"><h4>${it.title}</h4><p>${it.source}</p></div><button class="btn btn-sm">حذف</button>`;
        el.querySelector('div').onclick = () => openDuaModal(it);
        el.querySelector('button').onclick = e => { e.stopPropagation(); toggleFav(it); renderMore('favs'); };
        fl.appendChild(el);
      });
    } else if (tab === 'calendar') {
      $('more-calendar').innerHTML = '<div class="list">' + OCCASIONS.map(o => `<div class="card"><div style="color:var(--gold);font-weight:700">${o.date} — ${o.title}</div><div style="font-size:13px;color:var(--muted);margin-top:4px">${o.note}</div></div>`).join('') + '</div>';
    } else if (tab === 'history') {
      $('more-history').innerHTML = historyLog.length
        ? '<div class="list">' + historyLog.map(h => `<div class="list-item"><div><h4>${h.title}</h4><p>${h.type} · ${h.time}</p></div></div>`).join('') + '</div>'
        : '<div class="card" style="text-align:center;color:var(--muted)">لا يوجد سجل قراءة بعد.</div>';
    } else if (tab === 'about') {
      $('more-about').innerHTML = `<div class="card" style="line-height:1.9">
        <h3 style="margin:0 0 8px;color:var(--gold)">نور الأدعية — الإصدار 2.0</h3>
        <p style="margin:0 0 8px;color:var(--muted)">تطبيق إسلامي عربي متكامل يجمع الأدعية الموثقة، القرآن الكريم بالرسم العثماني والتفسير الميسر، أكاديمية تعليم القرآن والتجويد، المشغل الصوتي، والسبحة الإلكترونية التفاعلية.</p>
        <p style="margin:0;color:var(--gold)">✓ بدون إعلانات · بدون اشتراكات · بدون تسجيل حساب · بدون تتبّع</p>
      </div>`;
    } else if (tab === 'sources') {
      $('more-sources').innerHTML = `<div class="card" style="line-height:1.9">
        <h3 style="margin:0 0 8px;color:var(--gold)">مصادر المحتوى والحقوق</h3>
        <p style="margin:0 0 8px;font-size:13.5px"><b>القرآن الكريم والتفسير والتلاوات:</b> AlQuran Cloud API / Islamic Network CDN (الرسم العثماني + التفسير الميسر + تلاوات العفاسي وعبد الباسط والحصري والمنشاوي).</p>
        <p style="margin:0 0 8px;font-size:13.5px"><b>الأدعية والأذكار المدمجة (${allDuas.length} نص موثق فعلي):</b> آيات قرآنية موثقة ومصادر روائية معتبرة (الكافي للشيخ الكليني، تهذيب الأحكام، من لا يحضره الفقيه، مصباح المتهجد، مفاتيح الجنان).</p>
        <p style="margin:0;font-size:13px;color:var(--muted)">لا يتضمن التطبيق أي نصوص مختلقة أو مكررة، ويدعم استيراد ملفات JSON موثقة لتوسعة المكتبة إلى 5000+ دعاء وزيارة ومناجاة مع حفظ المصدر والنسبة لكل نص.</p>
      </div>`;
    } else if (tab === 'privacy') {
      $('more-privacy').innerHTML = `<div class="card" style="line-height:1.9">
        <h3 style="margin:0 0 8px;color:var(--gold)">سياسة الخصوصية</h3>
        <p style="margin:0 0 8px;font-size:13.5px">• تُحفظ جميع بياناتك (المفضلة، التسبيحات، تقدم التعلم، الإعدادات، والمكتبة المستوردة) <b>محلياً على جهازك فقط</b> عبر <code>localStorage</code> و<code>IndexedDB</code>.</p>
        <p style="margin:0 0 8px;font-size:13.5px">• لا يطلب التطبيق إنشاء حساب، ولا يجمع أو يرسل أي بيانات شخصية أو إعلانات أو أدوات تتبّع.</p>
        <p style="margin:0;font-size:13.5px">• يتم الاتصال بالإنترنت فقط عند طلب سور القرآن أو التلاوات الصوتية أو جلب أدعية قرآنية إضافية، وتُخزَّن مؤقتاً على جهازك للعمل دون إنترنت.</p>
      </div>`;
    }
  }

  // ===== الإعدادات =====
  function initSettings() {
    $('btn-theme').onclick = () => { settings.theme = settings.theme === 'dark' ? 'light' : 'dark'; store.set('nur_settings', settings); applySettings(); SFX.play('ui'); };
    $('set-font').onchange = e => { settings.font = e.target.value; store.set('nur_settings', settings); applySettings(); };
    $('btn-mode-dark')?.addEventListener('click', () => { settings.theme = 'dark'; store.set('nur_settings', settings); applySettings(); SFX.play('ui'); });
    $('btn-mode-light')?.addEventListener('click', () => { settings.theme = 'light'; store.set('nur_settings', settings); applySettings(); SFX.play('ui'); });
    $('set-vol').oninput = e => { settings.sfxVol = Number(e.target.value) / 100; store.set('nur_settings', settings); applySettings(); };
    document.querySelectorAll('[data-accent]').forEach(b => b.onclick = () => { settings.accent = b.dataset.accent; store.set('nur_settings', settings); applySettings(); SFX.play('ui'); });
    $('btn-toggle-sfx').onclick = () => { settings.sfx = !settings.sfx; store.set('nur_settings', settings); applySettings(); if (settings.sfx) SFX.play('ui'); };
    $('btn-toggle-anim').onclick = () => { settings.anim = !settings.anim; store.set('nur_settings', settings); applySettings(); };
    $('btn-save-rem').onclick = () => { settings.remMorning = $('rem-morning').value; settings.remEvening = $('rem-evening').value; store.set('nur_settings', settings); toast('✓ تم حفظ أوقات التذكير'); };
    $('btn-enable-notif').onclick = async () => {
      if (!('Notification' in window)) return toast('الإشعارات غير مدعومة في هذا المتصفح');
      const p = await Notification.requestPermission();
      toast(p === 'granted' ? '✓ تم تفعيل الإشعارات بنجاح' : 'لم يتم منح إذن الإشعارات');
    };
    $('btn-settings-fetch-quran').onclick = expandQuranDuas;
    $('btn-fetch-quran-duas').onclick = expandQuranDuas;
    $('btn-import-duas-trigger').onclick = () => $('import-duas-file').click();
    $('import-duas-file').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const arr = JSON.parse(await f.text());
        if (!Array.isArray(arr)) throw new Error('bad');
        const seen = new Set(allDuas.map(d => normAr(d.text)));
        const toAdd = [];
        for (const item of arr) {
          if (!item.title || !item.text || !item.source) continue;
          const k = normAr(item.text);
          if (k.length < 5 || seen.has(k)) continue;
          seen.add(k);
          toAdd.push({
            id: 'imp_' + Date.now() + '_' + toAdd.length,
            title: String(item.title).trim(),
            text: String(item.text).trim(),
            source: String(item.source).trim(),
            attribution: String(item.attribution || 'مصدر إسلامي موثق').trim(),
            category: String(item.category || 'أدعية عامة').trim(),
            section: String(item.section || 'duas').trim(),
            license: String(item.license || 'مصدر موثق').trim()
          });
        }
        await dbPutManyDuas(toAdd);
        allDuas = await dbGetAllDuas();
        refreshDailyDua(); applyDuaFilters();
        toast(`✓ تم استيراد ${toAdd.length} دعاء موثق بدون تكرار!`);
      } catch { toast('تعذر قراءة ملف JSON. تأكد من صحة التنسيق.'); }
    };
    $('btn-export-backup').onclick = () => {
      const blob = new Blob([JSON.stringify({ favs, settings, tasbih, acLearned, historyLog }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'nur-al-adiah-backup.json'; a.click();
    };
    $('btn-import-backup-trigger').onclick = () => $('import-backup-file').click();
    $('import-backup-file').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        if (d.favs) { favs = d.favs; store.set('nur_favs', favs); }
        if (d.settings) { settings = d.settings; store.set('nur_settings', settings); applySettings(); }
        if (d.tasbih) { tasbih = d.tasbih; store.set('nur_tasbih', tasbih); updateTasbihUI(); }
        if (d.acLearned) { acLearned = d.acLearned; store.set('nur_ac_learned', acLearned); }
        toast('✓ تمت استعادة النسخة الاحتياطية');
      } catch { toast('ملف نسخة احتياطية غير صالح'); }
    };
  }

  // ===== الإقلاع ودمج البيانات الموثقة تلقائياً =====
  async function boot() {
    applySettings(); initHome(); initSearch(); initTasbih(); initAudioPlayer(); initSettings();

    document.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => navigate(b.dataset.nav));
    document.querySelectorAll('#more-tabs .chip').forEach(c => c.onclick = () => renderMore(c.dataset.more));
    document.querySelectorAll('#ac-tabs .chip').forEach(c => c.onclick = () => { acTab = c.dataset.ac; renderAcademy(); });
    $('btn-load-more').onclick = () => { renderLimit += 30; renderDuaList(); };
    $('btn-show-last-dua').onclick = () => { const d = allDuas.find(x => x.id === store.get('nur_last_dua', null)); if (d) openDuaModal(d); };
    $('m-close').onclick = () => $('dua-modal').classList.remove('open');
    $('dua-modal').onclick = e => { if (e.target.id === 'dua-modal') $('dua-modal').classList.remove('open'); };
    $('m-fav').onclick = () => { if (!activeDua) return; toggleFav(activeDua); $('m-fav').textContent = favs.items.some(f => f.id === activeDua.id) ? 'في المفضلة ✓' : 'إضافة للمفضلة'; };
    $('m-copy').onclick = () => { if (!activeDua) return; navigator.clipboard?.writeText(`${activeDua.title}\n\n${activeDua.text}\n\nالمصدر: ${activeDua.source}`); toast('تم نسخ الدعاء'); };
    $('m-share').onclick = () => {
      if (!activeDua) return;
      const txt = `${activeDua.title}\n\n${activeDua.text}\n\nالمصدر: ${activeDua.source}`;
      if (navigator.share) navigator.share({ title: activeDua.title, text: txt }).catch(() => {});
      else { navigator.clipboard?.writeText(txt); toast('تم النسخ للمشاركة'); }
    };
    

    $('btn-quran-back').onclick = () => { $('quran-reader-view').style.display = 'none'; $('quran-index-view').style.display = 'block'; $('quran-audio').pause(); };
    $('btn-quran-resume').onclick = () => { const n = store.get('nur_last_surah', null); if (n) openSurah(n); };
    $('btn-toggle-tafsir').onclick = () => document.querySelectorAll('.ayah-tafsir').forEach(el => el.classList.toggle('show'));
    $('surah-search').oninput = () => {
      const q = normAr($('surah-search').value);
      renderSurahs(surahs.filter(s => normAr(s.name).includes(q) || String(s.number) === q));
    };

    try {
      await openDB();
      // حذف الملاحظات التجريبية القديمة إن وجدت
      await dbDeleteDua('seed_ziyarat_note');
      await dbDeleteDua('seed_munajat_note');
      const existing = await dbGetAllDuas();
      const res = await fetch('./data/duas.json');
      const seed = await res.json();
      const seen = new Set(existing.map(d => normAr(d.text)));
      const missing = seed.filter(s => !seen.has(normAr(s.text)));
      if (missing.length) await dbPutManyDuas(missing);
      allDuas = await dbGetAllDuas();
    } catch {
      const res = await fetch('./data/duas.json').catch(() => null);
      allDuas = res ? await res.json() : [];
    }
    refreshDailyDua(); renderDuaChips(); applyDuaFilters();

    if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
    const _logoTest = new Image();
    _logoTest.onload = () => {
      document.querySelectorAll('.splash-ring, .brand-logo').forEach(el => {
        el.classList.add('has-img');
        el.innerHTML = '<img src="./img/app-logo.png" alt="نور الأدعية" class="custom-logo-img" />';
      });
    };
    _logoTest.src = './img/app-logo.png';
    setTimeout(() => $('splash').classList.add('hide'), 850);
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
