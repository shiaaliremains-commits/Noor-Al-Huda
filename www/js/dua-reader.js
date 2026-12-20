(() => {
  'use strict';

  const $ = id => document.getElementById(id);

  // خريطة أسماء السور العربية لاستخراج رقم السورة من خانة المصدر إن لم يكن في المعرّف
  const SURAH_MAP = {
    'الفاتحة': 1, 'البقرة': 2, 'آل عمران': 3, 'النساء': 4, 'المائدة': 5, 'الأنعام': 6, 'الأعراف': 7,
    'الأنفال': 8, 'التوبة': 9, 'يونس': 10, 'هود': 11, 'يوسف': 12, 'الرعد': 13, 'إبراهيم': 14,
    'الحجر': 15, 'النحل': 16, 'الإسراء': 17, 'الكهف': 18, 'مريم': 19, 'طه': 20, 'الأنبياء': 21,
    'الحج': 22, 'المؤمنون': 23, 'النور': 24, 'الفرقان': 25, 'الشعراء': 26, 'النمل': 27, 'القصص': 28,
    'العنكبوت': 29, 'الروم': 30, 'لقمان': 31, 'السجدة': 32, 'الأحزاب': 33, 'سبأ': 34, 'فاطر': 35,
    'يس': 36, 'الصافات': 37, 'ص': 38, 'الزمر': 39, 'غافر': 40, 'فصلت': 41, 'الشورى': 42,
    'الزخرف': 43, 'الدخان': 44, 'الجاثية': 45, 'الأحقاف': 46, 'محمد': 47, 'الفتح': 48, 'الحجرات': 49,
    'ق': 50, 'الذاريات': 51, 'الطور': 52, 'النجم': 53, 'القمر': 54, 'الرحمن': 55, 'الواقعة': 56,
    'الحديد': 57, 'المجادلة': 58, 'الحشر': 59, 'الممتحنة': 60, 'الصف': 61, 'الجمعة': 62, 'المنافقون': 63,
    'التغابن': 64, 'الطلاق': 65, 'التحريم': 66, 'الملك': 67, 'القلم': 68, 'الحاقة': 69, 'المعارج': 70,
    'نوح': 71, 'الجن': 72, 'المزمل': 73, 'المدثر': 74, 'القيامة': 75, 'الإنسان': 76, 'المرسلات': 77,
    'النبأ': 78, 'النازعات': 79, 'عبس': 80, 'التكوير': 81, 'الانفطار': 82, 'المطففين': 83, 'الانشقاق': 84,
    'البروج': 85, 'الطارق': 86, 'الأعلى': 87, 'الغاشية': 88, 'الفجر': 89, 'البلد': 90, 'الشمس': 91,
    'الليل': 92, 'الضحى': 93, 'الشرح': 94, 'التين': 95, 'العلق': 96, 'القدر': 97, 'البينة': 98,
    'الزلزلة': 99, 'العاديات': 100, 'القارعة': 101, 'التكاثر': 102, 'العصر': 103, 'الهمزة': 104,
    'الفيل': 105, 'قريش': 106, 'الماعون': 107, 'الكوثر': 108, 'الكافرون': 109, 'النصر': 110,
    'المسد': 111, 'الإخلاص': 112, 'الفلق': 113, 'الناس': 114
  };

  let mode = 'read'; // 'read' | 'word' | 'sentence'
  let rawText = '';
  let quranRef = null; // { surah, startAyah, endAyah }
  let speed = 0.9;
  let isPlayingAll = false;
  let playRunId = 0;
  let activeEl = null;
  let arVoice = null;
  let audioEl = null;
  let toolbarEl = null;
  let hintEl = null;
  let playAllBtn = null;

  function showMsg(msg) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(showMsg._t);
    showMsg._t = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function ensureAudio() {
    if (!audioEl) {
      audioEl = $('dua-tts-audio');
      if (!audioEl) {
        audioEl = document.createElement('audio');
        audioEl.id = 'dua-tts-audio';
        audioEl.preload = 'none';
        audioEl.style.display = 'none';
        document.body.appendChild(audioEl);
      }
    }
    return audioEl;
  }

  function pickArabicVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = speechSynthesis.getVoices() || [];
    return (
      voices.find(v => /^ar[-_](SA|IQ|EG|AE|JO|KW)/i.test(v.lang)) ||
      voices.find(v => /^ar/i.test(v.lang)) ||
      null
    );
  }

  if ('speechSynthesis' in window) {
    arVoice = pickArabicVoice();
    speechSynthesis.onvoiceschanged = () => { arVoice = pickArabicVoice(); };
  }

  function pad3(n) {
    return String(n).padStart(3, '0');
  }

  function parseQuranRef(metaText, titleText) {
    const src = `${metaText || ''} ${titleText || ''}`;
    if (!src.includes('القرآن الكريم') && !src.includes('سورة')) return null;
    const m = src.match(/سورة\s+([^:]+?):\s*(\d+)(?:\s*-\s*(\d+))?/);
    if (!m) return null;
    const sName = m[1].trim();
    const surah = SURAH_MAP[sName];
    if (!surah) return null;
    const startAyah = Number(m[2]);
    const endAyah = m[3] ? Number(m[3]) : startAyah;
    return { surah, startAyah, endAyah };
  }

  function isWaqfSymbol(tok) {
    return /^[\u06D6-\u06ED۞۩۝ۚۖۗۘۙۜۛ،,.؛:!?()[\]«»—-]+$/.test(tok);
  }

  function stopAll() {
    playRunId++;
    isPlayingAll = false;
    if (audioEl) {
      audioEl.onended = null;
      audioEl.onerror = null;
      audioEl.pause();
      audioEl.currentTime = 0;
    }
    if ('speechSynthesis' in window) {
      try { speechSynthesis.cancel(); } catch {}
    }
    if (activeEl) {
      activeEl.classList.remove('is-speaking');
      activeEl = null;
    }
    document.querySelectorAll('#m-text .is-speaking').forEach(el => el.classList.remove('is-speaking'));
    if (playAllBtn) playAllBtn.textContent = '▶ تشغيل الكل';
  }

  function highlight(el) {
    if (activeEl) activeEl.classList.remove('is-speaking');
    activeEl = el;
    if (el) {
      el.classList.add('is-speaking');
      try { el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
    }
  }

  function pauseOtherPlayers() {
    ['quran-audio', 'ap-audio', 'practice-audio'].forEach(id => {
      const a = $(id);
      if (a && !a.paused) a.pause();
    });
  }

  function speakViaTTS(text, rate, runId, onDone) {
    if (!('speechSynthesis' in window)) {
      showMsg('جهازك لا يدعم نطق النصوص العربية غير القرآنية حالياً');
      if (onDone) onDone(false);
      return;
    }
    try {
      speechSynthesis.cancel();
      const clean = text.replace(/[\u06D6-\u06ED۞۩۝()]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!clean) { if (onDone) onDone(true); return; }
      const u = new SpeechSynthesisUtterance(clean);
      u.lang = 'ar-SA';
      u.rate = rate;
      if (!arVoice) arVoice = pickArabicVoice();
      if (arVoice) u.voice = arVoice;
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled && !speechSynthesis.speaking && runId === playRunId) {
          settled = true;
          showMsg('فعّل صوت اللغة العربية (Google TTS) في إعدادات الهاتف لسماع النطق');
          if (onDone) onDone(false);
        }
      }, 1400);
      u.onstart = () => clearTimeout(timer);
      u.onend = () => { clearTimeout(timer); if (!settled && runId === playRunId && onDone) { settled = true; onDone(true); } };
      u.onerror = () => { clearTimeout(timer); if (!settled && runId === playRunId && onDone) { settled = true; showMsg('تعذر تشغيل النطق الصوتي على هذا الجهاز'); onDone(false); } };
      speechSynthesis.speak(u);
    } catch {
      showMsg('تعذر تشغيل النطق الصوتي');
      if (onDone) onDone(false);
    }
  }

  function playUrlAudio(url, rate, runId, onDone, onFail) {
    const a = ensureAudio();
    pauseOtherPlayers();
    a.onended = () => { if (runId === playRunId && onDone) onDone(true); };
    a.onerror = () => { if (runId === playRunId && onFail) onFail(); };
    a.src = url;
    a.playbackRate = rate;
    a.play().catch(() => { if (runId === playRunId && onFail) onFail(); });
  }

  function playWord(wordText, el, qMeta) {
    stopAll();
    pauseOtherPlayers();
    const runId = playRunId;
    highlight(el);

    if (qMeta && qMeta.surah && qMeta.ayah && qMeta.wordIdx) {
      const url = `https://audio.qurancdn.com/wbw/${pad3(qMeta.surah)}_${pad3(qMeta.ayah)}_${pad3(qMeta.wordIdx)}.mp3`;
      playUrlAudio(
        url,
        speed,
        runId,
        () => highlight(null),
        () => speakViaTTS(wordText, speed, runId, () => highlight(null))
      );
      return;
    }
    speakViaTTS(wordText, speed, runId, () => highlight(null));
  }

  async function playAyahRecitation(surah, ayah, el, runId, onDone) {
    highlight(el);
    try {
      const res = await fetch(`https://api.alquran.cloud/v1/ayah/${surah}:${ayah}/ar.husary`);
      if (!res.ok) throw new Error('fetch');
      const json = await res.json();
      const url = json?.data?.audio;
      if (!url || runId !== playRunId) throw new Error('no-audio');
      playUrlAudio(url, speed, runId, onDone, () => speakViaTTS(el.textContent, speed, runId, onDone));
    } catch {
      if (runId !== playRunId) return;
      speakViaTTS(el.textContent, speed, runId, onDone);
    }
  }

  function playSentence(text, el, qAyah) {
    stopAll();
    pauseOtherPlayers();
    const runId = playRunId;
    if (qAyah && quranRef) {
      playAyahRecitation(quranRef.surah, qAyah, el, runId, () => highlight(null));
      return;
    }
    highlight(el);
    speakViaTTS(text, speed, runId, () => highlight(null));
  }

  function buildSentences(text) {
    if (quranRef && text.includes('۝')) {
      return text.split('۝').map(s => s.trim()).filter(Boolean).map((s, i) => ({
        text: s,
        qAyah: quranRef.startAyah + i <= quranRef.endAyah ? quranRef.startAyah + i : null
      }));
    }
    const lines = text.split(/\n+/).map(s => s.trim()).filter(Boolean);
    const result = [];
    lines.forEach(line => {
      if (quranRef && quranRef.startAyah === quranRef.endAyah) {
        result.push({ text: line, qAyah: quranRef.startAyah });
        return;
      }
      const parts = line.split(/(?<=[.،؛!؟])\s+/).map(s => s.trim()).filter(Boolean);
      parts.forEach(p => result.push({ text: p, qAyah: null }));
    });
    return result;
  }

  function renderText() {
    const box = $('m-text');
    if (!box) return;
    stopAll();

    if (toolbarEl) {
      toolbarEl.querySelectorAll('.dr-mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    }
    if (hintEl) {
      if (mode === 'word') {
        hintEl.textContent = quranRef
          ? 'اضغط على أي كلمة لسماع نطقها الحقيقي بتلاوة واضحة'
          : 'اضغط على أي كلمة لسماع نطقها';
        hintEl.style.display = 'block';
      } else if (mode === 'sentence') {
        hintEl.textContent = quranRef
          ? 'اضغط على أي آية/جملة لسماعها بتلاوة الشيخ الحصري (معلم)'
          : 'اضغط على أي جملة لسماع نطقها كاملاً';
        hintEl.style.display = 'block';
      } else {
        hintEl.style.display = 'none';
      }
    }

    if (mode === 'read') {
      box.classList.remove('dr-word-mode', 'dr-sent-mode');
      box.textContent = rawText;
      return;
    }

    if (mode === 'sentence') {
      box.classList.remove('dr-word-mode');
      box.classList.add('dr-sent-mode');
      box.innerHTML = '';
      const sents = buildSentences(rawText);
      sents.forEach(item => {
        const span = document.createElement('button');
        span.type = 'button';
        span.className = 'dr-sentence';
        span.dataset.qayah = item.qAyah || '';
        span.innerHTML = `<span class="dr-sent-ico" aria-hidden="true">🔊</span><span class="dr-sent-txt"></span>`;
        span.querySelector('.dr-sent-txt').textContent = item.text;
        span.addEventListener('click', () => playSentence(item.text, span, item.qAyah));
        box.appendChild(span);
      });
      return;
    }

    // mode === 'word'
    box.classList.remove('dr-sent-mode');
    box.classList.add('dr-word-mode');
    box.innerHTML = '';

    const segments = (quranRef && rawText.includes('۝')) ? rawText.split('۝') : [rawText];
    segments.forEach((seg, segIdx) => {
      const ayahNum = (quranRef && quranRef.startAyah + segIdx <= quranRef.endAyah) ? (quranRef.startAyah + segIdx) : null;
      const lines = seg.split('\n');
      let wCounter = 0;
      lines.forEach((line, lineIdx) => {
        const tokens = line.trim().split(/\s+/).filter(Boolean);
        tokens.forEach(tok => {
          if (isWaqfSymbol(tok)) {
            const sym = document.createElement('span');
            sym.className = 'dr-sym';
            sym.textContent = ` ${tok} `;
            box.appendChild(sym);
            return;
          }
          wCounter++;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'dr-word';
          btn.textContent = tok;
          const qMeta = (quranRef && ayahNum) ? { surah: quranRef.surah, ayah: ayahNum, wordIdx: wCounter } : null;
          btn.addEventListener('click', () => playWord(tok, btn, qMeta));
          box.appendChild(btn);
          box.appendChild(document.createTextNode(' '));
        });
        if (lineIdx < lines.length - 1) box.appendChild(document.createElement('br'));
      });
      if (segIdx < segments.length - 1) {
        const sep = document.createElement('span');
        sep.className = 'dr-ayah-sep';
        sep.textContent = ` ۝ `;
        box.appendChild(sep);
      }
    });
  }

  function playAllSequential() {
    if (isPlayingAll) { stopAll(); return; }
    if (mode !== 'sentence') {
      mode = 'sentence';
      renderText();
    }
    const items = Array.from(document.querySelectorAll('#m-text .dr-sentence'));
    if (!items.length) return;
    stopAll();
    pauseOtherPlayers();
    isPlayingAll = true;
    const runId = playRunId;
    if (playAllBtn) playAllBtn.textContent = '■ إيقاف';

    let i = 0;
    const next = () => {
      if (!isPlayingAll || runId !== playRunId) return;
      if (i >= items.length) {
        stopAll();
        return;
      }
      const el = items[i];
      const txt = el.querySelector('.dr-sent-txt')?.textContent || el.textContent;
      const qAyah = el.dataset.qayah ? Number(el.dataset.qayah) : null;
      i++;
      if (qAyah && quranRef) {
        playAyahRecitation(quranRef.surah, qAyah, el, runId, ok => {
          if (ok !== false) setTimeout(next, 220);
          else stopAll();
        });
      } else {
        highlight(el);
        speakViaTTS(txt, speed, runId, ok => {
          if (ok !== false) setTimeout(next, 240);
          else stopAll();
        });
      }
    };
    next();
  }

  function ensureToolbar() {
    if (toolbarEl) return;
    const mText = $('m-text');
    if (!mText) return;

    toolbarEl = document.createElement('div');
    toolbarEl.className = 'dr-toolbar';
    toolbarEl.innerHTML = `
      <div class="dr-modes" role="tablist" aria-label="وضع النطق">
        <button type="button" class="dr-mode-btn active" data-mode="read">قراءة</button>
        <button type="button" class="dr-mode-btn" data-mode="word">نطق كلمة</button>
        <button type="button" class="dr-mode-btn" data-mode="sentence">نطق جملة</button>
      </div>
      <div class="dr-actions">
        <button type="button" class="btn btn-sm btn-emerald" id="dr-play-all">▶ تشغيل الكل</button>
        <select id="dr-speed" class="btn btn-sm" style="width:auto" title="سرعة النطق">
          <option value="0.75">بطيء 0.75x</option>
          <option value="0.9" selected>عادي 0.9x</option>
          <option value="1.1">أسرع 1.1x</option>
        </select>
      </div>
    `;
    hintEl = document.createElement('div');
    hintEl.className = 'dr-hint';
    hintEl.style.display = 'none';

    mText.parentNode.insertBefore(toolbarEl, mText);
    mText.parentNode.insertBefore(hintEl, mText);

    playAllBtn = toolbarEl.querySelector('#dr-play-all');
    toolbarEl.querySelectorAll('.dr-mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.mode;
        renderText();
      });
    });
    playAllBtn.addEventListener('click', playAllSequential);
    toolbarEl.querySelector('#dr-speed').addEventListener('change', e => {
      speed = Number(e.target.value) || 0.9;
      if (audioEl) audioEl.playbackRate = speed;
    });
  }

  function onModalOpen() {
    ensureToolbar();
    const box = $('m-text');
    if (!box) return;
    rawText = box.textContent || '';
    quranRef = parseQuranRef($('m-meta')?.textContent, $('m-title')?.textContent);
    mode = 'read';
    renderText();
  }

  function init() {
    const modal = $('dua-modal');
    if (!modal) return;
    ensureToolbar();
    let wasOpen = modal.classList.contains('open');
    const mo = new MutationObserver(() => {
      const isOpen = modal.classList.contains('open');
      if (isOpen && !wasOpen) {
        onModalOpen();
      } else if (!isOpen && wasOpen) {
        stopAll();
        const box = $('m-text');
        if (box && rawText) { box.classList.remove('dr-word-mode', 'dr-sent-mode'); box.textContent = rawText; }
      }
      wasOpen = isOpen;
    });
    mo.observe(modal, { attributes: true, attributeFilter: ['class'] });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
