# Lisanslar ve ticari kullanım notları

> Bu belge bilgilendirme amaçlıdır, **hukuki tavsiye değildir.** Ürünü satmadan veya dağıtmadan önce bir hukukçuya danışın.

## Üçüncü taraf bağımlılıklar

| Paket | Lisans | Nerede |
|---|---|---|
| three, @react-three/fiber, @react-three/drei | MIT | Yayın ekranı |
| react, react-dom, zustand, socket.io(-client) | MIT | Web / sunucu |
| fastify, @fastify/static, zod, tsx, concurrently | MIT | Sunucu / geliştirme |
| vite, @vitejs/plugin-react, tailwindcss, vitest | MIT | Derleme / test |
| dotenv | BSD-2-Clause | Sunucu |
| typescript | Apache-2.0 | Geliştirme |
| tiktok-live-api-sdk | MIT | Köprü (dolaylı) |
| **tiktok-live-connector 2.5.0** | **AGPL-3.0-only** | **Yalnızca `apps/tiktok-bridge`** |
| **tiktok-live-proto** | **AGPL-3.0-only** | **Yalnızca köprü (dolaylı)** |
| Baloo 2, Inter (@fontsource paketleri) | SIL Open Font License 1.1 | Arayüz yazı tipleri (projeye gömülü, internet gerektirmez) |

## AGPL-3.0 hakkında

`tiktok-live-connector` sürüm 1.x MIT lisanslıydı; güncel sürüm 2.x **AGPL-3.0**'dır. AGPL, yazılımı **dağıttığınızda** (veya değiştirilmiş hâlini kullanıcılara ağ üzerinden sunduğunuzda) kaynak kodunu aynı lisansla paylaşmanızı gerektirebilir.

HalayArena'da bu kütüphane yalnızca **ayrı bir süreçte** çalışan `apps/tiktok-bridge` paketinde kullanılır. Ana uygulama onunla yalnızca JSON IPC mesajlarıyla konuşur; doğrudan import etmez. Bu "kol mesafesi" ayrımı yaygın bir yaklaşımdır, ancak AGPL kapsamının nerede bittiği hukuki yoruma açıktır.

Pratik seçenekler:

1. **Kendi yayınlarınızda kullanmak (dağıtım yok):** Genellikle en az risklidir.
2. **Ürünü satmak/dağıtmak:**
   - (a) Köprü paketini AGPL koşullarıyla (kaynak koduyla) dağıtın ve ana uygulamayı ayrı tutun. Bunun yeterli olup olmadığını bir hukukçuya doğrulatın.
   - (b) Köprüyü, ticari lisanslı bir resmî/üçüncü taraf API ile değiştirin. Örneğin Euler Stream'in ücretli WebSocket API'si. Bu durumda yalnızca `apps/server/src/live/tiktokSource.ts` ve köprü değişir; olay biçimi aynı kalır.
3. Kütüphane yazarının ticari lisans seçeneği olup olmadığını sorabilirsiniz.

## TikTok ve Euler Stream

- TikTok-Live-Connector **resmî değildir**. TikTok'un kullanım koşulları otomatik veri erişimini kısıtlayabilir. Kullanım riski ve sorumluluğu yayıncıya aittir.
- WebSocket imzalama üçüncü taraf **Euler Stream** hizmetiyle yapılır ve onun koşulları da geçerlidir. Bağlanılan yayıncının kullanıcı adı ve oda bilgisi bu hizmete gider. Varsayılan ayarlarda sizin TikTok oturum çerezleriniz gönderilmez (`authenticateWs: false`).
- Uygulama hediye karşılığında **gerçek para ödülü, çekiliş veya garantili kazanç** sunmaz. Hediyeler yalnızca görsel/eğlence efektleri tetikler ve hediye göndermeyen herkes ücretsiz katılabilir. Yine de TikTok'un güncel LIVE Topluluk Kuralları ve Sanal Öğe Politikası'nı (ör. hediye karşılığı vaatler, kumar benzeri mekanikler) yayın öncesi kontrol edin.

## Proje içerikleri

- 3D karakterler, mekânlar, dokular, müzik ve ses efektleri bu projede **kodla üretilmiştir**; üçüncü taraf model, doku veya ses dosyası içermez.
- `music/` klasörüne koyduğunuz dosyaların lisansından siz sorumlusunuz.
