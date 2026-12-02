<p align="center">
  <img src="docs/banner.jpg" alt="office-radio — radyo yayını gibi hissettiren ortak ofis müzik kutusu" width="100%">
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT lisansı" src="https://img.shields.io/badge/lisans-MIT-ec4e30?style=flat-square"></a>
  <img alt="Node.js 20+" src="https://img.shields.io/badge/node-%E2%89%A5%2020-5cc48a?style=flat-square&logo=node.js&logoColor=white">
  <img alt="Sıfır npm bağımlılığı" src="https://img.shields.io/badge/npm%20ba%C4%9F%C4%B1ml%C4%B1l%C4%B1%C4%9F%C4%B1-0-e6b04a?style=flat-square">
  <img alt="Windows, macOS, Linux" src="https://img.shields.io/badge/%C3%A7al%C4%B1%C5%9F%C4%B1r-Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-7a3cff?style=flat-square">
</p>

<p align="center">
  <b><a href="#özellikler">Özellikler</a></b> ·
  <b><a href="#hızlı-başlangıç">Hızlı başlangıç</a></b> ·
  <b><a href="#ayarlar">Ayarlar</a></b> ·
  <b><a href="README.md">English</a></b>
</p>

**Radyo yayını gibi hissettiren ortak bir ofis müzik kutusu.**
Yerel ağdaki herkes YouTube / YouTube Music linki ekler (ya da sadece şarkı adını yazar),
şarkılar kişiler arasında adil sırayla döner ve tek bir bilgisayar onları hoparlöründen çalar:
jingle'lar, yumuşak geçişler, 3B plak rafı ve küçük bir yayıncı masasıyla.

Hesap yok, bulut yok, npm bağımlılığı yok: Node.js + [yt-dlp](https://github.com/yt-dlp/yt-dlp) + [ffmpeg](https://ffmpeg.org).

<p align="center">
  <img src="docs/demo.gif" alt="Plak rafında gezinme; arka plandaki ışıklar müziğe göre hareket ediyor" width="100%">
</p>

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
- İsteğe bağlı **YouTube oynatıcısı modu**: indirme yok, klip doğrudan plak kapağında çalar

## İki çalma yolu: indirerek ya da YouTube oynatıcısıyla

Çalar sayfasında **Ayarlar → Şarkılar nereden çalsın** ile seç ya da `config.json` içinde `"source"` ayarla.
İstediğin an değiştirebilirsin; çalan şarkı başladığı gibi biter.

| | **İndirerek** (varsayılan) | **YouTube oynatıcısı** |
|---|---|---|
| Nasıl | yt-dlp şarkının sesini kaydeder, çalar dosyayı çalar | Hiçbir şey indirilmez; resmi YouTube oynatıcısı klibi **plak kapağında** çalar |
| Ses | Eşit ses seviyesi, yumuşak geçiş, sessiz baş/sonlar atlanır | İki YouTube oynatıcısı arasında geçiş; ses seviyesi YouTube'un |
| Işık oyunu | Ritme göre (ritim haritası) | Düzenli bir nabız (analiz edilecek ses yok) |
| Yeni istekler | İnince çalar (genelde saniyeler) | Hemen çalabilir |
| Dinleyici sayfası | Kapakta albüm görseli | Klip, sessiz ve senkron (herkes kapatabilir) |
| Dikkat | İndirmek YouTube kullanım şartlarıyla çelişebilir | Her bilgisayarda internet gerekir; YouTube reklam gösterebilir; dışarıda oynatılmasına izin verilmeyen videolar geçilir |

YouTube modunda yt-dlp yalnız başlıkları okumak ve arama için kullanılır; ses indirilmez.

## Ekran görüntüleri

<table>
  <tr>
    <td width="66%"><img src="docs/screenshot-listener-tr.jpg" alt="Dinleyici sayfası"><br><sub><b>Dinleyici sayfası</b> — plak rafı, çalma saatli sıra, günün DJ'leri ve paylaşım kutusu</sub></td>
    <td rowspan="2" width="34%"><img src="docs/screenshot-mobile.jpg" alt="Telefonda dinleyici sayfası"><br><sub><b>Telefonda</b> — tek sütun, aynı özellikler</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshot-search.jpg" alt="Arama sonuçları"><br><sub><b>Arama</b> — link yoksa şarkı adını yaz, sonuçtan seç</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshot-player.jpg" alt="Çalar sayfası"><br><sub><b>Çalar sayfası</b> — kartuş duvarı (1–9 tuşları), Konuş, sıradaki jingle, ayarlar</sub></td>
    <td><img src="docs/screenshot-gate.jpg" alt="İsim ekranı"><br><sub><b>Giriş</b> — sadece bir isim yeterli</sub></td>
  </tr>
</table>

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
- YouTube'dan indirmek YouTube'un kullanım şartlarıyla çelişebilir; YouTube oynatıcısı modu indirme yapmaz. Kullanım sorumluluğu sana ait.
- İş yerinde müzik yayını için ülkendeki telif kuruluşlarından lisans gerekebilir (Türkiye'de MESAM/MSG).

## Emeği geçenler

Ekran görüntülerindeki kapaklar [Blender Foundation açık filmlerinden](https://studio.blender.org/films/)
alındı (Creative Commons Attribution, © Blender Foundation).

## Lisans

[MIT](LICENSE)
