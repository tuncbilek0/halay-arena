# HalayArena

*English: [README.md](README.md)*

**TikTok LIVE için 3D, gerçek zamanlı ve etkileşimli halay / düğün platformu.**

İzleyiciler yoruma `HALAY` yazınca kendi adlarıyla 3D bir karakter olarak halaya katılır. Hediyeler özel danslar, toplu figürler, davul-zurna şovları, halay başlığı ve sahne şovları tetikler. İkinci oyun modu **Halat çekme**de izleyiciler `KIRMIZI` ya da `MAVİ` yazarak takım seçer; yorum, beğeni ve hediyeleriyle takımlarının ipi çekmesine güç verir. Üçüncü mod **Ankara havası**nda `OYNA` yazanlar halkaya girip eğilerek alkış çalar, ortada iki kişi tahta kaşıklarla oynar; hediye gönderen ortaya çıkar. Dördüncü mod **Kâbe tavafı**nda `TAVAF` yazanlar ihramlı birer hacı olarak Kâbe'yi tavaf eder; şavt sayıları isimlerinde görünür. Beşinci mod **Şeytan taşlama**da `TAŞLA` yazanlar Cemerat köprüsünde sırayla Küçük, Orta ve Akabe cemrelerine yedişer taş atar. Altıncı mod **Çuval yarışı**nda `YARIŞ` yazanlar çuvala girip kulvarlara dizilir; beğeni, yorum ve hediyeleriyle zıplayarak bitiş çizgisine koşar, ilk üç kürsüye çıkar. Yedinci mod **Bilek güreşi** halat çekmenin takımlarını kullanır: her takımın en çok güç veren izleyicisi masaya oturur, beğeni ve hediyeler bileği karşı tarafa yatırır. Yayıncı her şeyi tarayıcıdaki yönetim panelinden yönetir; oyunlar arasında tek tıkla geçer. Yayın görüntüsü ayrı bir sayfadır ve OBS veya TikTok LIVE Studio'ya tarayıcı kaynağı olarak eklenir.

| Dikey yayın (TikTok 9:16) | Yatay, gece, ışıma | Kına gecesi |
|---|---|---|
| ![Dikey yayın](docs/screenshots/04-dikey-yayin-gece.jpg) | ![Köy düğünü gece](docs/screenshots/05-yatay-koy-gece-isima.jpg) | ![Kına gecesi](docs/screenshots/09-kina-gecesi.jpg) |

| Halat çekme (dikey) | Halat çekme (yatay) | Ankara havası (dikey) |
|---|---|---|
| ![Halat çekme dikey](docs/screenshots/13-halat-dikey.jpg) | ![Halat çekme yatay](docs/screenshots/14-halat-yatay.jpg) | ![Ankara havası](docs/screenshots/15-ankara-dikey.jpg) |

| Kâbe tavafı (dikey) | Kâbe tavafı (yakın plan) | Şeytan taşlama (dikey) |
|---|---|---|
| ![Kâbe tavafı](docs/screenshots/16-tavaf-dikey.jpg) | ![Kâbe tavafı yakın](docs/screenshots/17-tavaf-yakin.jpg) | ![Şeytan taşlama](docs/screenshots/18-seytan-taslama-dikey.jpg) |

| Şeytan taşlama (yatay) | Çuval yarışı (yatay) |
|---|---|
| ![Şeytan taşlama yatay](docs/screenshots/19-seytan-taslama-yatay.jpg) | ![Çuval yarışı yatay](docs/screenshots/21-cuval-yatay-yaris.jpg) |

| Çuval yarışı: başlangıç (dikey) | Çuval yarışı: kürsü (dikey) |
|---|---|
| ![Çuval yarışı başlangıç](docs/screenshots/20-cuval-dikey-baslangic.jpg) | ![Çuval yarışı kürsü](docs/screenshots/22-cuval-kursu.jpg) |

| Bilek güreşi (dikey) | Bilek güreşi (yatay) |
|---|---|
| ![Bilek güreşi dikey](docs/screenshots/23-bilek-dikey.jpg) | ![Bilek güreşi yatay](docs/screenshots/24-bilek-yatay.jpg) |

Diğer görüntüler: [yeni halay başı](docs/screenshots/07-yeni-halay-basi.jpg) · [çökme figürü](docs/screenshots/06-kir-dugunu-cokme-figuru.jpg) · [çepikli halay](docs/screenshots/08-cepikli-halay.jpg) · [kına gelini](docs/screenshots/10-kina-gelini.jpg) · [68 kişi, çok sıralı](docs/screenshots/11-cok-sirali-68-kisi.jpg) · [sahne şovu](docs/screenshots/12-sahne-sovu.jpg) · [yakın plan](docs/screenshots/03-yakin-plan-yuzler.jpg)

> Görüntüler geliştirme sırasında tarayıcı panelinden alındı; gerçek yayında kare hızı ve keskinlik daha yüksektir.

---

## İçindekiler

1. [Hızlı başlangıç (Windows)](#hızlı-başlangıç-windows)
2. [Komutlar](#komutlar)
3. [OBS / TikTok LIVE Studio kurulumu](#obs--tiktok-live-studio-kurulumu)
4. [TikTok canlı yayınına bağlanma](#tiktok-canlı-yayınına-bağlanma)
5. [Yönetim paneli](#yönetim-paneli)
6. [Özellikler](#özellikler)
7. [Mimari](#mimari)
8. [Performans](#performans)
9. [Sorun giderme](#sorun-giderme)
10. [Bilinen kısıtlar ve dürüst notlar](#bilinen-kısıtlar-ve-dürüst-notlar)
11. [Lisanslar](#lisanslar)

---

## Hızlı başlangıç (Windows)

**Gereken:** [Node.js](https://nodejs.org) **22.13+** veya **24 LTS** (önerilen: 24 LTS). Başka bir şey gerekmez: Visual Studio, Python veya veritabanı kurulumu yok. Veritabanı Node.js'in yerleşik SQLite'ıdır.

### En kolay yol

1. Proje klasöründe **`baslat.bat`** dosyasına çift tıklayın.
   - İlk açılışta bağımlılıklar kurulur (birkaç dakika).
   - Tarayıcıda yönetim paneli açılır: <http://localhost:3000/admin>
2. Konsolda yazan **yönetici şifresi** ile giriş yapın. Şifre ayrıca `data/admin-password.txt` dosyasında saklanır.
3. **Test & simülasyon** sayfasından **Simülasyonu çalıştır**'ı açın veya **HALAY yazdır** ile kullanıcı ekleyin.
4. Yayın ekranını açın: <http://localhost:3000/overlay>

### Terminalden

```bash
npm install
```

```bash
npm run dev
```

Kalıcı bir yönetici şifresi için `.env.example` dosyasını `.env` olarak kopyalayıp `ADMIN_PASSWORD` değerini girin.

`baslat.bat` açılışta yönetim panelini tarayıcıda açar; istemiyorsanız `HALAY_NO_BROWSER=1` ortam değişkenini tanımlayın.

---

## Komutlar

| Komut | Açıklama |
|---|---|
| `npm run dev` | **Tek komutla geliştirme ortamı.** Sunucu (3001) ve arayüz (3000) birlikte, otomatik yenilemeyle çalışır. |
| `npm start` | **Yayın modu.** Arayüzü derler ve her şeyi tek port (3000) üzerinden sunar. Yayında bunu kullanın (`yayin-modu.bat`). |
| `npm run serve` | Derlemeden yayın modunu başlatır (önceden `npm run build` yapılmış olmalı). |
| `npm test` | Birim ve entegrasyon testleri (123 test). |
| `npm run typecheck` | Tüm paketlerde TypeScript tip kontrolü. |
| `npm run loadtest` | Komut satırından yük testi (sunucu çalışırken). |

Adresler:

| Sayfa | Adres |
|---|---|
| Yönetim paneli | <http://localhost:3000/admin> |
| Yayın ekranı | <http://localhost:3000/overlay> |
| Karakter önizleme (geliştirici) | <http://localhost:3000/preview?n=12&style=govend> |

Yayın ekranı parametreleri: `?layout=portrait` veya `landscape` (yerleşimi zorlar), `?muted=1` (sessiz), `?clean=1` ("sesi aç" ipucunu gizler).

---

## OBS / TikTok LIVE Studio kurulumu

### OBS Studio

1. **Kaynaklar → + → Tarayıcı** ekleyin.
2. URL: `http://localhost:3000/overlay`
3. Genişlik/Yükseklik: **1080 × 1920** (TikTok dikey) veya **1920 × 1080** (yatay).
4. **FPS'i özel ayarla: 60**.
5. **Sesi OBS ile kontrol et** seçeneğini **açın**. Davul-zurna ve efekt sesleri OBS mikserine gelir.
6. OBS → Ayarlar → Gelişmiş bölümünde **tarayıcı kaynağı donanım hızlandırmasının** açık olduğundan emin olun (3D sahne için gerekli).
7. "Görünmediğinde kaynağı kapat" seçeneğini **kapalı** tutun. Açık olursa sahne her görünür olduğunda yeniden yüklenir (katılımcılar korunur, ama kısa bir kesinti olur).
8. TikTok'a OBS'den yayın yapıyorsanız tuval çözünürlüğünü 1080×1920 yapın.

### TikTok LIVE Studio

LIVE Studio'nun **Bağlantı** kaynağı bilgisayarın kendi adreslerini (`localhost`, `127.0.0.1`) "Doğru URL'yi girin" diyerek kabul etmiyor; yalnızca internetteki https adreslerini alıyor. İki yol var:

- **Sunucu kurulumu (önerilen):** Uygulama bir VPS'te çalışır, LIVE Studio'da **Kaynak ekle → Bağlantı** ile `https://<alan-adınız>/overlay` eklenir (**Sesi aç** ve **Her zaman aktif tut** açık, özel çözünürlük 1080 × 1920). Sunucuyu HTTPS sağlayan bir ters vekilin (Caddy / Nginx) arkasında çalıştırın, `.env` içinde `TRUST_PROXY=1` yapın ve güçlü bir `ADMIN_PASSWORD` belirleyin.
- **Pencere yakalama (yerel):** Yayın ekranını dikey bir Chrome penceresinde açın (`chrome --app=http://localhost:3000/overlay --window-size=608,1080`), pencereye bir kez tıklayın (ses başlar), LIVE Studio'da **Kaynak ekle → Pencere yakalama** ile seçin. Ses için masaüstü sesini yakalayın. Pencereyi simge durumuna küçültmeyin.

### Güvenli alanlar

TikTok dikey arayüzünde üst bar, sağdaki butonlar ve alttaki yorum alanı görüntünün bir kısmını kapatır. Yönetim paneli → **Ayarlar** → **TikTok güvenli alan kılavuzunu göster** ile bu bölgeleri kırmızı görebilirsiniz. Yayın arayüzü bu bölgelerin dışına yerleştirilmiştir. Yayından önce kılavuzu kapatın.

---

## TikTok canlı yayınına bağlanma

1. Önce TikTok'ta canlı yayını başlatın.
2. Yönetim paneli → **Canlı yayın** → TikTok kullanıcı adınızı girin → **Yayına bağlan**.
3. Durum **Bağlı** olunca yorumlar, hediyeler, beğeniler, takipler, paylaşımlar ve yayına girişler gelmeye başlar.
4. Bağlantı koparsa sistem artan aralıklarla yeniden bağlanır. Yayıncı çevrimdışıysa 30 sn'de bir kontrol eder.
5. **Hediyeler** sayfasından **TikTok'tan çek** ile gerçek hediye kataloğunu (kimlik, ad, jeton değeri) alabilirsiniz. Yayında gelen hediyeler kataloğa otomatik de eklenir.

> ⚠️ **Önemli:** Bağlantı, TikTok'un **resmî olmayan** ve tersine mühendislikle yazılmış [TikTok-Live-Connector](https://github.com/zerodytrash/TikTok-Live-Connector) kütüphanesiyle kurulur. TikTok protokolünü değiştirirse bağlantı geçici olarak çalışmayabilir (kütüphane güncellenene kadar). Bu durumda bile oyun, simülasyon ve yönetim paneli çalışmaya devam eder, çünkü bağlantı **ayrı bir süreçte** çalışır.
>
> Kütüphane, WebSocket imzası için üçüncü taraf **Euler Stream** hizmetini kullanır. Anahtarsız kullanım hız sınırlıdır. Gerekirse **Ayarlar → Euler Stream API anahtarı** alanına anahtar girebilirsiniz. Anahtar yalnızca sunucuda saklanır.
>
> TikTok kullanım koşullarına ve canlı yayın kurallarına uymak yayıncının sorumluluğundadır. Sistem **gerçek para ödülü, çekiliş veya garantili kazanç** içermez. Hediyeler yalnızca görsel/eğlence etkileri tetikler. Hediye göndermeyen herkes de `HALAY` yazarak katılabilir.

---

## Yönetim paneli

| Sayfa | İçerik |
|---|---|
| **Canlı yayın** | Oyun modu seçimi (Halay / Halat çekme / Ankara havası / Kâbe tavafı / Şeytan taşlama; tavaf ve taşlama ayarları aynı kartta; Ankara havası ayarları: katılım çağrısı, ortadaki ikinci kişinin değişme süresi, hediye gönderenin ortada kalma süresi, davul-zurna), TikTok bağlantısı, simülasyon, oyunu duraklatma/sıfırlama, sayaçlar, yayın ekranı FPS'i, canlı olay akışı, son hediyeler, halaydakiler, yayın ekranı önizlemesi |
| **Çuval yarışı** | Oyun modu seçimi, yarış durumu (kulvarlar, kalan süre, sırada bekleyen, şampiyon), hemen başlat / yeni yarış / şampiyonları sıfırla / her şeyi sıfırla, canlı kulvar listesi (çıkarma), başlık, katılım çağrısı ve kelimeleri, kulvar sayısı, pist uzunluğu, bekleme / en uzun yarış / ara süreleri, otomatik yeni yarış, köylüler (açık-kapalı, en az yarışçı, hız), hız ve güç değerleri, test düğmeleri |
| **Halat & bilek** | Halat çekme ve bilek güreşi için ortak sayfa. Oyun modu seçimi (Halay / Halat çekme / Bilek güreşi…), canlı tur durumu ve ip konumu, yeni tur / skor sıfırlama / her şeyi sıfırlama, takım adları, renkleri ve katılım kelimeleri, tur ve mola süresi, otomatik yeni tur, bayrak hızı, ekranda takım başına çekici sayısı, beğeni / yorum / jeton / takip / paylaşım güç değerleri, takım başına test düğmeleri, takım üyeleri (çıkarma) |
| **Sahne** | 6 hazır tema (Doğu düğünü, Erzurum barı, Kına gecesi, Festival çepiği, Lüks kır düğünü, Şehir halayı; tek tıkla mekân + saat + halay türü + tempo), 6 mekân, gün zamanı, ışık, kalite, kamera (otomatik yönetmen / 7 elle açı), 6 halay türü, dizilim, tempo, enerji, davul-zurna ve gelin-damat görünürlüğü, köylü (NPC) sayısı, isim etiketleri, elle efekt tetikleme (takı töreni: çeyrek / yarım / tam altın / bilezik dahil) |
| **Hediyeler** | Hediye → olay kuralları (kimlik / ad / jeton aralığı; öncelik, süre, kişi başı bekleme, otomatik katılım; takı türü seçimi), hediye kataloğu, test hediyesi (seri/streak dahil) |
| **Komut & kurallar** | Yorum komutları (HALAY, OYNA, KATIL, DAVUL, ZURNA…), karakter cinsiyeti kelimeleri (KADIN / ERKEK), kapasite, bekleme sırası ve üst sınırı, yeniden başlatmada kadroyu geri getirme, dönüşümlü katılım, tekrar katılma beklemesi, beğeni sayacı |
| **Katılımcılar** | Karakter cinsiyetini elle değiştirme (Kadın / Erkek / Otomatik), halay başı atama, çıkarma, engelleme, sıra yönetimi, engel kaldırma, isim ve yorum filtresi |
| **Test & simülasyon** | Sahte izleyici akışı, elle kullanıcı/yorum/beğeni/takip/paylaşım, yük testi, hatalı veri testi, hat istatistikleri |
| **Ses & spiker** | Ana ses, müzik, davul, zurna, efekt ve spiker kanalları; müzik kaynağı (dahili / tek şarkı / çalma listesi), çalma listesi (seç, sırala, karışık, şu an çalan, sıradaki şarkı, hemen çal), şarkı BPM ve kayması; spiker ayarları, kategoriler, elle anons |
| **Analitik** | Katılımcı, yorum, beğeni ve hediye sayıları; hediye dağılımı; en aktifler; olay geçmişi; önceki oturumlar |
| **Ayarlar** | Yayın ekranı başlığı, katılım çağrısı, renk, yerleşim, güvenli alan kılavuzu, Euler anahtarı, gizlilik (saklama süresi), varsayılana dönme |

Tüm ayarlar SQLite'a kaydedilir ve uygulama yeniden başlatıldığında korunur.

---

## Özellikler

### 3D sahne
- **6 mekân:** Anadolu köy düğünü, lüks kır düğünü, şehir meydanı, gece düğün salonu, açık hava festival sahnesi ve **kına gecesi**. Kına gecesinde kumaş duvarlar, asılı fenerler, mumlar ve sedirler var; gelin mor kadife bindallı ve al duvakla görünür. Açık hava mekânları gündüz, gün batımı ve gece seçenekleriyle gelir.
- **Işıma (bloom):** Yüksek kalitede ampuller, fenerler, LED ekran ve havai fişekler parlar.
- **Boş halay olmaz:** Gerçek katılımcı azken isimsiz **köylüler** zinciri doldurur ve izleyiciler geldikçe yer açıp çıkar. Sayıları ayarlanabilir veya kapatılabilir; sayaçlara dahil değildir.
- Gerçek zamanlı gölgeler, ACES ton eşleme, sis, gökyüzü, ampul zincirleri, bayrak süsleri, hareketli sahne ışıkları ve LED ekranlar.
- **Sinematik kamera yönetmeni:** genel, dönen, halay başı takip, zincir boyunca kayan, kuşbakışı vinç, davul-zurna ve alçak açı planları. Yeni halay başı, davul şovu, sahne şovu ve yeni katılımlarda o ana odaklanır. Dikey ve yatay kadraj ayrı hesaplanır.

### Karakterler
- **Prosedürel, iskeletli (21 kemik) insan modelleri.** Anatomik oranlar, yüz (göz, iris, kaş, burun, ağız, kulak), saç stilleri, bıyık/sakal, yazma, yelek, kuşak, şalvar, entari, önlük, ayakkabı. Ayrıca davulcu, zurnacı, gelin (duvak, kırmızı kuşak) ve damat (takım elbise) var.
- Her izleyici, **TikTok kullanıcı kimliğinden** türetilen kalıcı bir görünüm alır. Aynı kişi her gelişinde aynı kıyafetle gelir.
- **Kadın / erkek karakter seçimi:** İzleyici yoruma `KADIN` (ya da `KIZ`) veya `ERKEK` (ya da `ADAM`) yazınca karakteri yerinde o cinsiyete döner. Ten, göz ve boy aynı kalır; kıyafet seçilen cinsiyete göre gelir. Tek mesajla katılıp seçmek de mümkün: `HALAY KADIN`, `OYNA ERKEK`, `KIRMIZI KADIN`. Yalnızca bu kelimeden ya da katılma/takım kelimesi + cinsiyet kelimesinden oluşan yorumlar sayılır; sohbet içinde geçmesi ("bu kız çok güzel") karakteri değiştirmez. Seçim veritabanında saklanır, sonraki yayınlarda ve üç oyunda da geçerlidir. Spiker "… artık kadın karakterle meydanda!" diye geri bildirim verir. Kelimeler **Komut & kurallar** sayfasından değiştirilir; **Katılımcılar** sayfasından yönetici de Kadın / Erkek / Otomatik olarak değiştirebilir. Seçmeyenlerin cinsiyeti kullanıcı kimliğinden belirlenir (isimden tahmin edilmez).
- Tek parça "skinned mesh" ve ortak malzeme kullanılır: karakter başına tek çizim çağrısı (~5.200 üçgen).

### Halay sistemi
- **6 halay türü:** Düz halay (alçak el tutuşu), Govend/Delilo (omuz hizasında serçe parmak tutuşu, birlikte omuz titretme), Omuz halayı (eller komşunun omzunda), Ağır halay, **Erzurum barı** (omuz omuza, öne-geri adım, güçlü yere vuruş), **Çepikli halay** (eller serbest, vuruşlarda el çırpma; alkış sesiyle eşzamanlı).
- **2 dizilim:** **Halka (varsayılan):** davul-zurna ile gelin-damat ortada durur, halay onların etrafında döner. Kişi azken ortadakileri saran açık bir yaydır; açıklık kameraya bakar, ortadakiler önden görünür. Kalabalık arttıkça yay büyüyüp kapalı bir çembere döner (halay başı ile sondaki kişi arasında geleneksel küçük bir açıklık kalır) ve çember kapanınca halka döner. Kamera halayın dolu kısmını yukarıdan ve ortalayarak çeker, telefonun yanlardan kestiği bölgeyi hesaba katar. **Yarım daire:** herkes kameraya dönük durur (Erzurum barı gibi omuz omuza halaylarda).
- **Kalabalıkta çok sıralı yay:** Ön sıra dolunca (dikeyde 36, yatayda 46 kişi) zincir arka sıraya geçip ters yönde devam eder (yılan halay). Herkes kameraya dönük kalır; arka sıradaki el tutuşları ve adımlar otomatik aynalanır.
- **Ritme kilitli adımlar:** Adımlar müziğin vuruşlarına bağlıdır. Ayaklar yere bastığında dünya uzayında sabit kalır (kayma yok), dizler **IK** ile bükülür.
- **El ele tutuşma IK ile:** Komşuların elleri gerçekten aynı noktada buluşur.
- **Halay başı** sağ uçtadır, elindeki **kırmızı mendil** kumaş gibi dalgalanır. Mendil, halay başı değişince yeni başa geçer.
- **İsimler sade ve okunur:** Kalabalıkta herkesin ismi aynı anda gösterilmez; aynı anda en fazla 9 isim görünür (yatayda 14).
  - Halay başının ismi her zaman görünür.
  - Özel dans edenin ismi dans süresince, yeni katılanın ismi ilk 8 saniye, hediye gönderenin ismi 10 saniye öne çıkar.
  - Diğer isimler, halka boyunca seyrek seçilen küçük gruplar halinde 4 saniyede bir sırayla görünür; herkesin ismi düzenli olarak ekrana gelir.
  - İsimler yumuşakça belirip kaybolur, ekranda üst üste binmez (gerekirse biraz yana ya da bir kat yukarı kayar) ve yayın ekranı kartlarının arkasına yerleşmez.
- **Yeni katılan** kenardan yürüyerek gelir ve zincire karışır. Otomatik kamera yeni geleni yürüyüşü boyunca canlı takip eder (art arda katılımlarda en fazla 9 saniyede bir). **Ayrılan** el bırakıp çıkar. Sırası büyük değişen dansçı (yeni halay başı gibi) zincirin **dışından dolaşır**, kimsenin içinden geçmez.
- Toplu figürler: **çökme, omuz titretme, zıplama, dönüş.** Kişisel özel danslar: **dönüş, tekme, kollar havada titreme, zıplama.**
- Davulcunun tokmak ve çubuk darbeleri, sesteki davul kalıbıyla **aynı veriden** üretilir; vuruşlar sesle eşzamanlıdır.

### TikTok etkileşimleri
- Yorum komutları, hediye kuralları, beğeni sayacı, takip/paylaşım bildirimleri ve yayına giriş anonsu.
- **Tekilleştirme:** Aynı olay iki kez işlenmez.
- **Streak (seri) hediyeler iki kez sayılmaz:** yalnızca artış (delta) işlenir.
- **Öncelikli, sınırlı olay kuyruğu:** Yoğun akışta önce yayına giriş ve beğeni olayları atılır, hediyeler korunur.
- **Efekt zamanlayıcı:** Kanal başına sıra (zincir, müzisyen, sahne, halay başı), öncelik, süre dolunca otomatik bitiş, aynı kişinin tekrarlayan efektlerini birleştirme ve kişi başı kuyruk sınırı.
- **Kapasite ve sıra:** Kişi sınırı **1–500** arası serbestçe ayarlanır. Canlı yayın sayfasındaki −/+ ve hazır değer butonlarıyla yayın sırasında da değiştirilebilir. Sınır düşürülürse fazla kişiler halaydan atılmaz, sıranın başına alınır. Kapasite doluysa bekleme sırası ve dönüşümlü katılım devreye girer. Bekleme sırasının da bir üst sınırı vardır (varsayılan 300, 0–5000). Sıra doluyken yorumla gelen istekler alınmaz, ama hediye gönderen kişi sıradaki en düşük öncelikli kişinin yerini alabilir. Hediye gönderenler sırada öne geçebilir. Halay başı rotasyonla çıkarılmaz.
- Kullanıcılar **benzersiz kimlikle** eşleşir; görünen ad değişse de karakter aynı kalır.

### Takı töreni (gelin ve damada altın)
- Varsayılan kural: **Finger Heart** hediyesi → takı töreni. Seri hediyede her parça bir takı sayılır (olay başına en fazla 10). Panelden herhangi bir hediyeye bağlanabilir; tür elle seçilir ya da **otomatik** bırakılır (tek parça değeri: 20 jetona kadar çeyrek, 20–99 yarım, 100–499 tam altın, 500+ bilezik).
- Altın, hediyeyi gönderenin konumundan parlayarak uçar ve yerine oturur: çeyrek/yarım/tam altınlar gelinin **kırmızı kuşağına** (iki sıra), sonra göğüsteki **kırmızı takı kurdelesine** dizilir. Her üç altından biri damadın kurdelesine gider. Bilezikler gelinin bileklerine takılır. Altın yerine oturunca gelin/damat başını eğerek teşekkür eder ve tıngırdama sesi çalar.
- Otomatik kamera açıkken altın yerine oturunca gelin-damada kısa bir yakın plan yapılır (en fazla 12 saniyede bir, art arda hediyelerde kamera sürekli kesilmez).
- Üst çubukta toplam takı sayacı ve gelen her takıda kısa bir **+N** göstergesi var; spiker takan kişiyi anar (Ses & spiker → kategori "Takı töreni").
- Takılar oturum boyunca birikir, yayın ekranı yenilense veya uygulama yeniden başlatılsa da yerinde kalır; **Oyunu sıfırla** ile temizlenir.
- **Tamamen görseldir;** gerçek para, altın veya ödül karşılığı yoktur.
- Görünen yuva sayısı sınırlıdır: gelinin kuşağında 18, kurdelesinde 16, damadın kurdelesinde 16 altın, bileklerde 8 bilezik. Bunların üzerindeki takılar yalnızca sayaçta artar. Kına gecesinde damat sahnede olmadığı için hepsi geline takılır; gelin-damat gizliyse yalnızca sayaç ve anons çalışır.

### Halat çekme modu
- **Takım seçimi:** İzleyici yoruma `KIRMIZI` / `MAVİ` (ya da `1` / `2`) yazar. Büyük/küçük harf ve Türkçe karakter farkı önemsizdir; 3+ harfli kelimeler yorumun başında da geçebilir ("Kırmızı takım!"). Takım değiştirmek mümkündür ama 20 saniyede bir. Takım seçmeden hediye gönderen kişi az kişili takıma yazılır. Takım adları, renkleri ve kelimeleri panelden değiştirilir.
- **Güç:** Takım üyesinin beğenisi, yorumu (kişi başı 2 sn'de bir), takibi, paylaşımı ve hediyesi (jeton × katsayı) takımın anlık çekişine eklenir. Çekiş birkaç saniyede söner; bayrak, o an daha güçlü çeken takıma doğru kayar. 99 jeton ve üzeri hediyeler bayrağı anında bir miktar kaydırır. Tüm katsayılar panelden ayarlanır.
- **Tur:** İlk katılımla başlar. Bayrak bir takımın çizgisine ulaşınca ya da süre bitince (varsayılan 3 dk) öndeki takım kazanır; bayrak tam ortadaysa berabere. Kısa moladan sonra yeni tur otomatik başlar, skor tablosu korunur. Takımlar ve skor yeniden başlatmada (30 dk içinde) geri gelir.
- **3D sahne:** Takım renginde formalı çekiciler ipin iki yanında, geriye yaslanıp ayaklarını sağlam basarak çeker; takımlar müziğin vuruşunda sırayla asılır. Eller ipi gerçekten tutar (kol IK), ip kayınca ayaklar küçük adımlarla yetişir. Ortada sarı kurdele, zeminde orta çizgi ve iki takım çizgisi, çizgi uçlarında takım flamaları var. Kazananlar ipi bırakıp kollarını kaldırarak zıplar, kaybedenler elleri dizlerinde soluklanır; konfeti ve havai fişek patlar.
- **Kimler ekranda:** Takım başına en fazla 8 çekici görünür (ayarlanabilir). Ekrandakiler yerinde kalır, boşalan yere en çok güç veren gelir; ekran dışındaki biri belirgin biçimde güçlenirse en zayıfın yerini alır (takım başına en fazla 4 saniyede bir, böylece karakterler durmadan girip çıkmaz). Ekrana sığmayan üyeler de takımdadır ve güçleri sayılır. Gerçek üye azken isimsiz köylüler ipi tutar.
- **İsimler:** Çekicilerin isimleri takım renginde, komşular üst üste binmesin diye iki katlı dizilir. Turun en çok güç vereni (kaptan) altın taçlı etiketle, son 10 sn'de hediye gönderen altın çerçeveyle görünür.
- **Kamera:** Bayrağı takip eden yan açı; dikeyde ön iki çekici, yatayda takımların çoğu kadrajdadır. Yeni katılanda, 20+ jetonluk hediyede ve büyük hediyede kısa yakın plan, tur sonunda kazananlara plan yapar.
- **Ekran arayüzü:** Skorlar, tur ve geri sayım, bayrağın konumunu gösteren çubuk, iki takımın anlık çekiş göstergesi, "KIRMIZI yaz / MAVİ yaz" çağrıları ve her takımın en çok güç verenleri tek kartta. Tur sonu, tur başı ve büyük hediyelerde büyük bant; spiker takımları ve katkı verenleri anar. Dikeyde her şey üstteki kartta toplanır; TikTok yorumlarının kapladığı alt bölgeye bilgi konmaz.

### Ankara havası modu
- **Katılım:** Halay ile aynı altyapı: `OYNA` (yeni varsayılan komut), `HALAY`, `KATIL` yazan halkaya girer. Kapasite, bekleme sırası, dönüşümlü katılım, hediye kuralları ve kalıcı kadro aynen çalışır.
- **Halka:** El tutulmaz, halka dönmez. Herkes ortaya dönük, yerinde sağa sola adım atarak dört vuruşluk bir döngüyle eğilip kalkar ve el çırpar: iki vuruş eğilip diz hizasında, sonra göğüs hizasında, son vuruşta baş üstünde. Alkış sesi animasyonla aynı anda çalar. Eğilme gövdeden yapılır; entari ve etekler bozulmaz.
- **Ortada iki kişi:** Birincisi sıranın başındaki **meydanın yıldızı** (halay modundaki halay başı; "halay başı yap" hediye kuralıyla değişir). İkincisi önceliğe göre özel dans hediyesi gönderen, son hediye gönderen (varsayılan 20 sn ortada kalır) ya da sırayla bir katılımcı (varsayılan 25 sn'de bir). Gerçek katılımcı varken köylüler ortaya çıkmaz.
- **Kaşık oyunu:** İki elde sırt sırta tahta kaşıklar. Kollar havada; V açılır, sonra sırayla biri yukarıda biri göğüs önünde. Bilekler sekizlik vuruşlarda sallanır, kaşıklar şakırdar (ayrı kaşık sesi). Omuzlar titrer, dizler vuruşta yaylanır. İki oyuncu karşılıklı ve hafif kameraya dönük oynar, ara ara kendi etraflarında döner, 32 vuruşta bir yer değiştirir (biri önden, biri arkadan dolaşır).
- **Geçişler:** Ortaya seçilen kişi halkadaki yerinden yürüyerek gelir, sırası bitince yine yürüyerek halkadaki yerine döner. Aynı kişi asla iki karakter olmaz. Sayfa yenilense de herkes yerinde başlar.
- **Davul-zurna** halkanın arkasında çalar (panelden kapatılabilir). Gelin-damat bu modda yoktur. Takı töreni ve gelin-damat dansı kuralları bu modda atlanır; o hediyeler normal hediye gibi anons edilir ve göndereni ortaya çıkarır.
- **Ekran:** "Halay başı" kartı yerine iki avatarlı **Ortada oynuyor** kartı; katılım çağrısı "OYNA yaz, Ankara havasına katıl!" (panelden değişir); akışta "oyuna katıldı"; spiker bu oyuna özel cümleler kullanır ("Kaşıklar hazır mı?", "Meydanın yıldızı artık …"). Otomatik kamera ortadakilere yakın plan yapar.

### TikTok uyumlu mod (varsayılan: açık)
TikTok'un CANLI Yayın Para Kazanma Kuralları "otomatik sistemler / programlanmış döngülerle hediye istemek" ve hediyeyi ödüle bağlayan tekrar eden çağrıları yasaklar; ihlalde hediyeler askıya alınır, yayın önerilerden ve aramadan kaldırılır. Uyumlu mod açıkken:
- **Hediyeler oyunda avantaj sağlamaz:** hediye kuralları (figür, özel dans, halay başı, sahne şovu, davul-zurna, takı, katılım) çalışmaz; hediye gönderen sırada öne geçmez, rotasyonda korunmaz; halat / bilek güreşinde takıma güç vermez, çuval yarışında hız / turbo / öncelik vermez; Ankara havasında ortaya geçirmez.
- **Yayın ekranında otomatik hediye tepkisi yok:** hediye bandı, akış kaydı, sesli anons, ses ve 3B efekt, "son hediye" ve hediye sıralaması gösterilmez (sunucu hediye olaylarını yayın ekranına göndermez). Hediyeler yalnızca yönetim panelinde (Son hediyeler, olay akışı, analitik) görünür; teşekkürü yayıncı kendisi yapar.
- **Herkese eşit:** Ankara havasında meydanın yıldızı da ikinci kişi de herkes arasında sırayla döner (kimse herkes sırasını almadan tekrar gelmez); rotasyonda halay başı da muaf değildir.
- Kapatmak için Canlı yayın sayfasının başındaki anahtar (onay ister). Kapalıyken aşağıdaki hediye özellikleri geçerlidir; kuralları ihlal riski yayıncıya aittir.

### Hediye sıralaması ve ortadakiler (Ankara havası, uyumlu mod kapalıyken)
- **Hediye sıralaması:** Yayın ekranında bu yayında en çok hediye gönderenler (jeton değerine göre; eşitse en son gönderen önde) ilk 3 (yatayda 5) kişi olarak görünür. Halay modunda da görünür; panelden kapatılabilir ve sıfırlanabilir (Ankara havası ayarları). Her TikTok yayını kendi sıralamasıyla başlar: yeni bir yayına (farklı oda) bağlanınca sıralama kendiliğinden sıfırlanır; aynı yayında bağlantı kopup gelirse ya da sunucu yeniden başlarsa korunur.
- **Ortadakiler:** Meydanın yıldızı sıralamanın 1.'sidir (ayar kapalıysa sıranın başı). İkinci kişi: yeni hediye gönderen hemen ortaya geçer (hediye süresi boyunca); hediye gelmediğinde diğer hediye gönderenler sırayla, hiç yoksa katılımcılar sırayla ortaya girer.
- **Rotasyon:** Kapasite doluyken her rotasyonda önce boşta kalanlar, sonra hediye göndermeyenler (en eski önce) çıkar; hediye gönderenler sırada öne geçer. Hız Komut & kurallar sayfasından (dönüş aralığı, her dönüşte çıkan kişi, en az kalma süresi) ayarlanır.
- **Kamera turu:** Otomatik kamerada "tur" planı: kamera halkanın içinden yavaşça döner, kadrajdaki herkesin ismi görünür; her turda kaldığı yerden devam eder, böylece birkaç dakikada herkes ekranda ismini görür.
- **TikTok hediye kuralı:** TikTok, tekrar eden, ödül vaat eden ya da baskı kuran hediye isteklerini "organik olmayan hediye talebi" sayıp hediyeleri askıya alabilir ve yayını kısıtlayabilir. Bu yüzden spiker ve ekran yazıları hediye istemez ("hediye gönderen ortaya çıkar" gibi çağrılar yok; teşekkürler var), sıralama kartı boşken gizlidir. Panelde kendi yazdığınız katılım çağrılarına da "hediye at, ortaya geç" türü ifadeler koymayın.
- **Yayın ekranının güncellenmesi:** Sunucu yeni bir sürümle başlayınca açık yayın ekranları (OBS / TikTok LIVE Studio) birkaç saniye içinde kendini yeniler; elle yenileme gerekmez.

### Kâbe tavafı modu
- **Saygılı tasarım:** Bu modda müzik, dans, figür, konfeti, havai fişek, beğeni hedefi, takı töreni ve dönüşümlü katılım yoktur. Ses olarak yalnızca hafif bir kalabalık uğultusu ve yumuşak çan sesleri duyulur (panelden müzik açılırsa Ses & spiker seçimi, ör. ilahi listesi çalar). Örtü kuşağı ve kapı örtüsünde yazı yoktur; ayetleri yanlış çizmemek için yalnızca yazısız altın süsleme kullanıldı.
- **Katılım:** `TAVAF` (ya da `HALAY`, `OYNA`) yazan, metafın dışından Hacerü'l-Esved hizasına yürür ve tavafa başlar. `TAVAF KADIN` / `TAVAF ERKEK` ile karakter seçilebilir. Erkekler beyaz ihramlı (izar ve rida, başı açık), kadınlar beyaz/krem ya da siyah abaya ve başörtüsüyle görünür; yüz, ten ve boy kişiye özeldir.
- **Tavaf:** Herkes Kâbe'nin etrafında saat yönünün tersine yürür (Kâbe solunda kalır): Hacerü'l-Esved → kapı → Irak köşesi → Hicr-i İsmail'in dışı → Şam köşesi → Yemen köşesi. Hacerü'l-Esved hizasından geçerken sağ elini Kâbe'ye doğru kaldırarak selamlar (istilam). Katılımcılar Kâbe'ye yakın halkalarda, isimsiz kalabalık aradaki ve dıştaki halkalarda yürür; aynı halkadakiler aynı hızda olduğu için kimse kimsenin içinden geçmez.
- **Şavt:** Şavt sayısı katılma anından sunucuda sayılır (varsayılan bir şavt 60 sn, 7 şavt) ve isminde görünür ("Ayşe · 3/7"). 7 şavtı bitiren için "tavafını tamamladı, Allah kabul etsin" bandı, anonsu ve kısa yakın plan; ayar açıksa metaftan çıkar ve bekleme sırasındaki girer. Üst çubukta tamamlayan sayısı görünür.
- **Hediye:** Göndereni altın "dua" etiketiyle öne çıkarır, spiker "Allah razı olsun" der; büyük hediyede sakin bir teşekkür bandı çıkar.
- **Sahne:** Siyah örtülü Kâbe, altın kuşak, işlemeli kapı örtüsü, gümüş çerçeveli Hacerü'l-Esved, Hicr-i İsmail duvarı, Makam-ı İbrahim, beyaz mermer metaf, üç katlı ışıklı revaklar, minareler ve uzakta saat kulesi; gece projektör ışığı. Kamera yukarıdan yavaşça döner; yeni gelen, hediye gönderen ve tamamlayan için birkaç saniyelik yakın plan yapar (kişi önde, Kâbe arkada).
- **Ayarlar** (Canlı yayın → Oyun modu → Kâbe tavafı): başlık, katılım çağrısı, şavt süresi ve sayısı, tamamlayınca ayrılma, kalabalık sayısı (0–150), müzik.

### Şeytan taşlama modu
- **Saygılı tasarım:** Tavaf gibi bu modda da müzik, dans, konfeti, havai fişek, beğeni hedefi ve dönüşümlü katılım yoktur; yalnızca hafif kalabalık uğultusu, yumuşak çan ve katılımcının taşı duvara değince kısa bir tık sesi duyulur. Cemreler bugünkü hâliyle düz taş duvarlardır; şeytan figürü ya da karikatür yoktur.
- **Katılım:** `TAŞLA` (ya da `HALAY`, `OYNA`, `TAVAF`) yazan, köprünün girişinden yürüyerek gelir. `TAŞLA KADIN` / `TAŞLA ERKEK` ile karakter seçilebilir; erkekler ihramlı, kadınlar abayalı ve başörtülüdür.
- **Taşlama:** Varsayılan sıra Küçük → Orta → Akabe cemresi, her birine 7 taş (teşrik günleri). Panelden "Bayramın 1. günü: yalnız Akabe" seçilebilir. Kişi havuzun kenarında boş bir yere geçer, her taşı kolunu kaldırıp duvara atar; taş duvara çarpıp havuza düşer. Bir sonraki cemreye köprü boyunca yürür. Sayım sunucudadır (katılma anından ortak zaman çizelgesi: giriş yürüyüşü 14 sn, taş başına varsayılan 4 sn, cemreler arası 14 sn) ve isminde görünür ("Ayşe · Orta 3/7"); isim uzunsa kısaltılan isimdir, durum hep görünür.
- **Tamamlama:** Son taşı atan için "taşlamayı tamamladı · Allah kabul etsin" bandı ve anonsu; ayar açıksa köprünün çıkışına yürüyüp ayrılır ve bekleme sırasındaki girer. Üst çubukta tamamlayan sayısı görünür. Hediye gönderen altın etiketle öne çıkar ve kısa yakın plan alır.
- **Sahne:** Gündüz, Cemerat köprüsünün beton zemini, korkulukları ve taşıyıcı sütunları; oval havuzlu üç cemre duvarı ve tabelaları; arkada Mina'nın beyaz çadırları ve alçak dağlar. Kalabalığın bir kısmı havuz kenarında taş atar, çoğu köprü boyunca akar. Yatayda üç cemre çapraz görünür, dikeyde kamera köprü boyunca bakar.
- **Ayarlar** (Canlı yayın → Oyun modu → Şeytan taşlama): başlık, katılım çağrısı, gün (üç cemre / yalnız Akabe), cemre başına taş, taş aralığı (1,5–30 sn), kalabalık (0–150), tamamlayınca ayrılma, müzik.

### Çuval yarışı modu
- **Katılım:** `YARIŞ` ya da `ÇUVAL` yazan (kelimeler panelden değişir) çuvala girer. İlk katılımla kulvarlar açılır; bekleme süresi (varsayılan 15 sn) bitince ya da kulvarlar dolunca 3-2-1 geri sayımı ve düdükle yarış başlar. Yarış sürerken yazanlar sıradaki yarışa girer. `YARIŞ KADIN` / `YARIŞ ERKEK` ile karakter seçilir.
- **Hız:** Yarışçının beğeni, yorum (1,5 sn'de bir), takip, paylaşım ve hediyeleri "biriken mesafe"ye eklenir ve üst hızla (varsayılan 3,5 m/sn) koşulur; bir anda çok beğeni gelse de karakter ışınlanmaz. Desteksiz yarışçı yavaşça (0,2 m/sn) ilerler. 99 jeton ve üzeri hediye 4 saniye turbo verir (daha hızlı, daha yüksek zıplama, toz). Yarışta olmayanın hediyesi onu sıradaki yarışta öne alır.
- **Köylüler:** Gerçek yarışçı azsa boş kulvarlara köylüler (Çoban Ali, Terzi Ayşe…) girer, tek kişi bile katılsa yarış dolu görünür; gerçek yarışçı gelince köylü yerini bırakıp kenara zıplar. Köylüler listede "köylü" diye işaretlidir, kürsüye çıkabilir ama şampiyonlara yazılmaz. Panelden kapatılabilir, hızları ayarlanır.
- **Bitiş:** İlk bitirene fanfar, konfeti ve yakın plan. Herkes bitirince, ilk üç tamamlanınca ya da birinci bitirdikten 15 sn sonra yarış biter; kimse bitiremezse en uzun yarış süresinde (varsayılan 60 sn) en öndeki kazanır. İlk üç kürsüye çıkar (karakterler 1-2-3 basamaklarında kollarını sallar, havai fişek), tablo kürsüyü gösterir. Şampiyonlar (en çok kazananlar) yatay ekranda listelenir ve sunucu yeniden başlasa da 6 saat korunur. Ara bitince yeni yarış kendiliğinden açılır; son 5 dakikada etkin olanlar, en uzun süredir koşmayanlar önce olmak üzere kulvarlara girer.
- **Sahne:** Köy şenliği alanında toprak pist, kireç kulvar çizgileri ve numaraları, damalı bitiş çizgisi, "BİTİŞ" pankartlı tak, kenar tabelaları, ip çitler, bayraklar ve ışık zincirleri, ip arkasında alkış tutan seyirciler (yarışçı bitirince tezahürat), kürsü ve kupa masası, köy evleri ve ağaçlar. Çuvallar "UN 50 KG" damgalı, çizgili, kırışık bez çuvallardır; yarışçılar iki elle çuvalın ağzını tutup zıplar. Saat (gündüz / gün batımı / gece) Sahne sayfasından ortaktır.
- **Kamera:** Lobide başlangıç çizgisinin önünden (yüzler görünür); yarışta yatayda yandan, öndekilerle sonuncuyu birlikte gösteren uzaklıkta, dikeyde arkadan öndekini takip ederek; turbo ve birinci bitiriş için kısa yakın plan; bitişte kürsü. Dikey ekranda kulvarlar daha dar çizilir (yalnızca görsel), herkes kadraja sığar.
- **Ekran:** Tablo (başlık, durum ve süre, sıralama, ilerleme çubukları, bitiş süreleri, kürsü), büyük 3-2-1 / BAŞLA geri sayımı, turbo ve kazanan bandı, son olaylar, şampiyonlar; ses: geri sayım bipleri, düdük, yere iniş sesi, fanfar. Müzik açıktır (Ses & spiker seçimi).
- **Yönetim** (Çuval yarışı sekmesi): hemen başlat, yeni yarış, şampiyonları / her şeyi sıfırlama; canlı kulvarlar (çıkarma); başlık, katılım çağrısı ve kelimeleri; kulvar sayısı (2–10), pist uzunluğu (15–80 m), bekleme, en uzun yarış ve ara süreleri; köylüler; hız ve güç değerleri; test düğmeleri (yarışçı, yorum, beğeni, takip, paylaşım, hediye, turbo hediye).

### Bilek güreşi modu
- **Takımlar ve güç:** Halat çekmeyle aynı: `KIRMIZI` / `MAVİ` (panelden değişir) yazan takıma girer; yorum, beğeni, takip, paylaşım ve hediyeler takımın anlık gücüne eklenir; büyük hediye bileği bir anda yatırır. Tur süresi, mola, "bayrak hızı" (burada bileğin masaya yatma süresi) ve güç değerleri Halat & bilek sayfasındaki ortak ayarlardır. İki oyun arasında geçince takımlar ve skor korunur.
- **Masadaki pehlivan:** Her turun başında takımın o ana kadar en çok güç vermiş üyesi masaya oturur ve tur boyunca değişmez (her an güce göre değişseydi karakterler masada sürekli yer değiştirirdi). Takımda kimse yoksa takım renginde isimsiz bir pehlivan durur; pehlivan takımdan çıkarsa sıradaki geçer. Bu, "bir sonraki turda masaya ben oturayım" diye izleyiciyi güç vermeye teşvik eder; spiker de bunu hatırlatır.
- **Sahne:** Ortak mekânda (Sahne sayfasındaki seçim) takım renginde dirseklikli ahşap güreş masası ve tutamaklar. Pehlivanlar masaya eğilir, dirsekler dirsekliklerde, sağ eller kenetli; ellerin hangi tarafa yattığı ipin/bayrağın konumunu izler, zorlanırken hafif titrer. Kazanan kolunu kaldırıp sallar, yenilen masaya çöker. Diğer üyeler (takım başına en fazla 6) pehlivanın arkasında iki sıra durup alkış tutar, öne geçince ve hediye gelince tezahürat yapar, takımları gerideyse ellerini başlarına koyar.
- **Kamera ve ekran:** Masa önden-yukarıdan, iki pehlivan solda ve sağda; büyük hediyede sarsıntı ve pehlivana yakın plan, tur sonunda kazanana yakın plan, konfeti ve havai fişek. Ekran halat çekmenin skor tablosunu kullanır (bayrak yerine yumruk simgesi); spiker bu oyuna özel cümleler kullanır ("Bilek Mavi tarafına eğildi!", "Masaya yapıştırdı!").

### Yayın ekranı arayüzü
- **Üst bar:** başlık, halaydaki/kapasite ve sıradaki kişi sayısı.
- **Son katılan / son hediye:** her zaman görünen tek satırlık bilgi şeridi (dikeyde kompakt).
- **Halay başı kartı**, **beğeni sayacı** (dolunca topluluk efekti), **katılım çağrısı** ("HALAY yaz, halaya katıl!"), olay akışı, büyük duyuru bandı, etkin efekt rozetleri ve spiker altyazısı.
- **İsim etiketleri rolüne göre ayrışır:** halay başı (altın, büyük), hediye gönderen (altın çerçeve), özel dans eden, müzisyen ve normal dansçı. Profil fotoğrafı izinliyse etikette görünür. Yakın planda ekranı kaplamaz, uzakta okunur kalır.
- Dikey (1080×1920) ve yatay (1920×1080) yerleşim ayrı tasarlandı; TikTok'un üst bar, sağ butonlar ve yorum alanı bölgelerine taşmaz.

### Ses ve spiker
- **Kodla sentezlenen telifsiz davul-zurna:** davulda düm ve tek vuruşları, zurnada Hicaz dizisinde üretilen ezgiler ve dem sesi. Ritim her halay türüne özeldir, her 8 ölçüde bir dolgu yapılır.
- **Kendi şarkılarınız ve çalma listesi:** `music/` klasöründeki şarkılar panelde listelenir. Çalan müzik üç şekilde seçilir: dahili davul-zurna, tek şarkı (döngü) ya da **çalma listesi**. Listeye ✓ ile şarkı eklenir, ↑ ↓ ile sıralanır; şarkı bitince sıradakine geçilir (sırayla ya da **karışık**: her şarkı bir kez çalar, aynı şarkı art arda gelmez). Panelde yayın ekranında **şu an çalan** şarkı görünür; **⏭ Sıradaki şarkı** ve ▶ (listeden bir şarkıyı hemen çal) düğmeleri vardır. Listeden çıkarılan şarkı çalıyorsa hemen sıradakine geçilir; liste boşalırsa dahili davul-zurna çalar.
- **Vuruş haritası:** `tools/beatmap.mjs` her şarkının her vuruşunun zamanını çıkarır (spektral akı + Ellis dinamik programlama vuruş takibi). Yayın ekranı dansı bu haritaya kilitler; canlı kayıtlarda tempo şarkı içinde değişse de dans müzikten kaymaz. Haritası olmayan şarkılarda paneldeki BPM ve kayma kullanılır.
- Efekt sesleri: katılım, hediye (seviyeye göre), fanfar, havai fişek, konfeti.
- **Spiker:** Çevrimdışı çalışan Türkçe anonslar. Kategoriye göre farklı cümleler kurar, tekrar etmez; sırası ve bekleme süresi ayarlanabilir. Tarayıcının konuşma sentezini kullanır. Uygunsuz adları seslendirmez, kullanıcı adlarını okunabilir hale getirir (`ahmet_k_1907` → "ahmet k 1907").

### Dayanıklılık
- 3D sahnede beklenmedik bir hata olursa veya ekran kartı bağlamı (WebGL) kaybolursa sahne birkaç saniye içinde kendini yeniden kurar. Arayüz katmanı çalışmaya devam eder, katılımcılar yerlerinde başlar.
- TikTok köprüsü çökerse sunucu onu yeniden başlatır ve yeniden bağlanır. Sunucu hataları uygulamayı kapatmaz.
- Yayın ekranı (OBS kaynağı) yenilendiğinde mevcut katılımcılar yürüyerek gelmez, doğrudan yerlerinde başlar.
- **Halay kadrosu yeniden başlatmaya dayanır:** Zincir, bekleme sırası ve halay başı 5 saniyede bir kaydedilir. Uygulama kapanır, çöker ya da yeniden başlatılırsa ve 30 dakika içinde tekrar açılırsa herkes yerinde devam eder. Konsol penceresini kapatmak da kayıt yaptırır. Simülasyon katılımcıları ve bu arada engellenen kişiler geri gelmez. Panelden kapatılabilir (Komut & kurallar → *Yeniden başlatınca halaydakileri geri getir*).
- **Uzun yayınlarda bellek sabit kalır:** Ayrılan karakterlerin GPU kaynakları (geometri, iskelet dokusu, isim etiketi) serbest bırakılır, mekân değişiminde eski dokular silinir. Hızlandırılmış dayanıklılık testinde (30 kişilik zincir, sürekli dönüşümlü giriş-çıkış) GPU'daki geometri ve doku sayıları sabit kaldı. Saatler süren gerçek bir yayında ayrıca denenmedi.

### Güvenlik
- Yönetim paneli şifreyle korunur: HMAC imzalı oturum anahtarı ve kaba kuvvet denemesine karşı sınır.
- Sunucu varsayılan olarak yalnızca bu bilgisayardan erişilebilir (`127.0.0.1`).
- Tüm girdiler **zod** ile doğrulanır. Kullanıcı adlarından HTML ve kontrol karakterleri temizlenir. Türkçe/İngilizce uygunsuz içerik filtresi leetspeak'i de yakalar ve ek kelime eklenebilir.
- Profil fotoğrafları yalnızca TikTok CDN alan adlarından, boyut ve süre sınırıyla, sunucu üzerinden alınır. Diske kaydedilmez.
- TikTok/Euler anahtarı yayın ekranına hiçbir zaman gönderilmez.

---

## Mimari

```
apps/
  server/          Fastify + Socket.IO + node:sqlite, oyun motoru (yetkili durum)
  web/             React + Vite + Tailwind; /overlay (Three.js/R3F), /admin
  tiktok-bridge/   Ayrı süreç: tiktok-live-connector (AGPL) ↔ IPC
packages/
  shared/          Ortak tipler, doğrulama şemaları, varsayılanlar, metin/filtre araçları
```

Olay akışı:

```
TikTok köprüsü / Simülasyon / Test paneli
        │  (doğrulama → tekilleştirme → streak deltası → beğeni birleştirme → öncelikli kuyruk)
        ▼
   Oyun motoru  ── katılım / sıra / rotasyon / kurallar / efekt zamanlayıcı / spiker / istatistik
        │  state (en fazla 10/sn) + fx (anlık)
        ▼
 Yayın ekranı (3D)            Yönetim paneli
```

Ayrıntılar: [docs/MIMARI.md](docs/MIMARI.md)

---

## Performans

Ölçüm (geliştirme bilgisayarı, NVIDIA RTX 5060, 1080×1920, gölgeler açık):

| Karakter | Dans + IK (CPU) | Çizim | Kare başına toplam |
|---|---|---|---|
| 40 | ~2,4 ms | ~1,5 ms | ~4 ms (60 FPS bütçesi: 16,7 ms) |
| 100 | ~5,1 ms | ~5,6 ms | ~10,7 ms |

100'ün üzerindeki kapasitelerde akıcılık ekran kartına bağlıdır; otomatik kalite gerekirse görüntü kalitesini düşürür.

- **Otomatik kalite:** FPS 48'in altına düşerse çözünürlük, gölge ve efekt yoğunluğu düşürülür; uzun süre rahatsa geri yükseltilir. Elle de seçilebilir (Ultra/Yüksek/Orta/Düşük).
- Yayın ekranının FPS'i, çizim çağrıları ve karakter sayısı panelde canlı görünür.
- Daha zayıf bilgisayarlarda **Sahne → Görüntü kalitesi: Orta/Düşük** seçin.

---

## Sorun giderme

| Sorun | Çözüm |
|---|---|
| Yayın ekranı OBS'de siyah / 3D sahne yok | OBS → Ayarlar → Gelişmiş → **Tarayıcı kaynağı donanım hızlandırması** açık olmalı (3D sahne WebGL2 gerektirir). OBS'yi güncel tutun. Kaynağa sağ tıklayıp **Yenile** deneyin. |
| `Port kullanımda` | Başka bir HalayArena açık olabilir. Kapatın veya `.env` içinde `PORT` değiştirin. |
| Yönetici şifresini unuttum | `data/admin-password.txt` dosyasına bakın veya `.env` içinde `ADMIN_PASSWORD` belirleyin. |
| Yayın ekranında ses yok | OBS'de "Sesi OBS ile kontrol et" açık olmalı. Normal tarayıcıda sayfaya bir kez tıklayın (tarayıcılar otomatik sesi engeller). |
| Spiker konuşmuyor | Windows'a Türkçe konuşma paketi ekleyin (Ayarlar → Saat ve dil → Konuşma). OBS tarayıcı kaynağı konuşma sentezini desteklemeyebilir; anonslar yine de altyazı olarak görünür. |
| TikTok'a bağlanmıyor | Önce TikTok'ta canlı yayını başlatın. Kullanıcı adını `@` olmadan da girebilirsiniz. Hız sınırı hatası alıyorsanız Euler Stream anahtarı girin. Kütüphane güncellemesi için `npm update tiktok-live-connector`. |
| FPS düşük | Sahne → kaliteyi Orta/Düşük yapın, kapasiteyi düşürün, OBS'de başka tarayıcı kaynaklarını kapatın. |
| Katılımcılar yeniden başlatmada kayboldu | Kadro yalnızca 30 dakika içinde yeniden açılırsa geri yüklenir ve ayar panelde açık olmalıdır (Komut & kurallar). Simülasyon katılımcıları bilerek geri yüklenmez. Ayarlar, kurallar, engelliler ve istatistikler her zaman kalıcıdır. |

---

## Bilinen kısıtlar ve dürüst notlar

- **Karakterler prosedüreldir.** Lisans gerektiren 3D model veya animasyon kullanılmadı. Görünüm stilize ve "oyuncak gibi" olmayan insan oranlarındadır, ancak AAA oyun kalitesinde tarama/heykel modeller değildir. Eller parmaksızdır (eldiven formu). Daha gerçekçi görünüm için ileride rig'li GLB karakter desteği eklenebilir; iskelet adları buna uygun seçildi. Bkz. [docs/MIMARI.md](docs/MIMARI.md).
- **Dans animasyonları prosedüreldir.** Motion-capture değildir, ritme kilitli adım desenleri ve IK ile üretilir. Halay hareketleri gerçek figürlerden esinlenmiştir, ancak yöresel bir halay hocasının onayından geçmemiştir.
- **Gerçek TikTok bağlantısı** halay modunda gerçek bir yayında denendi (yorum, beğeni ve hediye olayları akıyor). **Halat çekme, Kâbe tavafı, Şeytan taşlama, Çuval yarışı ve Bilek güreşi modları henüz gerçek bir yayında denenmedi; Ankara havası gerçek yayında kullanıldı. TikTok uyumlu mod yerelde ve testlerle denendi, gerçek yayında henüz kullanılmadı;** yerelde simülasyon ve test düğmeleriyle, dikey ve yatay yayın ekranında denendi. İlk halat yayınında **Canlı olay akışı**nı ve takım sayılarını kontrol edin.
- **Hediye kimlikleri:** Simülasyon kataloğundaki kimlikler (`sim-…`) gerçek değildir. Varsayılan kurallar ad ("Rose") ve jeton aralığıyla çalışır; gerçek kimlikler katalog çekilince veya hediye geldikçe öğrenilir.
- **Tahmini jeton:** Analitikteki jeton toplamı, TikTok'un olayda bildirdiği hediye değerlerinden hesaplanan **tahmindir**; yayıncının kazancı değildir.
- **Spiker sesi** tarayıcının konuşma sentezine bağlıdır. Yapay zekâ spiker (LLM metni + doğal TTS) için `VoiceProvider` arayüzü hazırdır, ancak bir servis entegre edilmedi.
- TikTok kalabalık yayınlarda her beğeniyi iletmeyebilir. Beğeni sayacı yalnızca ulaşan olayları sayar.

---

## Lisanslar

Proje kodu [MIT](LICENSE) lisanslıdır; yalnızca `apps/tiktok-bridge` paketi [AGPL-3.0-only](apps/tiktok-bridge/LICENSE) lisanslıdır. Üçüncü taraf bağımlılıkların çoğu MIT lisanslıdır. **`tiktok-live-connector` ise AGPL-3.0'dır** ve yalnızca ayrı süreçte çalışan `apps/tiktok-bridge` paketinde kullanılır. Ticari dağıtımdan önce mutlaka okuyun: [docs/LISANSLAR.md](docs/LISANSLAR.md)
