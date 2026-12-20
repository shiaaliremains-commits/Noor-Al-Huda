// أداة دمج والتحقق ومنع تكرار الأدعية الموثقة (تدعم 5000+ دعاء)
// الاستخدام: node scripts/import-duas.js path/to/verified-duas.json
const fs = require('fs');
const path = require('path');

const inputFile = process.argv[2];
if (!inputFile) {
  console.log('الاستخدام: node scripts/import-duas.js <ملف_الأدعية_الموثقة.json>');
  console.log('الصيغة المطلوبة لكل عنصر: { title, text, source, attribution, category, section }');
  process.exit(1);
}

const targetPath = path.join(__dirname, '..', 'www', 'data', 'duas.json');
const existing = fs.existsSync(targetPath) ? JSON.parse(fs.readFileSync(targetPath, 'utf8')) : [];
const incoming = JSON.parse(fs.readFileSync(inputFile, 'utf8'));

function normalizeArabic(s) {
  return (s || '')
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

const seen = new Set(existing.map(d => normalizeArabic(d.text)));
let added = 0;
let skipped = 0;

for (const item of incoming) {
  if (!item.title || !item.text || !item.source) {
    skipped++;
    continue;
  }
  const key = normalizeArabic(item.text);
  if (key.length < 5 || seen.has(key)) {
    skipped++;
    continue;
  }
  seen.add(key);
  existing.push({
    id: 'dua_' + (existing.length + 1),
    title: String(item.title).trim(),
    text: String(item.text).trim(),
    source: String(item.source).trim(),
    attribution: String(item.attribution || 'مصدر إسلامي موثق').trim(),
    category: String(item.category || 'أدعية عامة').trim(),
    section: String(item.section || 'duas').trim()
  });
  added++;
}

fs.writeFileSync(targetPath, JSON.stringify(existing, null, 2), 'utf8');
console.log(`✅ تمت إضافة ${added} دعاء موثق | تم تجاهل ${skipped} (مكرر أو ناقص المصدر) | المجموع: ${existing.length}`);
