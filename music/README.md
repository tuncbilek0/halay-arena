# Müzik klasörü

Şarkılarınızı bu klasöre koyun (`.mp3`, `.ogg`, `.wav`, `.m4a`, `.aac`, `.flac`, `.webm`). Dosya adında Türkçe karakter ve boşluk kullanmamak en sorunsuzudur (`ankarali-namik-dar-geldi.mp3` gibi).

- Yönetim paneli → **Ses & spiker** → **Müzik** kartında görünürler. Tek şarkı (döngü) ya da **çalma listesi** olarak çalınabilir; listeye ✓ ile eklenir, ↑ ↓ ile sıralanır, karışık çalınabilir.
- Dansın müziğe tam oturması için her şarkının **vuruş haritasını** çıkarın (ffmpeg gerekir):

  ```
  node tools/beatmap.mjs --push http://localhost:3001 data/admin-password.txt music/sarki.mp3
  ```

  Araç tempoyu, ilk vuruşu ve her vuruşun zamanını bulup sunucuya yazar; tempo şarkı içinde değişse de dans kaymaz. Çok yavaş ya da çok hızlı şarkılarda tempo aralığı verilebilir: `music/sarki.mp3:70:100`. Başlık için `--title "Şarkı – Sanatçı"`.
- Haritası olmayan şarkılarda dans, paneldeki **BPM** ve **Kayma (ms)** değerine göre ritim tutar.
- Varsayılan kaynak, kodla üretilen **telifsiz davul-zurna** müziğidir; internet ya da dosya gerektirmez.

> ⚠️ Lisanssız ticari şarkılar TikTok yayınınızın sesinin kısılmasına veya yayının kısıtlanmasına yol açabilir.

Bu klasördeki dosyalar git'e eklenmez (bu README hariç).
