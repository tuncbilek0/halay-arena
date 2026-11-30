# HalayArena mimarisi

## Paketler

| Paket | Görev | Teknoloji |
|---|---|---|
| `packages/shared` | Ortak tipler, socket protokolü, zod doğrulama şemaları, varsayılan ayarlar/kurallar, metin temizleme, Türkçe komut eşleştirme, uygunsuz içerik filtresi | TypeScript, zod |
| `apps/server` | HTTP API, Socket.IO, kimlik doğrulama, SQLite, olay hattı, oyun motoru, simülasyon, TikTok köprü yöneticisi | Node.js 22.13+/24, Fastify 5, Socket.IO 4, `node:sqlite` |
| `apps/tiktok-bridge` | Ayrı süreçte TikTok LIVE bağlantısı | tiktok-live-connector 2.x (AGPL-3.0) |
| `apps/web` | Yayın ekranı (`/overlay`), yönetim paneli (`/admin`), karakter önizleme (`/preview`) | React 19, Vite 8, Tailwind 4, Three.js, React Three Fiber, drei, zustand |

## Teknoloji kararları ve gerekçeleri

- **Prisma yerine `node:sqlite` + hafif repository katmanı:** Prisma, Windows'ta ayrı motor ikilileri indirir ve ek kurulum adımı gerektirir. Node'un yerleşik SQLite modülü sıfır kurulumla çalışır: derleyici, Visual Studio veya Python gerekmez. Şema `apps/server/src/db/database.ts` içinde sürümlü migration'larla yönetilir.
- **Sunucu yetkili (authoritative) oyun durumu:** Katılımcılar, sıra, halay başı ve efektler sunucuda tutulur. OBS kaynağı yenilense bile durum kaybolmaz; panel ile yayın ekranı aynı durumu görür.
- **TikTok köprüsü ayrı süreç:** (1) Hata izolasyonu sağlar: protokol değişikliği veya kütüphane çökmesi oyunu durdurmaz, sunucu köprüyü yeniden başlatır ve yeniden bağlanır. (2) AGPL lisanslı kod ana uygulamadan ayrılır (bkz. [LISANSLAR.md](LISANSLAR.md)).
- **Prosedürel karakterler:** Lisanslı model veya animasyon gerektirmez, her izleyiciye benzersiz görünüm verir ve halay için gereken el ele tutuşma/ayak planlaması IK ile doğrudan çözülür. Kemik adları Mixamo'ya benzer tutuldu; ileride GLB karakter yüklenebilir.
- **Kodla sentezlenen müzik:** Telif riski yoktur ve ritim (BPM) animasyonla aynı saate kilitlidir.

## Olay hattı (`apps/server/src/pipeline`)

```
ham olay (köprü / simülasyon / test)
  → zod doğrulama            (hatalı veri 'invalid' sayılır, çökertmez)
  → tekilleştirme            (kaynak:tür:msgId, 10 dk, en fazla 50.000 kayıt)
  → hediye streak deltası    (kullanıcı|hediye|groupId başına son repeatCount; yalnız artış işlenir)
  → beğeni birleştirme       (aynı kullanıcının beğenileri tek olay)
  → öncelikli sınırlı kuyruk (hediye > takip/paylaşım > yorum > beğeni > giriş; taşarsa düşük öncelik atılır)
  → oyun motoru (25 ms'de bir en fazla 400 olay)
```

## Oyun motoru (`apps/server/src/game`)

- `ParticipantManager`: zincir (index 0 = halay başı), bekleme sırası ve üst sınırı, kapasite, zorunlu katılım (halay başı hediyesi), dönüşümlü katılım, tekrar katılma beklemesi, kadro dışa/içe aktarma.
- `roster.ts`: kalıcı kadro. Uygulama 5 sn'de bir (ve kapanırken) zinciri, sırayı ve halay başını `settings` tablosuna `roster` anahtarıyla yazar; içerik değişmediyse yalnız zaman damgası güncellenir. Açılışta kayıt 30 dakikadan yeniyse satır satır doğrulanıp geri yüklenir. Simülasyon katılımcıları ve engellenmiş kişiler alınmaz, kapasite yeniden uygulanır, kapalı kalınan süre katılım/etkileşim zamanlarına eklenir.
- `RuleEngine`: Türkçe karakterden bağımsız komut eşleştirme; hediye kuralı önceliği kimlik > ad > jeton aralığı, sonra kural önceliği.
- `EffectScheduler`: kanallar (`character`, `chain`, `musician`, `stage`, `leader`, `instant`). Özel kanallarda tek efekt çalışır, diğerleri öncelik ve geliş sırasıyla bekler. Aynı kişinin aynı efekti birleştirilir; kişi başı kuyruk sınırı vardır; süre dolunca efekt otomatik biter. Halay başı kanalında minimum tutma süresi uygulanır.
- `Announcer`: kategori şablonları, yakın zamanda kullanılan cümleleri tekrar etmeme, öncelikli sıra, minimum aralık, coşku anonsları.
- `StatsTracker`: oturum istatistikleri (tahmini jeton açıkça etiketli).
- Takı töreni (`taki` eylemi, `instant` kanal): takı efekt kuyruğundan bağımsız olarak **hemen sayılır** (görsel efekt yoğunlukta düşse bile toplam eksik kalmaz). Toplamlar durum anlık görüntüsünde (`taki`) ve kalıcı kadro kaydında taşınır; yayın ekranı ilk yüklemede ve kaçan olaylarda altınları uçuşsuz yerleştirir.
- `HalatEngine` (halat çekme modu): ayarlarda `mode = 'halat'` iken olay hattı her olayı önce ortak `GameEngine`'e (panel akışı, istatistik, hediye kataloğu; katılım ve efektler bu modda kapalı) sonra halat motoruna verir. Takım üyeliği (Türkçe katlamalı anahtar kelime eşleştirme, takım değiştirme beklemesi), katkıların takımın anlık çekişine eklenmesi, üstel sönümleme (τ = 3 sn), bayrak hareketi `rope += (çekiş_mavi − çekiş_kırmızı) / (toplam + taban) · dt / pullSec`, büyük hediye sıçraması, tur akışı (bekleme → tur → mola → yeni tur), kendi spiker cümleleri (`Announcer`'a liste geçilir) ve kalıcı kayıt (`kv:halat`: üyeler + skor, 30 dk). Mod kapalıyken geçen süre turu bitirmez. Çıktı: ayrı `halat` soket kanalı (değiştiğinde en fazla 10/sn; panele 2/sn) ve `fx` içinde `kind: 'halat'` olayları.
- TikTok uyumlu mod (`game.tiktokSafe`, varsayılan açık): `GameEngine` hediyede yalnızca panel akışı, istatistik, katalog ve sıralama verisini tutar, `fx {kind:'gift'}` üretir (panel için) ve döner: kural, efekt, katılım, `giftValue`, `lastGift`, anons yok. `HalatEngine` / `CuvalEngine` hediyeyi yok sayar. `ParticipantManager.rotate` hediye değerini ve halay başı muafiyetini dikkate almaz; `giftersSkipQueue` uygulanmaz. Sunucu `isGiftFx` olaylarını (hediye, halat/çuval hediye ve büyük hediye, hediye/takı anonsları) yayın ekranına göndermez, yalnızca panele. Yayın ekranında sıralama ve son hediye gizlenir; `CenterPicker` `fair` ile yıldızı da adil sırayla seçer (ikinci yerin iki katı sürede bir).
- Hediye sıralaması: `GameEngine` her hediyede kişinin bu yayındaki jeton toplamını ve son hediye zamanını tutar (`board`), durum görüntüsünde `giftBoard` (ilk 5; jeton çok önce, eşitse son gönderen önce), kadro kaydında `board` (ilk 300; eski kayıtta kadrodakilerin `giftValue`'sundan başlar). Ankara havasında `CenterPicker` meydanın yıldızını bu sıralamadan seçer (zincirde olan ilk kişi), ikinci kişiyi yeni hediye gönderen > hediye gönderenler sırayla > herkes sırayla seçer. Önemli: `giftAt` yalnızca `giftSeen` karşılaştırmasıyla (gerçek hediye) güncellenir; ortadan dönen karakter yeniden kurulurken güncellenirse iki hediye gönderen ortada sonsuza dek yer değiştirir (canlı yayında görülen "ortada 3 kişi takılıyor" hatası).
- Yayın ekranı sürüm kimliği: sunucu açılışta `apps/web/dist/index.html`'in kısa özetini (`build`) yayın ekranına gönderir; ekran ilk aldığı kimliği saklar, yeniden bağlanınca farklı kimlik gelirse kendini yeniler.
- Bilek güreşi (`mode = 'bilek'`): `HalatEngine`'i olduğu gibi kullanır (`isTeamMode`: halat ve bilek; aynı takımlar, güç, tur akışı ve `halat` soket kanalı). Farklar: spiker cümleleri ve coşku anonsları moda göre seçilir (`BILEK` / `HYPE_BILEK`), takım durumunda `captain` (masadaki pehlivan) taşınır: tur başında `pickCaptain` (tüm turlardaki toplam katkı, eşitlikte en eski üye), tur boyunca sabit; pehlivan takımdan çıkarsa ya da takıma ilk kişi gelirse `ensureCaptains` yenisini seçer.
- `CuvalEngine` (çuval yarışı modu, `mode = 'cuval'`): halat gibi kendi motoru olan bir mod (`hasOwnEngine`; ortak motor bu modda yalnız akış, istatistik ve katalog işini yapar). Durumlar: bekleme → lobi (ilk katılımla; kulvarlar dolunca en geç 3 sn) → geri sayım (`CUVAL_COUNTDOWN_MS` = 3,5 sn) → yarış → bitiş (kürsü, `breakSec`) → yeni lobi. Üyeler (son etkinlik zamanı; 5 dk sessiz kalan seçilmez) ve yarışçılar ayrıdır; kadro seçimi `lastRace` (hiç koşmamış 0, hediye gönderen −1 öncelikli) sonra son etkinliğe göre, kulvarlar ortadan dışa. Destekler biriken mesafeye (`pending`) eklenir; hız `taban + (üst − taban)·(1 − e^(−pending/3))`, koşulan fazlalık biriken mesafeden düşülür; büyük hediye `TURBO_MS` boyunca üst hızı 1,4 katına çıkarır. Köylüler (yapay) `minRunners`'a kadar boş kulvarları doldurur, dalgalı hızla koşar, şampiyonlara yazılmaz. Bitiş koşulları: herkes bitirdi / gerçek yarışçıların hepsi bitirdi (+2 sn) / ilk üç tamam (+3 sn) / birinciden 15 sn sonra / süre doldu (konuma göre sıra). Kalıcı kayıt `kv:cuval` (şampiyonlar, 6 saat). Lobide birikmiş katılım anonsları geri sayımda atılır (`Announcer.drop`). Çıktı: `cuval` soket kanalı (10/sn; panele 2/sn) ve `fx {kind:'cuval'}` olayları. Halay motoru `YARIŞ KADIN` gibi yorumlardan cinsiyet seçimini de okur.
- Ankara havası (`mode = 'ankara'`): halay motoru aynen çalışır (`mode !== 'halat'` koşulları). Spiker şablonları moda göre seçilir (`Announcer`'a fonksiyon olarak `ANKARA_TEMPLATES` verilir). Bu modda `taki` ve `couple_dance` eylemleri atlanır. `OYNA` komutu `addedLater` ile mevcut kurulumlara bir kez eklenir.
- Kâbe tavafı (`mode = 'tavaf'`): halay motoru katılımı yönetir; bu modda dönüşümlü katılım yerine `tavafTick` çalışır: şavt = ⌊(şimdi − katılma) / lapSec⌋, `laps`a ulaşan için `fx {kind:'tavaf'}` + anons, ayar açıksa `leave` (`completed`) ve sıradan doldurma. `join` dışındaki eylemler, beğeni hedefi ve gösteri anonsları kapalıdır; spiker `TAVAF_TEMPLATES` kullanır. `TAVAF` komutu `addedLater` ile eklenir.
- Şeytan taşlama (`mode = 'ramy'`): tavafla aynı ibadet yolu (`isRitual`): `ritualTick` her iki modu yürütür. Zaman çizelgesi `packages/shared/src/ritual.ts` içindeki `ramyProgress(ayar, geçen sn)` ile sunucu ve yayın ekranında aynıdır: giriş yürüyüşü (`RAMY_WALK_IN`), her cemrede `pebbles × throwSec` taş, cemreler arası yürüyüş (`RAMY_WALK_BETWEEN`); taş, atışın `RAMY_RELEASE` anında sayılır. Toplam `ramyTotalSec` dolunca `fx {kind:'ramy', event:'complete'}`, anons, ayar açıksa `leave` (`completed`). `TAŞLA` komutu `addedLater` ile eklenir; spiker `RAMY_TEMPLATES` kullanır. `reset()` tamamlayan sayaçlarını da sıfırlar.
- Karakter cinsiyeti: `GameEngine.genderFromText` yorumu yalnızca tek kelimeyse ya da en fazla üç kelime olup bir katılma komutu / halat takım kelimesiyle başlayıp cinsiyet kelimesiyle bitiyorsa kabul eder (her modda; ortak motor her olayı görür). Tercih `user_prefs` tablosunda (şema sürümü 2) kalıcıdır, `UserPrefsRepo` bellekte önbelleğe alır. Durum görüntüsünde `Participant.gender` / `HalatMember.gender` olarak taşınır; yayın ekranı karakteri `appearanceFromSeed(seed, role, gender)` ile yerinde yeniden kurar (aynı tohum: ten, göz, boy aynı kalır).
- Müzik: `music_tracks` tablosu başlık, ortalama BPM, ilk vuruş kayması ve (şema sürümü 3) `beats` vuruş haritası (JSON, saniye) tutar. Liste `/api/music` ile (`hasBeats`), harita ayrıca `/api/music/beats/:file` ile verilir (her ayar değişiminde büyük veri gönderilmesin). Çalma listesi `audio.musicSource = 'playlist'`, `audio.playlist`, `audio.shuffle` ayarlarındadır; çalma yayın ekranında yürür, ekran çalan şarkıyı `nowPlaying` ile bildirir, panel `music:cmd` (sıradaki / hemen çal) gönderir.
- Varsayılan kural/komut listeleri ilk açılışta bir kez tohumlanır. Sonraki sürümlerde eklenen varsayılanlar (`addedLater`, ör. `rule-taki`) mevcut kurulumlara bir kez eklenir; kullanıcı silerse geri gelmez.

Çıktılar: `state` (tam durum, değiştiğinde en fazla 10/sn), `fx` (anlık olaylar: katılım, hediye, efekt başlangıcı, anons) ve `feed` (yalnızca panel; saniyede ~25 kayıtla örneklenir).

## 3D motor (`apps/web/src/engine`)

```
characters/
  rig.ts         21 kemikli iskelet, dinlenme ofsetleri (kadın/erkek)
  builder.ts     skinned geometri oluşturucu (loft, süper-elipsoid, ağırlıklar)
  body.ts        anatomi + yüz + saç + kıyafet → tek BufferGeometry (vertex renkli)
  appearance.ts  kullanıcı kimliğinden deterministik görünüm
  ik.ts          analitik iki kemikli IK (dünya uzayında)
  Character.ts   poz API'si, isim etiketi
  props.ts       mendil (kumaş dalgası), davul/tokmak/çubuk, zurna
dance/
  styles.ts      halay türleri: adım desenleri (vuruş cinsinden), tutuş, omuz titretme…; Ankara havası halka stili ve eğilip-alkış döngüsü (ankaraPose)
  ankara.ts      Ankara havası: ortadaki iki kişinin seçimi (CenterPicker, durumlu ve test edilir), kaşıkla oynayan karakter (SpoonDancer: adım, omuz titretme, kollar, tahta kaşık)
  feet.ts        ayak planlayıcı (yerdeyken sabit, adımda kavis)
  formation.ts   hat uzayı (s, n) ↔ dünya; tam daire (yarıçap = (kişi−1)·aralık + açıklık / 2π) / yarım daire (kalabalıkta çok sıralı, aynalı arka sıralar)
  dancer.ts      dansçı durum makinesi: giriş, dans, yer değiştirme, çıkış
  system.ts      senkronizasyon, el ele tutuşma IK'si, müzisyenler, gelin-damat, isim etiketlerinin ekranda çakışmasını önleme
camera/director.ts  otomatik yönetmen, kadraj hesabı, kritik sönümlü geçiş; "tur" planı (halkanın içinden dönerek bakar, açı turlar arasında korunur; bu sırada `CharacterSystem.tourMode` kadrajdakilerin isimlerini seçer)
fx/effects.ts       konfeti, havai fişek, kalpler, ışık huzmeleri, halkalar, ışıltı
tavaf/layout.ts     Kâbe ölçüleri, Hacerü'l-Esved açısı, katılımcı/kalabalık yürüme halkaları, halka seçimi
tavaf/kabe.tsx      Kâbe, kuşak ve kapı örtüsü (yazısız prosedürel süsleme), Hicr-i İsmail, Makam-ı İbrahim, metaf, revaklar, minareler, ışık
tavaf/system.ts     tavaf eden hacılar: yürüyüş (ayak planlama, kalça, kol salınımı), istilam, katılımcı açısı = sunucu katılma zamanından, etiketler (şavt, çakışmasız seçim)
tavaf/TavafStage.tsx  R3F bileşeni ve kamera (yavaş tur, yakın planlar)
pilgrim/walker.ts   tavaf ve taşlamada ortak hacı yürüyüşü: ayak planlama, gövde, istilam selamı, taş atma kolu (bırakma anında geri çağrı)
ramy/layout.ts      cemre konumları ve havuz ölçüleri, köprü sınırları, havuz kenarı atış yerleri (iki sıra), yürüme yolu, duvara isabet noktası
ramy/venue.tsx      Cemerat köprüsü, korkuluk ve sütunlar, oval havuzlar, taş duvarlar, tabelalar, Mina çadırları (adedi kaliteye göre), dağlar
ramy/system.ts      taşlayan hacılar: atış yeri ayırma, ortak zaman çizelgesine göre yürüme/atış, uçan taşlar (instanced, çarpma, havuza düşme), kalabalık, etiketler
ramy/RamyStage.tsx  R3F bileşeni ve kamera (yatay: çapraz plan, dikey: köprü boyunca; yakın planlar)
cuval/layout.ts     pist ölçüleri: kulvar Z'si (yatayda 1,7 m, dikeyde 1,15 m; yalnız görsel), kürsü ve basamaklar, lobiye giriş noktası
cuval/sack.ts       çuval: kırışık döndürülmüş profil, "UN 50 KG" damgalı çizgili bez dokusu, kıvrık ağız (paylaşılan geometri/malzeme)
cuval/runner.ts     çuvallı yarışçı: hedefi kesintisiz izleyen zıplama evresi (yerde yaylanma / havada ilerleme, hızla sıklık ve yükseklik), ayaklar çuvalda, eller çuval ağzında, kutlama; çok geride kalırsa yaklaştırma
cuval/system.ts     sunucu konumu + tahmin (bitişi sunucudan önce geçmez), lobiye yandan zıplayarak gelme / köylünün çekilmesi, kürsüye yerleştirme, alkış tutan seyirciler, toz, etiketler (çakışmasız)
cuval/venue.tsx     köy şenliği pisti: toprak, kulvar çizgileri ve numaraları, damalı bitiş, BİTİŞ takı, tabelalar, ip çitler, bayraklar, kürsü, kupalar, köy
bilek/system.ts     bilek güreşi: masa (masa uzayında kurulur, ön kameradan devrilme sola-sağa görünsün diye 30° döndürülür), pehlivan duruşu (kalçadan eğilme, dirsek dirseklikte, kenetli eller ip konumuna göre ±70° devrilir, zorlanma titremesi, kazanma/yenilme), destekçiler (alkış, tezahürat, geride kalınca eller başta), etiketler
bilek/BilekStage.tsx  R3F bileşeni ve kamera (önden-yukarıdan, sarsıntı, yakın plan); durum halat kanalından
cuval/CuvalStage.tsx  R3F bileşeni ve kamera (lobi önden, yarış yandan / arkadan takip, hız tahminli yakın plan, kürsü; dikeyde geniş açı)
halat/system.ts     halat çekme: çekiciler (takım formalı karakter, geriye yaslanma, ritmik asılma, ayak adımları, ipe kol IK'si),
                    ip (Catmull-Rom tüp, yere sarkan kuyruklar), kurdele, zemin çizgileri, kararlı "ekranda kim var" seçimi, etiketler
halat/camera.ts     yan açı kamera: genişliğe göre mesafe, zemine sabitlenmiş dikey kadraj, olay yakın planları
halat/HalatStage.tsx  halat sahnesinin R3F bileşeni (durum → sahne, fx → ses/efekt/kamera)
fx/taki.ts          takı töreni: uçan altın, gelinin kuşağı / takı kurdelesi / bilezik yuvaları (kemiğe bağlı, instanced)
env/                prosedürel dokular, aksesuarlar, 6 mekân (kına dahil), atmosfer (gökyüzü, ışık, gölge)
PostFx.tsx          yüksek/ultra kalitede bloom (yalnız HDR > 1,05 parlayan yüzeyler)
clock.ts            müzikal vuruş saati (ses zamanına kilitli; şarkıda vuruş haritası varsa 200 ms'de bir haritaya yeniden kilitlenir)
../audio/playlist.ts  çalma listesi seçimi (sırayla / karışık torba) ve vuruş haritasında konum + yerel tempo (beatAt)
../../tools/beatmap.mjs  vuruş haritası aracı: ffmpeg ile çözme, spektral akı, pencere ortancası tempo, Ellis DP vuruş takibi
World.tsx           R3F sahnesi, otomatik kalite; oyun moduna göre halay ya da halat sahnesi (mekân ortak)
perf.ts             kare hızı ölçümü ve sunucuya performans raporu
```

Kare akışı: (1) her dansçı için hareket, gövde FK ve bacak IK → (2) komşuların omuz konumlarından tutuş noktaları ve kol IK → (3) mendil, etiketler, müzisyenler → (4) efektler → (5) kamera.

**GPU kaynak yönetimi:** Ayrılan karakterin geometrisi, iskelet kemik dokusu ve isim etiketi dokusu `Character.dispose()` ile serbest bırakılır. Mekân bileşenleri `memo` ile sarılıdır; prosedürel dokular ve geometriler içerik anahtarına göre (`useStable`) yalnızca girdi gerçekten değişince yeniden üretilir ve eskileri `useDisposeOnChange` ile silinir. Böylece durum güncellemeleri (saniyede 10'a kadar) GPU belleğini büyütmez.

## Genişletme noktaları

| Ne | Nasıl |
|---|---|
| Yeni halay türü | `dance/styles.ts` içine `DanceStyle` kaydı, `packages/shared` içinde `DanceStyleId` ve etiket, `audio/patterns.ts` içine davul kalıbı |
| Yeni mekân | `env/venues.tsx` içine bileşen, `VenueId` ve etiket |
| Yeni oyun olayı | `ActionType` + `ACTION_LANES` (shared), `GameEngine.onEffectStart`, yayın ekranında `World.tsx` / `system.ts` görseli |
| Yapay zekâ spiker / TTS | `audio/voice.ts` içindeki `VoiceProvider` arayüzünü uygulayın; sunucuda `Announcer` metin üretimini bir sağlayıcıya bağlayın |
| GLB karakter | Mixamo uyumlu iskeletli GLB yükleyip kemikleri `BONE_NAMES` ile eşleyin; IK ve dans sistemi kemik dünya konumlarıyla çalıştığından aynen kullanılabilir |
| Başka canlı yayın platformu | `apps/server/src/live/` içine yeni kaynak; normalize `LiveEvent` üretip `pipeline.ingest()` çağırması yeterli |

## Veri modeli (SQLite)

| Tablo | İçerik |
|---|---|
| `settings` | Tüm ayarlar (JSON, zod ile doğrulanarak birleştirilir; eski sürüm ayarları bozulmaz). Ayrıca `roster` anahtarında kalıcı kadro |
| `commands`, `gift_rules` | Komutlar ve hediye kuralları |
| `blocked_users` | Engelli kullanıcılar (kimlik, ad, sebep) |
| `gift_catalog` | TikTok'tan çekilen veya öğrenilen hediyeler |
| `sessions` | Oturum istatistik anlık görüntüleri |
| `event_log` | Olay geçmişi (ayarlanabilir saklama süresi, varsayılan 14 gün) |
| `music_tracks` | Müzik dosyası BPM / kayma bilgisi |

## Testler

`npm test`: 123 test.
- Streak çift sayım, tekilleştirme, kuyruk taşması, hatalı veri ve işleyici hatası dayanıklılığı.
- Katılım, kapasite, sıra ve sıra üst sınırı, rotasyon, zorunlu katılım, bekleme süresi.
- Kadro geri yükleme: simülasyon/engelli ayıklama, kapasite, halay başı, bozuk/eski kayıt reddi.
- Takı töreni: seri hediye adedi, otomatik tür seçimi, sıfırlama, kadro kaydıyla geri gelme; sonradan eklenen varsayılan hediye kuralının mevcut kurulumlara bir kez eklenmesi.
- Efekt öncelik/birleştirme/süre dolumu, halay başı tutma süresi.
- Türkçe komut eşleştirme, hediye kural önceliği, filtre, metin temizleme.
- IK hassasiyeti, ayak kaymazlığı, hat uzayı dönüşümü, vuruş saati.
- Uçtan uca: HTTP + Socket.IO + SQLite (yetkilendirme, 30 kişilik zincir, test hediyesi → efekt, ayarların ve halay kadrosunun yeniden başlatmada korunması, statik sayfa sunumu).
- Halat çekme: Türkçe takım kelimeleri, katılım ve takım değiştirme beklemesi, takımsız hediye gönderenin az kişili takıma yazılması, güçlü takımın kazanması, eşit çekişte beraberlik, büyük hediye sıçraması, mola sonrası yeni tur, yorum gücü sınırı, kalıcı kayıt ve bozuk/eski kaydın reddi, mod kapalıyken turun bitmemesi.
- Ankara havası: ortadaki iki kişinin seçimi (sıra başı, sırayla dönen ikinci kişi, hediye ve özel dans önceliği, köylülerin ortaya çıkmaması), eğilip-alkış döngüsü, OYNA ile katılım, moda özel spiker cümleleri, takı töreninin atlanması, OYNA komutunun eski kurulumlara bir kez eklenmesi.
- Karakter cinsiyeti: yorumdan okuma ve sohbet içinde yanlış tetiklenmeme, kalıcılık, durum görüntüsüne yansıma, seçilen cinsiyette görünümün aynı tohumdan gelmesi.
- Müzik: çalma listesi sırası ve karışık torba (art arda tekrar yok), vuruş haritasında konum/yerel tempo/uzatma, vuruş haritasının saklanması (korunma, silme).
- Kâbe tavafı: şavt sayımı ve tamamlama, ayrılınca sıradan doldurma, gösteri efektlerinin ve beğeni hedefinin kapalı olması, tamamlayan kalırsa tek sayım.
- Şeytan taşlama: ortak zaman çizelgesi (giriş, üç cemre sırası, taşın bırakma anında sayılması, cemreler arası yürüyüş, yalnız Akabe günü), TAŞLA ile katılım, süre dolunca tamamlama ve ayrılma, gösteri efektlerinin kapalı olması, sıfırlamanın tamamlayan sayacını temizlemesi.
- Bilek güreşi: masadaki pehlivanın tur başında en çok katkı verenden seçilmesi ve tur boyunca değişmemesi, sonraki turda değişmesi, takımdan çıkınca yenisinin gelmesi, spikerin halat cümleleri kullanmaması.
- Çuval yarışı: katılım kelimeleri, lobi ve köylülerle doldurma (gerçek yarışçı ortadaki kulvara, köylünün yerini alma), kulvarlar dolunca erken başlama ve sıraya alma, geri sayım ve yarış, beğenilerle kazanma, süre dolunca en öndekinin kazanması, turbo hediye, hediye gönderenin sıradaki yarışta öne alınması, köylünün şampiyonlara yazılmaması, şampiyon kaydının geri yüklenmesi ve eski kaydın reddi, mod kapalıyken yarışın bitmemesi; halay motorunun bu modda katılım almaması, `YARIŞ KADIN` ile cinsiyet seçimi.
- TikTok köprü sürecinin başlaması ve IPC.
- TikTok mesaj dönüştürücüsü: v2 (protobuf) ve v1 biçimleri, sunucu şemasıyla uyum.
