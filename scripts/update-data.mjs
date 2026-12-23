// Nöbetçi eczane listesini çekip data/pharmacies.json dosyasına yazar.
// Kaynak: CollectAPI "dutyPharmacy" (API anahtarı gerekir).
//   COLLECTAPI_KEY=xxxx node scripts/update-data.mjs
// Hangi il/ilçelerin çekileceği scripts/districts.json dosyasındadır.
// Herhangi bir istek başarısız olursa dosyaya HİÇBİR ŞEY yazılmaz (eksik/yanlış liste yerine
// eski liste kalır; arayüz eski listeyi "güncel olmayabilir" diye işaretler).

import { readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const API_BASE = process.env.API_BASE || 'https://api.collectapi.com';
const OUT = fileURLToPath(new URL('../data/pharmacies.json', import.meta.url));
const TARGETS = fileURLToPath(new URL('./districts.json', import.meta.url));

export function parseLoc(loc) {
  if (typeof loc !== 'string') return { lat: null, lon: null };
  const [lat, lon] = loc.split(',').map((s) => Number(s.trim()));
  const ok = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
    && !(lat === 0 && lon === 0);
  return ok ? { lat, lon } : { lat: null, lon: null };
}

export function normalize(item, il, ilce) {
  const { lat, lon } = parseLoc(item.loc);
  return {
    name: String(item.name ?? '').trim(),
    il,
    ilce: String(item.dist || ilce || '').trim(),
    address: String(item.address ?? '').trim(),
    phone: String(item.phone ?? '').trim(),
    lat,
    lon,
  };
}

// CollectAPI saniyede 1 istekle sınırlı; istekler arasında bekle.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GAP_MS = 1200;

async function fetchDistrict(key, il, ilce) {
  const url = `${API_BASE}/health/dutyPharmacy?ilce=${encodeURIComponent(ilce)}&il=${encodeURIComponent(il)}`;
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'content-type': 'application/json', authorization: `apikey ${key}` },
      });
      if (res.status === 429) { await sleep(1500); throw new Error('HTTP 429 (istek sınırı)'); }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      if (!body.success || !Array.isArray(body.result)) throw new Error('beklenmeyen yanıt biçimi');
      return body.result.map((r) => normalize(r, il, ilce)).filter((p) => p.name);
    } catch (e) {
      lastErr = e;
      await sleep(1000 * attempt);
    }
  }
  throw new Error(`${il}/${ilce}: ${lastErr.message}`);
}

// Tanı modu: farklı istek biçimlerini dener, ham yanıtın başını yazdırır (anahtar yazdırılmaz).
async function probe(key) {
  const tests = [
    { il: 'Ankara', ilce: 'Çankaya' },
    { il: 'ankara', ilce: 'cankaya' },
    { il: 'Ankara' },
    { il: 'ankara' },
  ];
  for (const t of tests) {
    await sleep(GAP_MS);
    const qs = new URLSearchParams(t).toString();
    const res = await fetch(`${API_BASE}/health/dutyPharmacy?${qs}`, {
      headers: { 'content-type': 'application/json', authorization: `apikey ${key}` },
    });
    const text = await res.text();
    console.log(`\n### ?${qs} -> HTTP ${res.status}\n${text.slice(0, 700)}`);
  }
}

async function main() {
  const key = process.env.COLLECTAPI_KEY;
  if (!key) throw new Error('COLLECTAPI_KEY ortam değişkeni tanımlı değil.');
  if (process.argv.includes('--probe')) return probe(key);
  const targets = JSON.parse(await readFile(TARGETS, 'utf8'));

  const all = [];
  const errors = [];
  for (const { il, ilce } of targets) {
    try {
      const rows = await fetchDistrict(key, il, ilce);
      console.log(`${il}/${ilce}: ${rows.length} eczane`);
      all.push(...rows);
      await sleep(GAP_MS);
    } catch (e) {
      errors.push(e.message);
    }
  }
  if (errors.length) throw new Error('Şu istekler başarısız, dosya yazılmadı:\n  ' + errors.join('\n  '));
  if (!all.length) throw new Error('Hiç eczane dönmedi, dosya yazılmadı.');

  const seen = new Set();
  const pharmacies = all.filter((p) => {
    const k = `${p.il}|${p.name}|${p.address}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });

  const doc = { meta: { source: 'collectapi', updated: new Date().toISOString() }, pharmacies };
  await writeFile(OUT + '.tmp', JSON.stringify(doc, null, 2) + '\n');
  await rename(OUT + '.tmp', OUT);
  console.log(`Yazıldı: ${pharmacies.length} eczane → data/pharmacies.json`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
