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
    toast._t = setTimeout(() => el.classList.remove('show'), 2100);
  }

  function normAr(s) {
    return (s || '')
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ').trim().toLowerCase();
  }

  // ===== IndexedDB لتخزين 5000+ دعاء =====
  const DB_NAME = 'NurAdiahDB', DB_VER = 1;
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

  // ===== الحالة العامة =====
  let allDuas = [];
  let filteredDuas = [];
  let currentFilter = 'all';
  let currentSection = 'all';
  let renderLimit = 25;
  let activeDua = null;
  let surahs = [];
  let currentSurahAyahs = [];
  let currentSurahAudio = [];
  let audioIdx = 0;

  let settings = store.get('nur_settings', {
    theme: 'dark', accent: '#087F5B', font: "'Cairo', sans-serif", size: 20, anim: true
  });
  let favs = store.get('nur_favs', { items: [], collections: ['أدعيتي اليومية', 'أعمال الجمعة'] });
  let historyLog = store.get('nur_history', []);

  const SECTIONS = [
    { id: 'duas', label: 'الأدعية', icon: 'M4 19.5A2.5 2.5 0 016.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z' },
    { id: 'quran', label: 'القرآن الكريم', icon: 'M2 4h6a4 4 0 014 4v12a3 3 0 00-3-3H2zM22 4h-6a4 4 0 00-4 4v12a3 3 0 013-3h7z', nav: 'quran' },
    { id: 'tasbih', label: 'السبحة الإلكترونية', icon: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4l2 2', nav: 'tasbih' },
    { id: 'ahlulbayt', label: 'أدعية أهل البيت', icon: 'M12 2l3 7h7l-5.5 4.2L18.5 21 12 16.5 5.5 21l2-7.8L2 9h7l3-7z' },
    { id: 'ziyarat', label: 'الزيارات', icon: 'M12 3L4 9v11h16V9l-8-6zM9 20v-6h6v6' },
    { id: 'munajat', label: 'المناجيات', icon: 'M21 12.79A9 9 0 1111.21 3a7 7 0 009.79 9.79z' },
    { id: 'morning', label: 'أذكار الصباح', icon: 'M12 3v2m0 14v2m9-9h-2M5 12H3m14.36-6.36l-1.41 1.41M7.05 16.95l-1.41 1.41M16.95 16.95l1.41 1.41M7.05 7.05L5.64 5.64M12 8a4 4 0 100 8 4 4 0 000-8z' },
    { id: 'evening', label: 'أذكار المساء', icon: 'M12 3a6 6 0 009 9 9 9 0 11-9-9z' },
    { id: 'days', label: 'أعمال الأيام', icon: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z' },
    { id: 'months', label: 'أعمال الشهور', icon: 'M12 2a10 10 0 100 20 10 10 0 000-20zm0 5v5l3 3' },
    { id: 'mustajab', label: 'الأدعية المستجابة', icon: 'M12 21s-7-4.5-7-11a4 4 0 017-2.6A4 4 0 0119 10c0 6.5-7 11-7 11z' },
    { id: 'istighfar', label: 'الاستغفار', icon: 'M4 4v5h5M20 20v-5h-5M5 14a7 7 0 0012.5 3.5M19 10A7 7 0 006.5 6.5' },
    { id: 'salawat', label: 'الصلوات', icon: 'M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8l-6.2 4.5 2.4-7.4L2 9.4h7.6L12 2z' },
    { id: 'favs', label: 'المفضلة', icon: 'M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z', nav: 'more', more: 'favs' },
    { id: 'history', label: 'سجل القراءة', icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z', nav: 'more', more: 'history' },
    { id: 'calendar', label: 'المناسبات الإسلامية', icon: 'M3 8h18M7 4v4M17 4v4M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z', nav: 'more', more: 'calendar' }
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
    'الكل', 'دعاء الفرج', 'دعاء الرزق', 'دعاء الحفظ', 'دعاء الخوف', 'دعاء التوبة',
    'دعاء الشفاء', 'دعاء النجاح', 'دعاء الامتحانات', 'دعاء قضاء الحوائج',
    'دعاء تفريج الهموم', 'دعاء للوالدين', 'دعاء بعد الصلاة', 'أذكار الصباح',
    'الصلوات على محمد وآل محمد', 'الزيارات', 'المناجيات'
  ];

  const OCCASIONS = [
    { date: '1 محرم', title: 'رأس السنة الهجرية', note: 'مطلع شهر الحزن واستقبال عام جديد بالطاعة والدعاء.' },
    { date: '10 محرم', title: 'يوم عاشوراء', note: 'زيارة عاشوراء وإحياء ذكرى سيد الشهداء الإمام الحسين عليه السلام.' },
    { date: '20 صفر', title: 'أربعين الإمام الحسين (ع)', note: 'زيارة الأربعين المأثورة عن الإمام الصادق عليه السلام.' },
    { date: '17 ربيع الأول', title: 'المولد النبوي الشريف ومولد الإمام الصادق (ع)', note: 'يوم مبارك تُستحب فيه الصلاة على محمد وآل محمد.' },
    { date: '1 رجب', title: 'بداية شهر رجب الأصب', note: 'شهر الاستغفار والأعمال المستحبة والأدعية المأثورة.' },
    { date: '15 شعبان', title: 'مولد الإمام المهدي (عج)', note: 'قراءة دعاء الفرج وإحياء ليلة النصف من شعبان.' },
    { date: '1 رمضان', title: 'شهر رمضان المبارك', note: 'شهر القرآن والدعاء وليالي القدر (19 و21 و23 رمضان).' },
    { date: '9 ذو الحجة', title: 'يوم عرفة', note: 'دعاء الإمام الحسين عليه السلام في يوم عرفة.' },
    { date: '18 ذو الحجة', title: 'عيد الغدير الأغر', note: 'أعمال يوم الغدير وزيارة أمير المؤمنين عليه السلام.' }
  ];

  function applySettings() {
    document.body.classList.toggle('light-theme', settings.theme === 'light');
    document.body.classList.toggle('no-anim', !settings.anim);
    document.documentElement.style.setProperty('--emerald', settings.accent);
    document.documentElement.style.setProperty('--font-main', settings.font);
    document.documentElement.style.setProperty('--read-size', settings.size + 'px');
    $('set-font').value = settings.font;
    $('set-size').value = settings.size;
    $('set-size-val').textContent = settings.size;
    $('btn-toggle-anim').textContent = 'الأنيميشن: ' + (settings.anim ? 'تشغيل' : 'إيقاف');
  }

  function navigate(pageId) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    $('page-' + pageId)?.classList.add('active');
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.nav === pageId));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (pageId === 'quran' && !surahs.length) loadSurahList();
    if (pageId === 'more') renderMore('favs');
  }

  function initHome() {
    const now = new Date();
    try {
      $('hijri-date').textContent = new Intl.DateTimeFormat('ar-IQ-u-ca-islamic', { day: 'numeric', month: 'long', year: 'numeric' }).format(now) + ' هـ';
    } catch {
      $('hijri-date').textContent = 'التقويم الهجري';
    }
    $('greg-date').textContent = new Intl.DateTimeFormat('ar-IQ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);

    const dayIdx = Math.floor(now.getTime() / 86400000);
    const v = DAILY_VERSES[dayIdx % DAILY_VERSES.length];
    $('daily-verse-text').textContent = v.text;
    $('daily-verse-ref').textContent = v.ref;

    const grid = $('home-grid');
    grid.innerHTML = '';
    SECTIONS.forEach(s => {
      const btn = document.createElement('button');
      btn.className = 'tile';
      btn.innerHTML = `<div class="tile-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${s.icon}"/></svg></div><span>${s.label}</span>`;
      btn.onclick = () => {
        if (s.nav === 'more') { navigate('more'); renderMore(s.more); }
        else if (s.nav) navigate(s.nav);
        else openSection(s.id, s.label);
      };
      grid.appendChild(btn);
    });
  }

  function refreshDailyDua() {
    if (!allDuas.length) return;
    const real = allDuas.filter(d => !d.id.endsWith('_note'));
    const pick = real[Math.floor(Date.now() / 86400000) % real.length] || allDuas[0];
    $('daily-dua-title').textContent = pick.title;
    $('daily-dua-snippet').textContent = pick.text.slice(0, 120) + (pick.text.length > 120 ? '...' : '');
    $('daily-dua-card').onclick = () => openDuaModal(pick);
    $('db-count-badge').textContent = `${allDuas.length} مادة مسجلة`;
  }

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
        renderDuaChips();
        applyDuaFilters();
      };
      wrap.appendChild(b);
    });
  }

  function applyDuaFilters() {
    const q = normAr($('dua-search').value);
    renderLimit = 25;
    filteredDuas = allDuas.filter(d => {
      if (currentSection !== 'all' && d.section !== currentSection && currentSection !== 'duas') {
        if (currentSection === 'days' || currentSection === 'months') {
          if (!normAr(d.category + d.title).includes(currentSection === 'days' ? 'يوم' : 'شهر')) return false;
        } else return false;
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
    const slice = filteredDuas.slice(0, renderLimit);
    if (!slice.length) {
      list.innerHTML = `<div class="card" style="text-align:center;color:var(--muted)">لا توجد نتائج مطابقة حالياً. يمكنك استيراد ملفات أدعية موثقة من الإعدادات لتوسعة المكتبة إلى 5000+ دعاء.</div>`;
    } else {
      slice.forEach((d, i) => {
        const el = document.createElement('div');
        el.className = 'list-item';
        el.innerHTML = `<div style="flex:1"><h4>${d.title}</h4><p>${d.attribution} · ${d.category}</p></div><div class="badge-num">${i + 1}</div>`;
        el.onclick = () => openDuaModal(d);
        list.appendChild(el);
      });
    }
    $('btn-load-more').style.display = filteredDuas.length > renderLimit ? 'inline-flex' : 'none';
    const last = store.get('nur_last_dua', null);
    $('btn-show-last-dua').style.display = last ? 'inline-flex' : 'none';
  }

  function openDuaModal(d) {
    activeDua = d;
    $('m-title').textContent = d.title;
    $('m-meta').textContent = `${d.attribution} | المصدر: ${d.source} | التصنيف: ${d.category}`;
    $('m-text').textContent = d.text;
    const isFav = favs.items.some(f => f.id === d.id);
    $('m-fav').textContent = isFav ? 'في المفضلة ✓' : 'إضافة للمفضلة';
    $('dua-modal').classList.add('open');
    store.set('nur_last_dua', d.id);
    historyLog = [{ id: d.id, title: d.title, type: 'دعاء', time: new Date().toLocaleString('ar-IQ') }, ...historyLog.filter(h => h.id !== d.id)].slice(0, 40);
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

  // ===== السبحة الإلكترونية =====
  const DHIKRS = [
    'سبحان الله', 'الحمد لله', 'الله أكبر', 'أستغفر الله ربي وأتوب إليه',
    'اللهم صل على محمد وآل محمد', 'لا إله إلا الله', 'لا حول ولا قوة إلا بالله',
    'سبحان الله والحمد لله ولا إله إلا الله والله أكبر'
  ];
  const BEAD_THEMES = [
    { name: 'الزمرد الأخضر', mid: '#087F5B', edge: '#032018', glow: 'rgba(8,127,91,0.6)' },
    { name: 'العقيق الأحمر', mid: '#b91c1c', edge: '#3f0707', glow: 'rgba(185,28,28,0.55)' },
    { name: 'الفيروز', mid: '#0ea5e9', edge: '#082f49', glow: 'rgba(14,165,233,0.55)' },
    { name: 'اللؤلؤ', mid: '#f1ede3', edge: '#7d786c', glow: 'rgba(245,241,232,0.55)' },
    { name: 'الكهرمان', mid: '#d97706', edge: '#451a03', glow: 'rgba(217,119,6,0.55)' },
    { name: 'العقيق الأسود', mid: '#4b5563', edge: '#030712', glow: 'rgba(156,163,175,0.45)' },
    { name: 'الذهبي', mid: '#D4AF37', edge: '#5c4609', glow: 'rgba(212,175,55,0.65)' },
    { name: 'البنفسجي المضيء', mid: '#8b5cf6', edge: '#2e1065', glow: 'rgba(139,92,246,0.6)' }
  ];
  const ZAHRA_STEPS = [
    { text: 'الله أكبر', goal: 34 },
    { text: 'الحمد لله', goal: 33 },
    { text: 'سبحان الله', goal: 33 }
  ];

  let tasbih = store.get('nur_tasbih', {
    count: 0, goal: 33, dhikr: 'سبحان الله', themeIdx: 0,
    sound: true, vibe: true, total: 0, zahra: false, zahraStep: 0,
    daily: {}
  });
  let audioCtx = null;
  function playClick(chime = false) {
    if (!tasbih.sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = chime ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(chime ? 660 : 420, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(chime ? 990 : 180, audioCtx.currentTime + (chime ? 0.25 : 0.045));
      gain.gain.setValueAtTime(chime ? 0.14 : 0.09, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (chime ? 0.28 : 0.055));
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + (chime ? 0.3 : 0.06));
    } catch {}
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
      c.setAttribute('r', i === 0 ? '10.5' : '8.2');
      c.setAttribute('fill', 'url(#beadGrad)');
      c.setAttribute('stroke', i === 0 ? '#D4AF37' : 'rgba(255,255,255,0.22)');
      c.setAttribute('stroke-width', i === 0 ? '1.6' : '0.7');
      layer.appendChild(c);
    }
  }

  function updateTasbihUI() {
    const th = BEAD_THEMES[tasbih.themeIdx] || BEAD_THEMES[0];
    $('beadColorMid').setAttribute('stop-color', th.mid);
    $('beadColorEdge').setAttribute('stop-color', th.edge);
    $('tasbih-stage').style.setProperty('--tasbih-glow', th.glow);

    $('tasbih-dhikr-label').textContent = tasbih.zahra ? ZAHRA_STEPS[tasbih.zahraStep].text : tasbih.dhikr;
    $('tasbih-count').textContent = tasbih.count;
    const goal = tasbih.zahra ? ZAHRA_STEPS[tasbih.zahraStep].goal : tasbih.goal;
    $('tasbih-goal-label').textContent = tasbih.zahra
      ? `تسبيح الزهراء (${tasbih.zahraStep + 1}/3) · الهدف: ${goal}`
      : `الهدف: ${goal}`;

    const circ = 640.88;
    const pct = Math.min(1, tasbih.count / Math.max(1, goal));
    $('tasbih-progress').setAttribute('stroke-dashoffset', (circ * (1 - pct)).toFixed(2));
    $('beads-layer').style.transform = `rotate(${(tasbih.count * (360 / 33)).toFixed(2)}deg)`;

    $('btn-tasbih-sound').textContent = 'الصوت: ' + (tasbih.sound ? 'تشغيل' : 'إيقاف');
    $('btn-tasbih-vibe').textContent = 'الاهتزاز: ' + (tasbih.vibe ? 'تشغيل' : 'إيقاف');
    $('btn-zahra-mode').classList.toggle('btn-gold', tasbih.zahra);

    const todayKey = new Date().toISOString().slice(0, 10);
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

  function initTasbih() {
    renderBeads();
    const sel = $('dhikr-select');
    DHIKRS.forEach(d => {
      const o = document.createElement('option');
      o.value = d; o.textContent = d; sel.appendChild(o);
    });
    sel.value = DHIKRS.includes(tasbih.dhikr) ? tasbih.dhikr : DHIKRS[0];
    sel.onchange = () => { tasbih.zahra = false; tasbih.dhikr = sel.value; updateTasbihUI(); };
    $('custom-dhikr').oninput = e => { if (e.target.value.trim()) { tasbih.zahra = false; tasbih.dhikr = e.target.value.trim(); updateTasbihUI(); } };
    $('goal-input').value = tasbih.goal;
    $('goal-input').onchange = e => { tasbih.goal = Math.max(1, Number(e.target.value) || 33); updateTasbihUI(); };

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

    $('tasbih-stage').onclick = () => {
      tasbih.count++;
      tasbih.total++;
      const tk = new Date().toISOString().slice(0, 10);
      tasbih.daily[tk] = (tasbih.daily[tk] || 0) + 1;
      const stage = $('tasbih-stage');
      stage.classList.add('glow');
      setTimeout(() => stage.classList.remove('glow'), 180);
      if (tasbih.vibe && navigator.vibrate) navigator.vibrate(22);

      const goal = tasbih.zahra ? ZAHRA_STEPS[tasbih.zahraStep].goal : tasbih.goal;
      if (tasbih.count >= goal) {
        playClick(true);
        if (tasbih.zahra) {
          if (tasbih.zahraStep < 2) {
            tasbih.zahraStep++;
            tasbih.count = 0;
            toast('انتقال إلى: ' + ZAHRA_STEPS[tasbih.zahraStep].text);
          } else {
            tasbih.zahraStep = 0;
            tasbih.count = 0;
            toast('تقبل الله — أتممت تسبيح السيدة الزهراء عليها السلام');
          }
        } else {
          toast(`أتممت الهدف (${goal}) — تقبل الله`);
        }
      } else {
        playClick(false);
      }
      updateTasbihUI();
    };

    $('btn-tasbih-undo').onclick = () => {
      if (tasbih.count > 0) { tasbih.count--; tasbih.total = Math.max(0, tasbih.total - 1); updateTasbihUI(); }
    };
    $('btn-tasbih-reset').onclick = () => { tasbih.count = 0; tasbih.zahraStep = 0; updateTasbihUI(); toast('تم تصفير العداد'); };
    $('btn-tasbih-sound').onclick = () => { tasbih.sound = !tasbih.sound; updateTasbihUI(); };
    $('btn-tasbih-vibe').onclick = () => { tasbih.vibe = !tasbih.vibe; updateTasbihUI(); };
    $('btn-zahra-mode').onclick = () => {
      tasbih.zahra = !tasbih.zahra;
      tasbih.zahraStep = 0; tasbih.count = 0;
      toast(tasbih.zahra ? 'تم تفعيل وضع تسبيح السيدة الزهراء (ع)' : 'الوضع الحر');
      updateTasbihUI();
    };
    updateTasbihUI();
  }

  // ===== القرآن الكريم (AlQuran Cloud API + Offline Cache) =====
  async function loadSurahList() {
    const list = $('surah-list');
    list.innerHTML = '<div class="card" style="text-align:center">جارٍ تحميل فهرس السور الـ 114...</div>';
    try {
      const cached = store.get('nur_surahs', null);
      if (cached && cached.length === 114) { surahs = cached; }
      else {
        const res = await fetch('https://api.alquran.cloud/v1/surah');
        const json = await res.json();
        surahs = json.data || [];
        store.set('nur_surahs', surahs);
      }
      renderSurahs(surahs);
      const last = store.get('nur_last_surah', null);
      if (last) $('btn-quran-resume').style.display = 'inline-flex';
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
    box.innerHTML = '<div style="text-align:center;padding:20px">جارٍ تحميل الآيات والتفسير الميسر...</div>';
    try {
      const res = await fetch(`https://api.alquran.cloud/v1/surah/${num}/editions/quran-uthmani,ar.muyassar`);
      const json = await res.json();
      const [uth, taf] = json.data;
      $('reader-surah-name').textContent = uth.name;
      $('reader-surah-meta').textContent = `${uth.revelationType === 'Meccan' ? 'مكية' : 'مدنية'} · ${uth.numberOfAyahs} آية · التفسير: التفسير الميسر`;
      currentSurahAyahs = uth.ayahs.map((a, i) => ({
        numberInSurah: a.numberInSurah, number: a.number, text: a.text, tafsir: taf.ayahs[i]?.text || ''
      }));
      box.innerHTML = '';
      currentSurahAyahs.forEach((a, idx) => {
        const row = document.createElement('div');
        row.className = 'ayah-row';
        row.innerHTML = `
          <div class="ayah-text">${a.text} <span style="color:var(--gold);font-size:0.8em">﴿${a.numberInSurah}﴾</span></div>
          <div style="display:flex;gap:8px;margin-top:6px">
            <button class="btn" style="padding:4px 10px;font-size:11px" data-copy-a="${idx}">نسخ</button>
            <button class="btn" style="padding:4px 10px;font-size:11px" data-fav-a="${idx}">حفظ</button>
          </div>
          <div class="ayah-tafsir">${a.tafsir}</div>`;
        row.querySelector('[data-copy-a]').onclick = () => { navigator.clipboard?.writeText(a.text); toast('تم نسخ الآية'); };
        row.querySelector('[data-fav-a]').onclick = () => {
          toggleFav({ id: `ayah_${num}_${a.numberInSurah}`, title: `${uth.name} (${a.numberInSurah})`, text: a.text, source: 'القرآن الكريم', attribution: uth.name, category: 'آيات محفوظة' });
        };
        box.appendChild(row);
      });
      store.set('nur_last_surah', num);
      $('btn-quran-resume').style.display = 'inline-flex';
      currentSurahAudio = [];
      $('btn-play-surah').onclick = () => playSurahAudio(num);
    } catch {
      box.innerHTML = '<div style="text-align:center;color:var(--muted)">تعذر التحميل. تحقق من الاتصال بالإنترنت.</div>';
    }
  }

  async function playSurahAudio(num) {
    const rec = $('reciter-select').value;
    const audio = $('quran-audio');
    toast('جارٍ تجهيز التلاوة...');
    try {
      const res = await fetch(`https://api.alquran.cloud/v1/surah/${num}/${rec}`);
      const json = await res.json();
      currentSurahAudio = json.data.ayahs.map(a => a.audio);
      audioIdx = 0;
      audio.style.display = 'block';
      audio.src = currentSurahAudio[0];
      audio.play();
      audio.onended = () => {
        audioIdx++;
        if (audioIdx < currentSurahAudio.length) {
          audio.src = currentSurahAudio[audioIdx];
          audio.play();
        }
      };
    } catch {
      toast('تعذر تشغيل التلاوة حالياً');
    }
  }

  // ===== المفضلة والمجموعات / التقويم / السجل =====
  function toggleFav(item) {
    const idx = favs.items.findIndex(f => f.id === item.id);
    if (idx >= 0) { favs.items.splice(idx, 1); toast('تمت الإزالة من المفضلة'); }
    else { favs.items.unshift({ ...item, collection: favs.collections[0] || 'عام' }); toast('تمت الإضافة للمفضلة'); }
    store.set('nur_favs', favs);
  }

  function renderMore(tab) {
    document.querySelectorAll('#more-tabs .chip').forEach(c => c.classList.toggle('active', c.dataset.more === tab));
    $('more-favs').style.display = tab === 'favs' ? 'block' : 'none';
    $('more-calendar').style.display = tab === 'calendar' ? 'block' : 'none';
    $('more-history').style.display = tab === 'history' ? 'block' : 'none';

    if (tab === 'favs') {
      const w = $('more-favs');
      w.innerHTML = `<div class="card" style="margin-bottom:10px">
        <div style="display:flex;gap:8px">
          <input id="new-col-name" class="input-field" style="margin:0" placeholder="اسم مجموعة جديدة..." />
          <button class="btn btn-gold" id="btn-add-col">إضافة</button>
        </div>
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
        el.innerHTML = `<div style="flex:1"><h4>${it.title}</h4><p>${it.source}</p></div><button class="btn" style="padding:4px 10px">حذف</button>`;
        el.querySelector('div').onclick = () => openDuaModal(it);
        el.querySelector('button').onclick = e => { e.stopPropagation(); toggleFav(it); renderMore('favs'); };
        fl.appendChild(el);
      });
    } else if (tab === 'calendar') {
      const w = $('more-calendar');
      w.innerHTML = '<div class="list">' + OCCASIONS.map(o =>
        `<div class="card"><div style="color:var(--gold);font-weight:700">${o.date} — ${o.title}</div><div style="font-size:13px;color:var(--muted);margin-top:4px">${o.note}</div></div>`
      ).join('') + '</div>';
    } else {
      const w = $('more-history');
      w.innerHTML = historyLog.length
        ? '<div class="list">' + historyLog.map(h => `<div class="list-item"><div><h4>${h.title}</h4><p>${h.type} · ${h.time}</p></div></div>`).join('') + '</div>'
        : '<div class="card" style="text-align:center;color:var(--muted)">لا يوجد سجل قراءة بعد.</div>';
    }
  }

  // ===== الإعدادات والاستيراد والنسخ الاحتياطي =====
  function initSettings() {
    $('btn-theme').onclick = () => { settings.theme = settings.theme === 'dark' ? 'light' : 'dark'; store.set('nur_settings', settings); applySettings(); };
    $('set-font').onchange = e => { settings.font = e.target.value; store.set('nur_settings', settings); applySettings(); };
    $('set-size').oninput = e => { settings.size = Number(e.target.value); store.set('nur_settings', settings); applySettings(); };
    document.querySelectorAll('[data-accent]').forEach(b => b.onclick = () => { settings.accent = b.dataset.accent; store.set('nur_settings', settings); applySettings(); });
    $('btn-toggle-anim').onclick = () => { settings.anim = !settings.anim; store.set('nur_settings', settings); applySettings(); };
    $('btn-enable-notif').onclick = async () => {
      if (!('Notification' in window)) return toast('الإشعارات غير مدعومة في هذا المتصفح');
      const p = await Notification.requestPermission();
      toast(p === 'granted' ? 'تم تفعيل الإشعارات بنجاح' : 'لم يتم منح إذن الإشعارات');
    };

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
            section: String(item.section || 'duas').trim()
          });
        }
        await dbPutManyDuas(toAdd);
        allDuas = await dbGetAllDuas();
        refreshDailyDua();
        applyDuaFilters();
        toast(`تم استيراد ${toAdd.length} دعاء موثق بدون تكرار!`);
      } catch {
        toast('تعذر قراءة ملف JSON. تأكد من صحة التنسيق.');
      }
    };

    $('btn-export-backup').onclick = () => {
      const blob = new Blob([JSON.stringify({ favs, settings, tasbih }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'nur-al-adiah-backup.json';
      a.click();
    };
    $('btn-import-backup-trigger').onclick = () => $('import-backup-file').click();
    $('import-backup-file').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        if (d.favs) { favs = d.favs; store.set('nur_favs', favs); }
        if (d.settings) { settings = d.settings; store.set('nur_settings', settings); applySettings(); }
        if (d.tasbih) { tasbih = d.tasbih; store.set('nur_tasbih', tasbih); updateTasbihUI(); }
        toast('تمت استعادة النسخة الاحتياطية');
      } catch { toast('ملف نسخة احتياطية غير صالح'); }
    };
  }

  // ===== الإقلاع =====
  async function boot() {
    applySettings();
    initHome();
    initSearch();
    initTasbih();
    initSettings();

    document.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => navigate(b.dataset.nav));
    document.querySelectorAll('#more-tabs .chip').forEach(c => c.onclick = () => renderMore(c.dataset.more));
    $('btn-load-more').onclick = () => { renderLimit += 25; renderDuaList(); };
    $('btn-show-last-dua').onclick = () => {
      const id = store.get('nur_last_dua', null);
      const d = allDuas.find(x => x.id === id);
      if (d) openDuaModal(d);
    };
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
    $('m-plus').onclick = () => { settings.size = Math.min(34, settings.size + 2); store.set('nur_settings', settings); applySettings(); };
    $('m-minus').onclick = () => { settings.size = Math.max(16, settings.size - 2); store.set('nur_settings', settings); applySettings(); };

    $('btn-quran-back').onclick = () => { $('quran-reader-view').style.display = 'none'; $('quran-index-view').style.display = 'block'; $('quran-audio').pause(); };
    $('btn-quran-resume').onclick = () => { const n = store.get('nur_last_surah', null); if (n) openSurah(n); };
    $('btn-toggle-tafsir').onclick = () => document.querySelectorAll('.ayah-tafsir').forEach(el => el.classList.toggle('show'));
    $('surah-search').oninput = () => {
      const q = normAr($('surah-search').value);
      renderSurahs(surahs.filter(s => normAr(s.name).includes(q) || String(s.number) === q));
    };

    try {
      await openDB();
      const current = await dbGetAllDuas();
      if (!current.length) {
        const res = await fetch('./data/duas.json');
        const seed = await res.json();
        await dbPutManyDuas(seed);
        allDuas = seed;
      } else {
        allDuas = current;
      }
    } catch {
      const res = await fetch('./data/duas.json').catch(() => null);
      allDuas = res ? await res.json() : [];
    }
    refreshDailyDua();
    renderDuaChips();
    applyDuaFilters();

    if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
    setTimeout(() => $('splash').classList.add('hide'), 900);
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
