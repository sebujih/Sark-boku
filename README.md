# 🎧 Şarkı Düellosu

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/sebujih/Sark-boku)

Arkadaşlarınla telefonlarından oynayabileceğin, **online, tek elemeli bir müzik turnuvası**.
Her düelloda bir **tema** çıkar; iki rakip o temaya en çok yakışan şarkıyı 30 saniye içinde seçer,
şarkılar kimin seçtiği belli olmadan **A** ve **B** olarak dinlenir, oda oylar, kazanan tur atlar.
En son ayakta kalan **şampiyon** olur.

Bu proje, gönderdiğin [Guezzer — Şarkı Düellosu](https://play.guezzer.com/r/QNUH) oyunundan ilham alan
özgün bir uygulamadır; o sitenin kodu, görselleri ya da verileri kopyalanmamıştır.

---

## Özellikler

- **Online oda**: 4 harflik oda kodu + davet linki. Arkadaşlar linke tıklayıp isim ve emoji avatar seçerek katılır.
- **3–8 oyuncu**, tek elemeli turnuva ağacı (bay geçmelerle birlikte), 2, 3 veya 4 tur.
- **Tema havuzu**: 90 hazır tema + lobide istediğin kadar (en fazla 20) özel tema ekleme. Referans oyunun resmî
  tanıtım sayfalarında herkese açık olan örnekler (**“Yol şarkısı”**, **“Kına gecesinde herkesi ağlatan şarkı”**,
  **“Düğünde halayı başlatan şarkı”**, **“Arabada ağlarken dinlenecek en iyi şarkı”**, **“Spor salonunda son seti
  kaldıracak şarkı”**) havuza birebir eklendi; kalanı aynı “vibe cümlesi” tarzında yazıldı. Her düelloya havuzdan
  rastgele, daha önce kullanılmamış bir tema çıkar.
- **Şarkı arama ve 30 sn önizleme**: iTunes (birincil) + Deezer (ikincil/yedek kesit) üzerinden arama.
  Arama ve ses sunucu üzerinden geçer; istemciye ham ses adresi verilmez.
- **“Patlama noktası” (drop)**: 30 sn’lik önizlemenin enerjisi tarayıcıda Web Audio ile analiz edilir; şarkı sessiz
  girişi atlanıp **en hareketli yerinden** çalmaya başlar. Seçici dalga formundan başlangıcı elle de kaydırabilir
  veya “Baştan” çalabilir.
- **Kör dinleme**: İki şarkı, seçen kişi belli olmadan A/B olarak, sunucu saatine göre senkron çalar.
  Oylar gelene kadar şarkı adları/sanatçılar istemcilere gönderilmez.
- **Oylama**: İki seçici dışındaki herkes (elenenler ve sonradan katılan seyirciler dahil) oy verir.
  Herkes oyunu kullanınca süre beklenmeden sonuç açılır; beraberlikte **önce seçimi kilitleyen** kazanır.
- **Puanlama**: Tur atlama +100, aldığı her oy +1. Sonuç ekranı; şampiyon, sıralama, gecenin şarkıları ve rövanş.
- **Tam şarkı bağlantıları**: Şarkı kartlarından tek dokunuşla **YouTube Music**’te arama veya (varsa) **Apple Music**
  parça bağlantısı açılır.
- **Hoparlör seçimi**: Aynı odadaysanız sesi tek cihazda (varsayılan: odayı kuranın cihazı) açık bırakırsınız;
  uzaktan oynuyorsanız herkes kendi cihazında sesi açar. Herkesin hoparlörü kapatmasına karşı uyarı gösterilir.
- **Maç öncesi “Sıradaki Düello” önizlemesi**: Her düellodan önce kısa bir önizleme ekranı gelir; iki rakip VS kartında,
  turnuva ağacı ve geri sayım gösterilir. Tema referans oyundaki gibi önizlemede gizli kalır; süre dolunca (veya oda
  sahibi “Hemen başlat” deyince) tema açıklanır ve seçim süresi sıfırdan başlar.
- **Ses kontrolleri**: Dinleme sırasında herkes kendi cihazında **Sesi durdur / Devam et** yapabilir; ana ses seviyesi
  kaydırıcısı (üst bardaki hoparlör düğmesi ve dinleme ekranı, %0–100, sessize al) tüm seslere uygulanır ve cihazda
  hatırlanır. Aşama veya maç değişince, odadan çıkınca ya da sekme arka plana geçince tüm sesler anında kesilir.
- **Karanlık tema (varsayılan) + açık tema**: Sağ üstteki güneş/ay düğmesiyle anında değişir, tercih hatırlanır.
- **Ana menü**: Üst bardaki ev düğmesi ve final ekranındaki “Ana menüye dön” ile odadan çıkıp ana menüye dönülür.
- **Bağlantı dayanıklılığı**: Sayfa yenilenince aynı oyuncu olarak geri dönülür; aynı oturum ikinci bir sekmede
  açılırsa “başka cihazdan girildi” penceresi çıkar; host koparsa 25 sn sonra yetki devreder.

---

## Hızlı başlangıç (kendi bilgisayarında)

Gereken: **Node.js 20+** (Node 22 önerilir).

```bash
npm install
npm run dev
```

- Arayüz: <http://localhost:5173>
- Sunucu (API + Socket.IO): <http://localhost:3001> (Vite tarafından proksilenir)

Üretim derlemesi tek porttan çalışır:

```bash
npm run build     # istemciyi dist/client içine derler
npm start         # http://localhost:3001 üzerinden siteyi + WebSocket'i sunar
```

Test ve tip kontrolü:

```bash
npm test          # 28 birim testi (turnuva ağacı, önizleme, oyun akışı, patlama noktası)
npm run typecheck # istemci + sunucu TypeScript kontrolü
```

Uçtan uca (tarayıcı) testleri `e2e/` altındadır: `e2e/e2e.mjs` (4 oyunculu tam turnuva, oylama, sonuç,
rövanş, yeniden bağlanma, ikinci sekme) ve `e2e/mobile.mjs` (3 oyunculu mobil akış). Çalıştırmak için
Playwright ve Edge tarayıcısı gerekir; sunucu `http://localhost:3001` adresinde çalışıyor olmalıdır:

```bash
npm i -D playwright
node e2e/e2e.mjs
node e2e/mobile.mjs     # ekran görüntüleri e2e/screenshots/ klasörüne kaydedilir
```

Ortam değişkenleri (isteğe bağlı):

| Değişken | Açıklama | Varsayılan |
| --- | --- | --- |
| `PORT` | Sunucu portu | `3001` |
| `AUDIO_SECRET` | Ses proxy token’larını imzalayan gizli anahtar | Her açılışta rastgele |

---

## Nasıl oynanır?

1. Ana sayfada adını ve avatarını seç, **Yeni Oda Kur**’a bas. 4 harflik oda kodu ve davet linki oluşur.
2. **Linki kopyala** veya **WhatsApp** düğmesiyle arkadaşlarına gönder (3–8 kişi).
3. Oda sahibi lobide süreleri (seçim / dinleme / oylama) ayarlar, isterse tema ekler ve **Turnuvayı Başlat**’a basar.
4. Her düelloda:
   - Herkese bir **tema** gösterilir (örn. “Yol şarkısı”).
   - İki rakip kendi telefonundan şarkı arar, önizlemeyi dinler, “Bu şarkıyla yarış” ile seçimini kilitler.
   - Seçimler gizlidir. İki rakip de seçince şarkılar **A** ve **B** olarak, kime ait olduğu belli olmadan çalar.
   - Diğerleri oy verir. Beraberlikte önce seçimi kilitleyen kazanır.
   - Süre dolmadan seçim yapamayan hükmen kaybeder; ikisi de seçemezse bir kez yeni temayla tekrar denenir,
     yine olmazsa kura atılır.
5. Tur atlayan her seferinde **+100**, aldığı her oy **+1** puan getirir. Finali kazanan şampiyon olur;
   isterseniz aynı odada “Yeni turnuva başlat” ile rövanş yapılır.

### Sesin nereden çalacağı?

- **Oyun içi ses her zaman 30 sn’lik önizlemedir** (iTunes / Deezer). Tam şarkıyı site içinde çalmak için
  lisanslı tam ses gerekir; bu proje onu yapmaz.
- **Hangi cihazın hoparlör olacağını sen seçersin**: Üst bardaki “Ses açık / Ses kapalı” düğmesi o cihazın
  hoparlörünü açar/kapatır. Varsayılan olarak odayı kuranın cihazı açıktır. Aynı evdeyseniz tek cihaz açık kalsın;
  uzaktan oynuyorsanız herkes kendi cihazında açsın. En az bir cihaz açık değilse dinleme ekranı uyarır.
- **Şarkının hangi kısmından çalacağını seçersin**: Varsayılan olarak önizlemenin en hareketli yeri (“patlama noktası”)
  otomatik bulunur. Seçici, dalga formu üzerinden başlangıcı değiştirebilir, “Baştan” veya “Patlama noktası” diyebilir.
  iTunes ve Deezer bazen aynı şarkının farklı 30 sn’lik kesitlerini döndürür; seçici “Kesit” sekmelerinden daha iyisini seçebilir.
- **Tam şarkı**: Sonuç ve recap kartlarındaki **YouTube Music** düğmesi şarkıyı YouTube Music’te arar; **Apple Music**
  düğmesi varsa doğrudan parçayı açar. YouTube’dan ses çekilmez (hem kural dışı hem de kör oylamayı bozar).

### Temalar nereden geliyor?

- Referans sitedeki temaların tam listesi kendi sunucularında tutulduğu için dışarıdan erişilebilir değil; resmî
  tanıtım sayfalarında (Türkçe ve İngilizce) herkese açık olan 5 örnek tema havuza birebir eklendi:
  “Yol şarkısı”, “Kına gecesinde herkesi ağlatan şarkı”, “Düğünde halayı başlatan şarkı”,
  “Arabada ağlarken dinlenecek en iyi şarkı”, “Spor salonunda son seti kaldıracak şarkı”.
- Kalan 85 tema aynı tarzda (uzun, durumsal “vibe cümleleri”) bu oyun için yazıldı.
- Kendi listesini değiştirmek çok kolay: **`shared/topics.ts`** dosyasındaki `BUILTIN_TOPICS` dizisini düzenle,
  sunucuyu yeniden başlat. Ek olarak lobide herkes odaya özel tema ekleyebilir.

---

## Yayınlama

Kod, tek bir Node.js süreci olarak çalışacak şekilde tasarlandı (statik istemci + Socket.IO aynı portta).

### Seçenek 1 — Render’a ücretsiz deploy (7/24 link)

1. Projeyi bir GitHub deposuna koy (`git init`, commit, push).
2. [render.com](https://render.com) hesabı aç → **New → Web Service** → GitHub deponu bağla.
   (Depoda hazır `render.yaml` var; Blueprint olarak da kullanabilirsin.)
3. Ayarlar: **Runtime** Node, **Build Command** `npm install --include=dev && npm run build`, **Start Command** `npm start`,
   **Health Check Path** `/api/health`, plan **Free**. (`render.yaml` kullanırsan bunlar otomatik gelir.)
4. Deploy bitince `https://<servis-adin>.onrender.com` adresini arkadaşlarınla paylaş.

Notlar: Ücretsiz plan 15 dakika kimse girmezse uykuya geçer; sonraki ilk açılış 30–60 saniye sürebilir
(oyun başladıktan sonra bağlantı açıkken sorun olmaz). Oda verileri bellekte tutulduğu için servis yeniden
başlarsa aktif odalar kapanır.

### Seçenek 2 — Kendi bilgisayarın + Cloudflare Tunnel (hesapsız, ücretsiz)

```bash
npm install
npm run build
npm start
# başka bir terminalde (cloudflared kurulu olmalı):
cloudflared tunnel --url http://localhost:3001
```

Cloudflare’ın verdiği `https://....trycloudflare.com` adresini paylaşabilirsin. Bilgisayarın ve tünel açık
olduğu sürece çalışır; her açılışta adres değişir. Aynı Wi-Fi’deyseniz tünele bile gerek yok:
`http://<bilgisayarın-yerel-IP'si>:3001`.

---

## Proje yapısı

```
sarki-duellosu/
├─ index.html              # Vite giriş sayfası (tema ön yüklemesi + meta)
├─ shared/                 # İstemci ve sunucunun ortak kullandığı saf kod
│  ├─ types.ts             # Socket/state tipleri
│  ├─ constants.ts         # Süre seçenekleri, emoji/renk paleti, limitler
│  ├─ topics.ts            # 90 hazır tema (düzenlenebilir)
│  └─ drop.ts              # "Patlama noktası" algoritması (saf fonksiyon)
├─ server/src/
│  ├─ index.ts             # Express + Socket.IO + /api/search + /api/audio
│  ├─ room.ts              # Oda sınıfı: lobi, turnuva ağacı, düello durum makinesi, puanlar
│  ├─ rooms.ts             # Oda yöneticisi (kod üretimi, boş oda temizliği)
│  └─ music.ts             # iTunes + Deezer arama, birleştirme, imzalı ses proxy'si, önbellekler
├─ src/                    # React istemci
│  ├─ App.tsx              # Yönlendirme, socket, oturum, tema, bildirimler
│  ├─ components/          # Home, Lobby, Game (Pick/Listen/Vote/Reveal), Finished, Bracket…
│  ├─ lib/audio.ts         # Web Audio oynatma, düello senkronu, ses analizi, önbellekler
│  ├─ lib/socket.ts, storage.ts, format.ts, actions.ts
│  └─ styles.css           # Açık + karanlık tema (CSS değişkenleri)
├─ tests/                  # Vitest birim testleri
├─ render.yaml             # Render Blueprint
└─ e2e/                    # Playwright uçtan uca testleri (ekran görüntüleri .gitignore'da)
```

### Mimari notlar

- **Sunucu otoritedir.** Süreler, seçimlerin gizliliği, oylar, puanlar ve turnuva ağacı sunucuda yönetilir;
  istemcilere her zaman kendi oyuncusuna göre filtrelenmiş `RoomState` gönderilir. Seçimler oylama bitene kadar
  sadece seçenin kendisine, şarkı adları ise ancak sonuç ekranında herkese açılır.
- **Odalar bellekte tutulur** (veritabanı yok). Boş kalan odalar 10 dakika sonra silinir.
- **Ses proxy’si**: Önizleme adresleri HMAC ile imzalanır ve yalnızca `*.itunes.apple.com` / `*.dzcdn.net`
  adreslerine izin verilir; indirilen 30 sn’lik sesler bellekte önbelleklenir.
- **Senkron**: Sunucu her durumda `serverNow` gönderir; istemciler saat farkını hesaplayıp A ve B’yi sunucu
  zaman çizelgesine göre planlar. Hazırlık payı 1,7 sn’dir; ses bağlamı tarayıcı tarafından engellenirse
  ekranda “Sesi başlat” düğmesi çıkar.
- **Gizlilik**: Hesap, e-posta, reklam, analitik yok. Teknik olarak gerekli olanlar dışında çerez kullanılmaz
  (yalnızca tarayıcı `localStorage`’ında profil, oda oturumu ve tema tercihi).

---

## Bilinen sınırlar

- Önizlemeler sabit 30 sn’lik kesitlerdir; patlama noktası bu kesitin içinden seçilir. Tam şarkının nakaratı
  kesitin dışındaysa oraya atlanamaz (lisanslı tam ses gerekir).
- iTunes/Deezer arama sonuçları bölgeye ve o güne göre değişebilir; çok nadir şarkılarda önizleme bulunmayabilir.
- Oda başına en fazla 8 oyuncu (3’ten az oyuncuyla başlatılamaz; oy verecek birileri gerekir).
- Sunucu yeniden başlarsa aktif odalar kaybolur.
- Bu proje Guezzer, Spotify, Apple, YouTube veya başka bir markayla bağlantılı değildir.
