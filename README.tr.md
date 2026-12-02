# office-radio

**Radyo yayını gibi hissettiren ortak bir ofis müzik kutusu.**
Yerel ağdaki herkes YouTube / YouTube Music linki ekler (ya da sadece şarkı adını yazar),
şarkılar kişiler arasında adil sırayla döner ve tek bir bilgisayar onları hoparlöründen çalar:
jingle'lar, yumuşak geçişler, 3B plak rafı ve küçük bir yayıncı masasıyla.

Hesap yok, bulut yok, npm bağımlılığı yok: Node.js + [yt-dlp](https://github.com/yt-dlp/yt-dlp) + [ffmpeg](https://ffmpeg.org).

[English README →](README.md)

![Türkçe arayüz](docs/screenshot-listener-tr.jpg)

## Neden

Ortak ofiste müzik genelde iki şekilde biter: hoparlörü tek kişi yönetir ya da kimse bir şey açmaz.
office-radio herkese adil sıra verir: şarkısı en uzun süredir çalmayan kişi her zaman önce gelir,
yani biri on beş şarkı eklese de sıra kilitlenmez.

## Özellikler

**Herkes için (ağdaki her tarayıcı)**
- YouTube / YouTube Music linki yapıştır ya da şarkı adını yazıp arama sonuçlarından seç
- Tahmini çalma saatli adil sıra ("şarkın ~14:32'de çalacak")
- 3B plak rafı: solda çalınanlar, ortada kılıfından çıkan plak, sağda sıradakiler
- "Geç" oylaması (şarkıyı ekleyen kendi şarkısını hemen geçebilir)
- Müziğin basına ve tizine göre hareket eden arka plan ışık oyunu (herkes açıp kapatabilir)
- Bugünün DJ'leri, tek tıkla "tekrar ekle", Türkçe ve İngilizce arayüz

**Hoparlörlü bilgisayar için (çalar sayfası)**
- İki desteli yumuşak geçiş, şarkıların sessiz baş ve sonları otomatik atlanır
- Ses seviyesi eşitleme: şarkılar ve jingle'lar aynı yükseklikte çalar
- Jingle'lar: her N şarkıda bir, sonraki şarkının girişinin üstünde, saat başında ya da kartuş duvarından (1–9 tuşları)
- Anons için müziği kısan Konuş düğmesi
- Boşta mix: kimse istek atmadığında uzun mix'ler döner; istek gelince mix kısılır, sonra kaldığı yerden sürer
- Ölü hava bekçisi, ayarlar, yt-dlp güncelleme

## Gerekenler

- **Node.js 20+**
- **ffmpeg** (PATH'te ya da `./bin` içinde) — Windows: `winget install Gyan.FFmpeg`
- **yt-dlp** — `npm run setup` resmi sürümü `./bin` içine indirir

## Hızlı başlangıç

```sh
git clone https://github.com/h0z3/office-radio.git
cd office-radio
npm run setup
npm start
```

Aynı bilgisayarda **http://localhost:3240/player** sayfasını aç ve **Yayını başlat**'a bas. Bu sekme açık
kalmalı; sesi o çalar. Ofise **http://&lt;o-bilgisayarın-IP'si&gt;:3240/** linkini ver (çalar sayfası tam linki gösterir).

**Windows:** `install-windows.ps1` dosyasına sağ tıklayıp **PowerShell ile çalıştır** de. yt-dlp'yi indirir,
güvenlik duvarında portu **yalnız yerel ağa** açar ve masaüstüne kısayol koyar. Klasör ağ paylaşımında da durabilir.

## Ayarlar

`config.example.json` dosyasını `config.json` olarak kopyalayıp düzenle. Örneğin istasyon adını
`"stationName": "Ofis Radyosu"`, arayüz dilini `"language": "tr"` yapabilirsin. Tüm seçenekler
[İngilizce README'de](README.md#configuration). Yayın ayarları çalar sayfasından canlı değiştirilir.

## Bilmekte fayda var

- office-radio'yu ters vekil sunucunun (reverse proxy) arkasına koyma: çalar ve yönetim uçları
  `localhost`'a güvenir.
- YouTube'dan indirmek YouTube'un kullanım şartlarıyla çelişebilir; kullanım sorumluluğu sana ait.
- İş yerinde müzik yayını için ülkendeki telif kuruluşlarından lisans gerekebilir (Türkiye'de MESAM/MSG).

## Lisans

[MIT](LICENSE)
