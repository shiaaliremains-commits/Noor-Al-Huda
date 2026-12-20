(() => {
  'use strict';

  const TITLES = {
    'dhikr-select': 'اختر الذكر',
    'tasbih-sound-type': 'صوت النقرة عند التسبيح',
    'ap-speed': 'سرعة التشغيل',
    'reciter-select': 'اختر القارئ',
    'set-font': 'اختر الخط العربي',
    'pr-surah': 'اختر السورة للتدريب',
    'pr-reciter': 'اختر القارئ للتدريب',
    'pr-repeat': 'عدد مرات التكرار',
    'dr-speed': 'سرعة النطق'
  };

  let backdrop = null;
  let sheetTitle = null;
  let sheetList = null;
  let activeSelect = null;
  let activeBtn = null;

  function ensureSheet() {
    if (backdrop) return;
    backdrop = document.createElement('div');
    backdrop.id = 'lux-select-backdrop';
    backdrop.innerHTML = `
      <div class="lux-sheet" role="dialog" aria-modal="true">
        <div class="lux-handle"></div>
        <div class="lux-sheet-head">
          <h3 id="lux-sheet-title">اختر</h3>
          <button type="button" class="lux-close" aria-label="إغلاق">✕</button>
        </div>
        <div class="lux-sheet-list" id="lux-sheet-list"></div>
      </div>
    `;
    document.body.appendChild(backdrop);
    sheetTitle = backdrop.querySelector('#lux-sheet-title');
    sheetList = backdrop.querySelector('#lux-sheet-list');

    backdrop.addEventListener('click', e => {
      if (e.target === backdrop) closeSheet();
    });
    backdrop.querySelector('.lux-close').addEventListener('click', closeSheet);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && backdrop.classList.contains('open')) closeSheet();
    });
  }

  function closeSheet() {
    if (!backdrop) return;
    backdrop.classList.remove('open');
    activeSelect = null;
    activeBtn = null;
  }

  function getSelectedText(sel) {
    const opt = sel.options[sel.selectedIndex] || sel.options[0];
    return opt ? opt.textContent.trim() : 'اختر...';
  }

  function syncButton(sel, btn) {
    if (!sel || !btn) return;
    const label = btn.querySelector('.lux-btn-text');
    if (label) label.textContent = getSelectedText(sel);
  }

  function openSheet(sel, btn) {
    ensureSheet();
    activeSelect = sel;
    activeBtn = btn;
    sheetTitle.textContent = TITLES[sel.id] || sel.getAttribute('title') || 'اختر من القائمة';
    sheetList.innerHTML = '';

    Array.from(sel.options).forEach(opt => {
      const isSelected = opt.value === sel.value;
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'lux-option' + (isSelected ? ' selected' : '');
      item.innerHTML = `
        <span class="lux-opt-label"></span>
        <span class="lux-opt-check" aria-hidden="true">${isSelected ? '✓' : ''}</span>
      `;
      item.querySelector('.lux-opt-label').textContent = opt.textContent.trim();
      item.addEventListener('click', () => {
        if (navigator.vibrate) {
          try { navigator.vibrate(10); } catch {}
        }
        sel.value = opt.value;
        syncButton(sel, btn);
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        closeSheet();
      });
      sheetList.appendChild(item);
    });

    requestAnimationFrame(() => {
      backdrop.classList.add('open');
      const cur = sheetList.querySelector('.lux-option.selected');
      if (cur) cur.scrollIntoView({ block: 'center', behavior: 'auto' });
    });
  }

  function enhanceSelect(sel) {
    if (!sel || sel.dataset.luxEnhanced === '1') return;
    sel.dataset.luxEnhanced = '1';

    const isCompact = sel.classList.contains('btn-sm') && !sel.classList.contains('input-field');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = isCompact ? 'lux-select-btn lux-compact' : 'lux-select-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.innerHTML = `
      <span class="lux-btn-text"></span>
      <svg class="lux-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
    `;

    // نسخ أبعاد المرونة من العنصر الأصلي
    if (sel.style.flex) btn.style.flex = sel.style.flex;
    if (sel.style.minWidth) btn.style.minWidth = sel.style.minWidth;
    if (sel.style.maxWidth) btn.style.maxWidth = sel.style.maxWidth;
    if (sel.style.margin !== '') btn.style.margin = sel.style.margin;
    if (sel.style.width === 'auto') btn.style.width = 'auto';

    sel.style.display = 'none';
    sel.parentNode.insertBefore(btn, sel.nextSibling);
    syncButton(sel, btn);

    btn.addEventListener('click', () => openSheet(sel, btn));
    sel.addEventListener('change', () => syncButton(sel, btn));

    // مزامنة فورية إذا غيّر الكود قيمة select برمجياً
    const protoDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    if (protoDesc && protoDesc.get && protoDesc.set) {
      Object.defineProperty(sel, 'value', {
        configurable: true,
        get() { return protoDesc.get.call(this); },
        set(v) {
          protoDesc.set.call(this, v);
          syncButton(this, btn);
        }
      });
    }

    // مزامنة إذا أضيفت خيارات جديدة لاحقاً
    const optObs = new MutationObserver(() => syncButton(sel, btn));
    optObs.observe(sel, { childList: true, subtree: true, characterData: true });
  }

  function scanAll() {
    document.querySelectorAll('select').forEach(enhanceSelect);
  }

  function init() {
    ensureSheet();
    scanAll();
    // التقاط القوائم المنشأة ديناميكياً (مثل قسم تدريب التلاوة)
    const mo = new MutationObserver(muts => {
      for (const m of muts) {
        if (m.addedNodes && m.addedNodes.length) { scanAll(); break; }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
    setTimeout(scanAll, 300);
    setTimeout(scanAll, 900);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(init, 0));
  } else {
    setTimeout(init, 0);
  }
})();
