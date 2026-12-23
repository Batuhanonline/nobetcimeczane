'use strict';

const PAGE_SIZE = 8;
const STALE_HOURS = 30;       // nöbet listesi günlük değişir; bundan eskiyse uyar
const FAR_KM = 50;            // en yakın kayıt bundan uzaksa uyar

const $ = (sel) => document.querySelector(sel);
const els = {
  locate: $('#locate'), il: $('#il'), banners: $('#banners'), status: $('#status'),
  list: $('#list'), more: $('#more'), updated: $('#updated'),
};

const state = { data: null, pos: null, shown: PAGE_SIZE };

/* ---------- yardımcılar ---------- */

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (v !== undefined && v !== null) node.setAttribute(k, v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

function haversineKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

function formatDistance(km) {
  if (km < 1) return `${Math.round(km * 1000 / 10) * 10} m`;
  return `${km.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} km`;
}

const hasCoords = (p) => Number.isFinite(p.lat) && Number.isFinite(p.lon);

// Tek dokunuşla yol tarifi: Google Maps evrensel bağlantısı. Telefonda uygulama
// kuruluysa uygulamayı, değilse tarayıcıyı açar; çıkış noktası olarak mevcut konumu kullanır.
function directionsUrl(p) {
  const dest = hasCoords(p)
    ? `${p.lat},${p.lon}`
    : `${p.name} Eczanesi, ${p.address}, ${p.ilce}, ${p.il}`;
  return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' +
    encodeURIComponent(dest);
}

const telHref = (phone) => 'tel:' + String(phone).replace(/[^\d+]/g, '');

function setStatus(msg) { els.status.textContent = msg || ''; }

function addBanner(kind, msg) {
  els.banners.append(el('div', { class: `banner ${kind}`, role: kind === 'warn' ? 'alert' : null }, msg));
}

/* ---------- veri ---------- */

async function loadData() {
  const res = await fetch('data/pharmacies.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));
  const pharmacies = (json.pharmacies || []).map((p) => ({
    name: String(p.name || '').trim(),
    il: String(p.il || '').trim(),
    ilce: String(p.ilce || '').trim(),
    address: String(p.address || '').trim(),
    phone: String(p.phone || '').trim(),
    lat: num(p.lat),
    lon: num(p.lon),
  })).filter((p) => p.name);
  return { meta: json.meta || {}, pharmacies };
}

function renderMeta() {
  const { meta } = state.data;
  els.banners.replaceChildren();

  if (meta.source === 'sample') {
    addBanner('demo', 'ÖRNEK VERİ: Listedeki eczaneler gerçek değildir. Gerçek nöbet listesi için data/pharmacies.json dosyasını README’deki adımlarla güncelleyin.');
  }

  const updated = meta.updated ? new Date(meta.updated) : null;
  if (updated && !Number.isNaN(updated.getTime())) {
    els.updated.textContent = 'Liste güncelleme: ' +
      updated.toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
    const ageH = (Date.now() - updated.getTime()) / 36e5;
    if (meta.source !== 'sample' && ageH > STALE_HOURS) {
      addBanner('warn', 'Bu liste güncel olmayabilir. Gitmeden önce eczaneyi arayarak nöbetçi olduğunu doğrulayın.');
    }
  } else {
    els.updated.textContent = '';
  }
}

function fillProvinces() {
  const ils = [...new Set(state.data.pharmacies.map((p) => p.il).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'tr'));
  els.il.replaceChildren(
    el('option', { value: '' }, 'Konuma göre (tüm iller)'),
    ...ils.map((il) => el('option', { value: il }, il)),
  );
  els.il.disabled = false;
}

/* ---------- liste ---------- */

function currentList() {
  const il = els.il.value;
  let items = state.data.pharmacies.filter((p) => !il || p.il === il);
  items = items.map((p) => ({
    ...p,
    km: state.pos && hasCoords(p) ? haversineKm(state.pos, p) : null,
  }));
  items.sort((a, b) => {
    if (a.km !== null && b.km !== null) return a.km - b.km;
    if (a.km !== null) return -1;
    if (b.km !== null) return 1;
    return a.ilce.localeCompare(b.ilce, 'tr') || a.name.localeCompare(b.name, 'tr');
  });
  return items;
}

function card(p) {
  const place = [p.ilce, p.il].filter(Boolean).join(', ');
  const actions = el('div', { class: 'actions' },
    el('a', {
      class: 'btn btn-primary' + (p.phone ? '' : ' only'),
      href: directionsUrl(p), target: '_blank', rel: 'noopener',
      'aria-label': `${p.name} için yol tarifi al`,
    }, '🧭 Yol tarifi'),
  );
  if (p.phone) {
    actions.append(el('a', {
      class: 'btn btn-call', href: telHref(p.phone),
      'aria-label': `${p.name} eczanesini ara`,
    }, '📞 Ara'));
  }
  return el('li', { class: 'card' },
    el('div', { class: 'row' },
      el('h2', {}, p.name),
      p.km !== null ? el('span', { class: 'dist' }, formatDistance(p.km)) : null,
    ),
    place ? el('p', { class: 'loc' }, place) : null,
    p.address ? el('p', { class: 'addr' }, p.address) : null,
    actions,
  );
}

function render() {
  const items = currentList();
  els.list.replaceChildren();
  els.more.hidden = true;

  if (!state.pos && !els.il.value) {
    setStatus('Yakınınızdaki eczaneleri görmek için konumunuzu kullanın ya da bir il seçin.');
    return;
  }
  if (!items.length) {
    setStatus('Bu bölge için nöbetçi eczane kaydı bulunamadı.');
    return;
  }

  const visible = items.slice(0, state.shown);
  els.list.append(...visible.map(card));
  els.more.hidden = items.length <= visible.length;

  const nearest = items.find((p) => p.km !== null);
  if (state.pos && nearest && nearest.km > FAR_KM && !els.il.value) {
    setStatus(`Konumunuza yakın kayıt yok; en yakın nöbetçi eczane ${formatDistance(nearest.km)} uzakta (veri yalnızca bazı illeri kapsıyor olabilir).`);
  } else if (state.pos) {
    setStatus(`Konumunuza en yakın ${visible.length} nöbetçi eczane (${items.length} kayıt içinden):`);
  } else {
    setStatus(`${items.length} nöbetçi eczane:`);
  }
}

/* ---------- konum ---------- */

function locate() {
  if (!('geolocation' in navigator)) {
    setStatus('Bu tarayıcı konum özelliğini desteklemiyor. Lütfen aşağıdan il seçin.');
    return;
  }
  els.locate.disabled = true;
  setStatus('Konumunuz alınıyor…');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      els.locate.disabled = false;
      state.pos = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      state.shown = PAGE_SIZE;
      render();
    },
    (err) => {
      els.locate.disabled = false;
      const msg = {
        1: 'Konum izni verilmedi. Tarayıcı ayarlarından izin verebilir ya da il seçebilirsiniz.',
        2: 'Konumunuz belirlenemedi. Lütfen il seçin.',
        3: 'Konum alma zaman aşımına uğradı. Tekrar deneyin veya il seçin.',
      }[err.code] || 'Konum alınamadı. Lütfen il seçin.';
      setStatus(msg);
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
  );
}

async function autoLocateIfAllowed() {
  try {
    const perm = await navigator.permissions.query({ name: 'geolocation' });
    if (perm.state === 'granted') locate();
  } catch { /* Permissions API yoksa kullanıcı düğmeye basar */ }
}

/* ---------- başlangıç ---------- */

els.locate.addEventListener('click', locate);
els.il.addEventListener('change', () => { state.shown = PAGE_SIZE; render(); });
els.more.addEventListener('click', () => { state.shown += PAGE_SIZE; render(); });

(async function init() {
  setStatus('Nöbetçi eczane listesi yükleniyor…');
  try {
    state.data = await loadData();
  } catch (e) {
    setStatus('Nöbetçi eczane listesi yüklenemedi. İnternet bağlantınızı kontrol edip sayfayı yenileyin.');
    return;
  }
  renderMeta();
  fillProvinces();
  render();
  autoLocateIfAllowed();
})();
