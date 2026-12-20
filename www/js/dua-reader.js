(() => {
  'use strict';

  const $ = id => document.getElementById(id);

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

  let mode = 'word'; // يبدأ واضحاً على نطق كلمة أو قراءة (حسب فتح الدعاء)
  let rawText = '';
  let quranRef = null;
  let alignedSegments = {}; // ayahNum -> { words: [...], offset: 0, prefixText: '' }
  let ayahCache = {};
  try { ayahCache = JSON.parse(localStorage.getItem('nur_ayah_align_v1') || '{}'); } catch {}

  let speed = 0.9;
  let isPlayingAll = false;
  let playRunId = 0;
  let rafId = null;
  let activeWordEl = null;
  let activeSentEl = null;
  let arVoice = null;
  let audioA = null;
  let audioB = null;
  let useA = true;
  let toolbarEl = null;
  let hintEl = null;
  let playAllBtn = null;
  let alignBusy = false;

  function showMsg(msg) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(showMsg._t);
    showMsg._t = setTimeout(() => t.classList.remove('show'), 2500);
  }

  function ensurePlayers() {
    if (!audioA) {
      audioA = $('dua-tts-audio');
      if (!audioA) {
        audioA = document.createElement('audio');
        audioA.id = 'dua-tts-audio';
        audioA.style.display = 'none';
        document.body.appendChild(audioA);
      }
    }
    if (!audioB) {
      audioB = document.createElement('audio');
      audioB.id = 'dua-tts-audio-buf';
      audioB.preload = 'auto';
      audioB.style.display = 'none';
      document.body.appendChild(audioB);
    }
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

  function pad3(n) { return String(n).padStart(3, '0'); }

  function skel(s) {
    return (s || '')
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u06DF-\u06E8\u06EA-\u06EC]/g, '')
      .replace(/[ٱأإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/[^\u0621-\u064A]/g, '');
  }

  function skelNoAlif(s) {
    return skel(s).replace(/ا/g, '');
  }

  function isWaqfToken(tok) {
    return skelNoAlif(tok).length === 0 && skel(tok).length === 0;
  }

  function tokenizeSpoken(text) {
    return (text || '')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter(t => t && !isWaqfToken(t));
  }

  function parseQuranRef(metaText, titleText) {
    const src = `${metaText || ''} ${titleText || ''}`;
    if (!src.includes('القرآن الكريم') && !src.includes('سورة')) return null;
    const m = src.match(/سورة\s+([^:]+?):\s*(\d+)(?:\s*-\s*(\d+))?/);
    if (!m) return null;
    const surah = SURAH_MAP[m[1].trim()];
    if (!surah) return null;
    const startAyah = Number(m[2]);
    const endAyah = m[3] ? Number(m[3]) : startAyah;
    return { surah, startAyah, endAyah };
  }

  function saveAyahCache() {
    try { localStorage.setItem('nur_ayah_align_v1', JSON.stringify(ayahCache)); } catch {}
  }

  async function fetchFullAyahWords(surah, ayah) {
    const key = `${surah}:${ayah}`;
    if (ayahCache[key] && Array.isArray(ayahCache[key]) && ayahCache[key].length) {
      return ayahCache[key];
    }
    const res = await fetch(`https://api.alquran.cloud/v1/ayah/${surah}:${ayah}/quran-uthmani`);
    if (!res.ok) throw new Error('ayah-fetch');
    const json = await res.json();
    let words = tokenizeSpoken(json?.data?.text || '');
    // في الآية 1 لغير الفاتحة والتوبة يضيف AlQuran Cloud البسملة أولاً بينما ملفات wbw تبدأ بعد البسملة
    if (surah !== 1 && surah !== 9 && ayah === 1 && words.length > 4) {
      if (skel(words[0]).includes('بسم') && skel(words[1]).includes('الله')) {
        words = words.slice(4);
      }
    }
    ayahCache[key] = words;
    saveAyahCache();
    return words;
  }

  // حساب الإزاحة الدقيقة لكلمات الدعاء داخل الآية الكاملة
  function findBestOffset(duaWords, ayahWords) {
    if (!duaWords.length || !ayahWords.length) return { offset: 0, matched: false };
    const dSk = duaWords.map(skel);
    const dNo = duaWords.map(skelNoAlif);
    const aSk = ayahWords.map(skel);
    const aNo = ayahWords.map(skelNoAlif);

    let bestStart = 0;
    let bestScore = -1;
    const maxStart = Math.max(0, aSk.length - dSk.length);

    for (let st = 0; st <= maxStart; st++) {
      let score = 0;
      for (let i = 0; i < dSk.length; i++) {
        if (dSk[i] === aSk[st + i]) score += 3;
        else if (dNo[i] === aNo[st + i]) score += 2;
        else if (aNo[st + i] && dNo[i] && (aNo[st + i].includes(dNo[i]) || dNo[i].includes(aNo[st + i]))) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        bestStart = st;
      }
    }
    const minAcceptable = Math.max(2, dSk.length);
    return { offset: bestStart, matched: bestScore >= minAcceptable };
  }

  async function ensureQuranAlignment() {
    if (!quranRef) return false;
    const segs = rawText.includes('۝') ? rawText.split('۝') : [rawText];
    alignBusy = true;
    try {
      for (let i = 0; i < segs.length; i++) {
        const ayahNum = quranRef.startAyah + i;
        if (ayahNum > quranRef.endAyah) break;
        const fullWords = await fetchFullAyahWords(quranRef.surah, ayahNum);
        const duaWords = tokenizeSpoken(segs[i]);
        const { offset, matched } = findBestOffset(duaWords, fullWords);
        alignedSegments[ayahNum] = {
          fullWords,
          offset: matched ? offset : 0,
          matched,
          prefixWords: matched && offset > 0 ? fullWords.slice(0, offset) : [],
          suffixWords: matched && offset + duaWords.length < fullWords.length ? fullWords.slice(offset + duaWords.length) : []
        };
      }
      return true;
    } catch {
      return false;
    } finally {
      alignBusy = false;
    }
  }

  function wordAudioUrl(surah, ayah, oneBasedIdx) {
    return `https://audio.qurancdn.com/wbw/${pad3(surah)}_${pad3(ayah)}_${pad3(oneBasedIdx)}.mp3`;
  }

  function pauseOtherPlayers() {
    ['quran-audio', 'ap-audio', 'practice-audio'].forEach(id => {
      const a = $(id);
      if (a && !a.paused) a.pause();
    });
  }

  function clearHighlights() {
    if (activeWordEl) { activeWordEl.classList.remove('is-speaking'); activeWordEl = null; }
    if (activeSentEl) { activeSentEl.classList.remove('is-speaking'); activeSentEl = null; }
    document.querySelectorAll('#m-text .is-speaking, #m-text .is-read').forEach(el => {
      el.classList.remove('is-speaking', 'is-read');
    });
  }

  function stopAll() {
    playRunId++;
    isPlayingAll = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    [audioA, audioB].forEach(a => {
      if (!a) return;
      a.onended = null;
      a.onerror = null;
      a.pause();
    });
    if ('speechSynthesis' in window) {
      try { speechSynthesis.cancel(); } catch {}
    }
    clearHighlights();
    if (playAllBtn) playAllBtn.textContent = '▶ تشغيل الكل';
  }

  function setSpeakingWord(el, markPrevRead = false) {
    if (activeWordEl && activeWordEl !== el) {
      activeWordEl.classList.remove('is-speaking');
      if (markPrevRead) activeWordEl.classList.add('is-read');
    }
    activeWordEl = el;
    if (el) {
      el.classList.remove('is-read');
      el.classList.add('is-speaking');
      try { el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
    }
  }

  function setSpeakingSent(el) {
    if (activeSentEl && activeSentEl !== el) activeSentEl.classList.remove('is-speaking');
    activeSentEl = el;
    if (el) {
      el.classList.add('is-speaking');
      try { el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
    }
  }

  function speakViaTTS(text, rate, runId, onBoundaryWord, onDone) {
    if (!('speechSynthesis' in window)) {
      showMsg('جهازك لا يدعم نطق النصوص غير القرآنية حالياً');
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

      if (onBoundaryWord) {
        u.onboundary = ev => {
          if (runId !== playRunId || ev.name !== 'word') return;
          onBoundaryWord(ev.charIndex);
        };
      }
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled && !speechSynthesis.speaking && runId === playRunId) {
          settled = true;
          showMsg('فعّل صوت اللغة العربية (Google TTS) من إعدادات الهاتف');
          if (onDone) onDone(false);
        }
      }, 1500);
      u.onstart = () => clearTimeout(timer);
      u.onend = () => { clearTimeout(timer); if (!settled && runId === playRunId && onDone) { settled = true; onDone(true); } };
      u.onerror = () => { clearTimeout(timer); if (!settled && runId === playRunId && onDone) { settled = true; onDone(false); } };
      speechSynthesis.speak(u);
    } catch {
      if (onDone) onDone(false);
    }
  }

  // حساب وزن كل كلمة لتوزيع وقت القراءة المتصلة بدقة طبيعية
  function wordWeight(w) {
    let wt = Math.max(1.8, skel(w).length * 0.95);
    if (/[َُِ]/.test(w)) wt += 0.3;
    if (/[ّ]/.test(w)) wt += 0.55;
    if (/[اوىٰ]/.test(w)) wt += 0.45;
    return wt;
  }

  function startWeightedHighlight(audio, wordEls, runId, startRatio = 0, endRatio = 1) {
    if (!wordEls || !wordEls.length) return;
    const weights = wordEls.map(el => wordWeight(el.textContent));
    const totalW = weights.reduce((a, b) => a + b, 0) || 1;
    let cum = 0;
    const bounds = weights.map(w => { const b = cum / totalW; cum += w; return b; });

    const tick = () => {
      if (runId !== playRunId || audio.paused) return;
      const dur = audio.duration || 0;
      if (dur > 0) {
        const rawPct = audio.currentTime / dur;
        if (rawPct >= startRatio && rawPct <= endRatio) {
          const localPct = (rawPct - startRatio) / Math.max(0.01, endRatio - startRatio);
          let idx = 0;
          for (let i = 0; i < bounds.length; i++) {
            if (localPct >= bounds[i]) idx = i;
          }
          setSpeakingWord(wordEls[idx], true);
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tick);
  }

  async function playSingleWord(el, qMeta) {
    stopAll();
    pauseOtherPlayers();
    ensurePlayers();
    const runId = playRunId;

    if (qMeta && qMeta.surah && qMeta.ayah) {
      if (!alignedSegments[qMeta.ayah]) {
        if (hintEl) { hintEl.textContent = 'جارٍ مطابقة موضع الكلمة في المصحف...'; hintEl.style.display = 'block'; }
        await ensureQuranAlignment();
        if (runId !== playRunId) return;
        updateHint();
      }
      const seg = alignedSegments[qMeta.ayah];
      const realIdx = (seg ? seg.offset : 0) + qMeta.localIdx;
      setSpeakingWord(el, false);
      const url = wordAudioUrl(qMeta.surah, qMeta.ayah, realIdx);
      const a = audioA;
      a.onended = () => { if (runId === playRunId) el.classList.remove('is-speaking'); };
      a.onerror = () => {
        if (runId !== playRunId) return;
        speakViaTTS(el.textContent, speed, runId, null, () => el.classList.remove('is-speaking'));
      };
      a.src = url;
      a.playbackRate = speed;
      a.play().catch(() => {
        if (runId !== playRunId) return;
        speakViaTTS(el.textContent, speed, runId, null, () => el.classList.remove('is-speaking'));
      });
      return;
    }

    setSpeakingWord(el, false);
    speakViaTTS(el.textContent, speed, runId, null, () => el.classList.remove('is-speaking'));
  }

  // تشغيل متسلسل كلمة بكلمة بتحميل مسبق سريع (بدون أي كلمة خارج الدعاء!)
  async function playWordsSequentially(wordEls, startIndex = 0) {
    stopAll();
    pauseOtherPlayers();
    ensurePlayers();
    if (!wordEls.length) return;

    isPlayingAll = true;
    const runId = playRunId;
    if (playAllBtn) playAllBtn.textContent = '■ إيقاف';

    if (quranRef) {
      const needAlign = !Object.keys(alignedSegments).length;
      if (needAlign) {
        if (hintEl) { hintEl.textContent = 'جارٍ مطابقة مواضع الكلمات بدقة...'; hintEl.style.display = 'block'; }
        await ensureQuranAlignment();
        if (runId !== playRunId) return;
        updateHint();
      }
    }

    const getUrlForEl = el => {
      const s = Number(el.dataset.surah || 0);
      const ay = Number(el.dataset.ayah || 0);
      const li = Number(el.dataset.lidx || 0);
      if (!s || !ay || !li) return null;
      const seg = alignedSegments[ay];
      return wordAudioUrl(s, ay, (seg ? seg.offset : 0) + li);
    };

    let idx = startIndex;
    const step = () => {
      if (!isPlayingAll || runId !== playRunId) return;
      if (idx >= wordEls.length) {
        setTimeout(() => { if (runId === playRunId) stopAll(); }, 300);
        return;
      }
      const el = wordEls[idx];
      const url = getUrlForEl(el);
      const cur = useA ? audioA : audioB;
      const nxt = useA ? audioB : audioA;
      useA = !useA;

      setSpeakingWord(el, true);

      // تحميل الكلمة القادمة مسبقاً في الخلفية لعدم وجود تقطيع
      const nextEl = wordEls[idx + 1];
      if (nextEl) {
        const nextUrl = getUrlForEl(nextEl);
        if (nextUrl && nxt.src !== nextUrl) {
          nxt.src = nextUrl;
          try { nxt.load(); } catch {}
        }
      }

      idx++;
      if (url) {
        cur.onended = () => { if (runId === playRunId) step(); };
        cur.onerror = () => {
          if (runId !== playRunId) return;
          speakViaTTS(el.textContent, speed, runId, null, () => step());
        };
        if (cur.src !== url) cur.src = url;
        cur.playbackRate = speed;
        cur.play().catch(() => {
          if (runId !== playRunId) return;
          speakViaTTS(el.textContent, speed, runId, null, () => step());
        });
      } else {
        speakViaTTS(el.textContent, speed, runId, null, () => step());
      }
    };
    step();
  }

  async function playSentenceWithGlow(sentEl, qAyah, runId, onDone) {
    ensurePlayers();
    pauseOtherPlayers();
    setSpeakingSent(sentEl);
    const wordEls = Array.from(sentEl.querySelectorAll('.dr-sw'));

    if (qAyah && quranRef) {
      if (!alignedSegments[qAyah]) await ensureQuranAlignment();
      if (runId !== playRunId) return;

      const seg = alignedSegments[qAyah];
      const allSpanEls = Array.from(sentEl.querySelectorAll('.dr-sw'));
      const prefixCount = sentEl.querySelectorAll('.dr-sw-prefix').length;
      const totalAyahWords = (seg && seg.fullWords.length) ? seg.fullWords.length : allSpanEls.length;
      const startRatio = (prefixCount > 0 || !seg || !seg.matched) ? 0 : (seg.offset / Math.max(1, totalAyahWords));
      const endRatio = (prefixCount > 0 || !seg || !seg.matched)
        ? 1
        : Math.min(1, (seg.offset + wordEls.length) / Math.max(1, totalAyahWords));

      try {
        const res = await fetch(`https://api.alquran.cloud/v1/ayah/${quranRef.surah}:${qAyah}/ar.husary`);
        if (!res.ok) throw new Error('husary');
        const json = await res.json();
        const url = json?.data?.audio;
        if (!url || runId !== playRunId) throw new Error('no-url');
        const a = audioA;
        a.onended = () => {
          if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
          if (runId === playRunId && onDone) onDone(true);
        };
        a.onerror = () => {
          if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
          if (runId === playRunId && onDone) onDone(false);
        };
        a.src = url;
        a.playbackRate = speed;
        await a.play();
        // تتبع حي على كل كلمات الآية المعروضة (بما فيها سياق البداية إن ظهر)
        const targetWords = prefixCount > 0 ? allSpanEls : wordEls;
        startWeightedHighlight(a, targetWords, runId, prefixCount > 0 ? 0 : startRatio, prefixCount > 0 ? 1 : endRatio);
        return;
      } catch {
        if (runId !== playRunId) return;
      }
    }

    // fallback أو أدعية غير قرآنية عبر TTS مع تلوين كل كلمة لحظياً
    const fullStr = wordEls.map(w => w.textContent).join(' ');
    const charStarts = [];
    let pos = 0;
    wordEls.forEach(w => { charStarts.push(pos); pos += w.textContent.length + 1; });

    if (wordEls.length) setSpeakingWord(wordEls[0], false);
    speakViaTTS(
      fullStr,
      speed,
      runId,
      charIndex => {
        let hit = 0;
        for (let i = 0; i < charStarts.length; i++) {
          if (charIndex >= charStarts[i]) hit = i;
        }
        setSpeakingWord(wordEls[hit], true);
      },
      ok => { if (onDone) onDone(ok); }
    );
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

  function updateHint() {
    if (!hintEl) return;
    if (mode === 'word') {
      hintEl.textContent = quranRef
        ? 'اضغط على أي كلمة لنطقها بدقة، أو اضغط «تشغيل الكل» مع توهج الكلمات لحظياً'
        : 'اضغط على أي كلمة لسماع نطقها';
      hintEl.style.display = 'block';
    } else if (mode === 'sentence') {
      hintEl.textContent = quranRef
        ? 'تلاوة الشيخ الحصري (معلم) — تتوهج الكلمة ذهبياً عند وصول القارئ إليها'
        : 'اضغط على أي جملة لسماعها مع تتبع الكلمات لحظياً';
      hintEl.style.display = 'block';
    } else {
      hintEl.style.display = 'none';
    }
  }

  function renderText() {
    const box = $('m-text');
    if (!box) return;
    stopAll();

    if (toolbarEl) {
      toolbarEl.querySelectorAll('.dr-mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
    }
    updateHint();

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
        const card = document.createElement('div');
        card.className = 'dr-sentence';
        card.setAttribute('role', 'button');
        card.setAttribute('tabindex', '0');
        card.dataset.qayah = item.qAyah || '';

        const body = document.createElement('div');
        body.className = 'dr-sent-txt';

        // إظهار سياق بداية الآية بخط خافت إذا كان الدعاء يبدأ من وسط الآية
        const seg = item.qAyah ? alignedSegments[item.qAyah] : null;
        if (seg && seg.prefixWords && seg.prefixWords.length) {
          const pre = document.createElement('div');
          pre.className = 'dr-prefix-wrap';
          const lbl = document.createElement('small');
          lbl.textContent = 'بداية الآية: ';
          pre.appendChild(lbl);
          seg.prefixWords.forEach(pw => {
            const sp = document.createElement('span');
            sp.className = 'dr-sw dr-sw-prefix';
            sp.textContent = pw;
            pre.appendChild(sp);
            pre.appendChild(document.createTextNode(' '));
          });
          body.appendChild(pre);
        }

        const mainWrap = document.createElement('div');
        tokenizeSpoken(item.text).forEach(tok => {
          const sp = document.createElement('span');
          sp.className = 'dr-sw';
          sp.textContent = tok;
          mainWrap.appendChild(sp);
          mainWrap.appendChild(document.createTextNode(' '));
        });
        body.appendChild(mainWrap);

        const ico = document.createElement('span');
        ico.className = 'dr-sent-ico';
        ico.textContent = '🔊';
        card.appendChild(ico);
        card.appendChild(body);

        card.addEventListener('click', () => {
          stopAll();
          const runId = playRunId;
          playSentenceWithGlow(card, item.qAyah, runId, () => setTimeout(() => { if (runId === playRunId) clearHighlights(); }, 350));
        });
        box.appendChild(card);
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
      let localCounter = 0;

      lines.forEach((line, lineIdx) => {
        const tokens = line.trim().split(/\s+/).filter(Boolean);
        tokens.forEach(tok => {
          if (isWaqfToken(tok)) {
            const sym = document.createElement('span');
            sym.className = 'dr-sym';
            sym.textContent = ` ${tok} `;
            box.appendChild(sym);
            return;
          }
          localCounter++;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'dr-word';
          btn.textContent = tok;
          if (quranRef && ayahNum) {
            btn.dataset.surah = quranRef.surah;
            btn.dataset.ayah = ayahNum;
            btn.dataset.lidx = localCounter;
          }
          const qMeta = (quranRef && ayahNum) ? { surah: quranRef.surah, ayah: ayahNum, localIdx: localCounter } : null;
          btn.addEventListener('click', () => playSingleWord(btn, qMeta));
          box.appendChild(btn);
          box.appendChild(document.createTextNode(' '));
        });
        if (lineIdx < lines.length - 1) box.appendChild(document.createElement('br'));
      });

      if (segIdx < segments.length - 1) {
        const sep = document.createElement('span');
        sep.className = 'dr-ayah-sep';
        sep.textContent = ' ۝ ';
        box.appendChild(sep);
      }
    });
  }

  function playAllAction() {
    if (isPlayingAll) { stopAll(); return; }
    if (mode === 'word') {
      const wEls = Array.from(document.querySelectorAll('#m-text .dr-word'));
      playWordsSequentially(wEls, 0);
      return;
    }
    if (mode !== 'sentence') {
      mode = 'sentence';
      renderText();
    }
    const items = Array.from(document.querySelectorAll('#m-text .dr-sentence'));
    if (!items.length) return;
    stopAll();
    isPlayingAll = true;
    const runId = playRunId;
    if (playAllBtn) playAllBtn.textContent = '■ إيقاف';

    let i = 0;
    const next = () => {
      if (!isPlayingAll || runId !== playRunId) return;
      if (i >= items.length) { setTimeout(() => { if (runId === playRunId) stopAll(); }, 350); return; }
      const el = items[i++];
      const qAyah = el.dataset.qayah ? Number(el.dataset.qayah) : null;
      playSentenceWithGlow(el, qAyah, runId, ok => {
        if (ok !== false) setTimeout(next, 260);
        else stopAll();
      });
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
        <button type="button" class="dr-mode-btn" data-mode="read">قراءة</button>
        <button type="button" class="dr-mode-btn active" data-mode="word">نطق كلمة</button>
        <button type="button" class="dr-mode-btn" data-mode="sentence">نطق جملة</button>
      </div>
      <div class="dr-actions">
        <button type="button" class="btn btn-sm btn-emerald" id="dr-play-all">▶ تشغيل الكل</button>
        <select id="dr-speed" class="btn btn-sm" style="width:auto" title="سرعة النطق">
          <option value="0.75">بطيء 0.75x</option>
          <option value="0.9" selected>عادي 0.9x</option>
          <option value="1.05">أسرع 1.05x</option>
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
    playAllBtn.addEventListener('click', playAllAction);
    toolbarEl.querySelector('#dr-speed').addEventListener('change', e => {
      speed = Number(e.target.value) || 0.9;
      if (audioA) audioA.playbackRate = speed;
      if (audioB) audioB.playbackRate = speed;
    });
  }

  async function onModalOpen() {
    ensureToolbar();
    const box = $('m-text');
    if (!box) return;
    rawText = box.textContent || '';
    quranRef = parseQuranRef($('m-meta')?.textContent, $('m-title')?.textContent);
    alignedSegments = {};
    mode = 'read';
    renderText();

    if (quranRef) {
      // مطابقة الآية في الخلفية فوراً حتى تكون أرقام الكلمات جاهزة بدقة 100%
      await ensureQuranAlignment();
      if (mode === 'sentence' && $('dua-modal')?.classList.contains('open') && !isPlayingAll) {
        renderText();
      }
    }
  }

  function init() {
    const modal = $('dua-modal');
    if (!modal) return;
    ensureToolbar();
    let wasOpen = modal.classList.contains('open');
    const mo = new MutationObserver(() => {
      const isOpen = modal.classList.contains('open');
      if (isOpen && !wasOpen) onModalOpen();
      else if (!isOpen && wasOpen) {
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
