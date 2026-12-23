# Nöbetçi Eczane

Konumunuza en yakın nöbetçi eczaneleri gösteren, telefonlara göre tasarlanmış statik site.
Her kartta **Yol tarifi** (Google Maps, mevcut konumdan) ve **Ara** düğmesi bulunur.

Derleme adımı yok: `index.html`, `style.css`, `app.js` ve `data/pharmacies.json`.

## Yerelde çalıştırma

```sh
python3 -m http.server 8000   # sonra http://localhost:8000
```

Tarayıcı konum izni yalnızca `https://` veya `localhost` üzerinde çalışır.

## GitHub Pages ile yayınlama

1. Değişiklikleri `main` dalına alın (iş akışları yalnızca varsayılan daldan çalışır).
2. **Settings → Pages → Build and deployment → Source: GitHub Actions** seçin.
3. `GitHub Pages'e yayınla` iş akışı `main`’e her push’ta ve her veri güncellemesinden sonra siteyi yeniler
   (Actions sekmesinden **Run workflow** ile elle de başlatılabilir). Adres: `https://<kullanıcı>.github.io/nobetcimeczane/`

> Özel (private) depolarda Pages yalnızca ücretli GitHub planlarında (Pro/Team/Enterprise) kullanılabilir.

## Gerçek veri

`data/pharmacies.json` şu an **sahte örnek veri** içerir (sayfada kırmızı uyarıyla işaretlidir).
Gerçek veri için:

1. [CollectAPI](https://collectapi.com) üzerinden “Nöbetçi Eczane” API anahtarı alın.
2. `scripts/districts.json` içine takip etmek istediğiniz il/ilçeleri yazın.
3. GitHub deposunda **Settings → Secrets → Actions** altına `COLLECTAPI_KEY` ekleyin.
4. `Nöbetçi listesini güncelle` iş akışı her gün 09:10’da (TSİ) listeyi yenileyip commit eder;
   elle başlatmak için Actions sekmesinden **Run workflow**.

Yerelde denemek için: `COLLECTAPI_KEY=... node scripts/update-data.mjs` (Node 18+).

> Not: Betik, CollectAPI’nin belgelenmiş yanıt biçimine (`name, dist, address, phone, loc`) göre yazıldı ve
> sahte bir yerel sunucuyla sınandı; gerçek API ile henüz denenmedi. Başka bir kaynak kullanacaksanız
> yalnızca `scripts/update-data.mjs` içindeki `normalize` işlevini uyarlamanız yeterli.

### Veri biçimi

```json
{
  "meta": { "source": "collectapi", "updated": "2026-12-23T06:10:00.000Z" },
  "pharmacies": [
    { "name": "…", "il": "Ankara", "ilce": "Çankaya", "address": "…", "phone": "0312 …", "lat": 39.92, "lon": 32.85 }
  ]
}
```

`lat/lon` boş olabilir; bu durumda yol tarifi adres metniyle aranır ve kart listenin sonuna düşer.
`meta.updated` 30 saatten eskiyse arayüz “liste güncel olmayabilir” uyarısı gösterir.
