# Ekran Alıntısı Yöneticisi — tasarım notu

Durum: ilk sürüm (0.1.0), 2026-12-06. Masaüstü standardı: `tarus/MASAUSTU-UYGULAMA-STANDARDI.md`. Altıncı tarus masaüstü uygulaması (Monitör, Ses, Batarya, İndirme, Sıkıştırma'dan sonra).

## 1. Ne yapar
Genel kısayolla ekranı dondurur ve karartır; fareyle bölge (ya da pencere / tüm ekran) seçilir; seçimin yanında anında araç çubuğu açılır. Çıktı panoya kopyalanır, dosyaya kaydedilir ya da (yalnız kullanıcı açtıysa) yüklenir. «Benzer görsel ara» yoktur.

## 2. Mimari (Tauri 2, standart tepsi deseni)
| Pencere | Etiket | Rol |
|---|---|---|
| Popup | `main` | Tepsi tıklaması: sistem stilinde, 340 px; «Bölge / Pencere / Tüm ekran» düğmeleri + son çekimler galerisi |
| Ana pencere | `pencere` | 780×600; yalnız **Son Çekimler** (büyük galeri) + Ayarlar + Hakkında |
| Kaplama | `kaplama-<n>` (monitör başına) | Tam ekran, dekorasyonsuz, şeffaf olmayan, menü çubuğunun üstünde; dondurulmuş ekran görüntüsü + karartma + seçim + araç çubuğu + anotasyon |

Rust (`src-tauri/src/`): `state.rs` (ayarlar, geçmiş), `yakala/{macos,windows,other}.rs` (ekran + pencere listesi + izin), `kaplama.rs` (kaplama pencereleri, özel `ekran://` protokolü), `kisayol.rs` (global-shortcut kaydı/çakışma), `pano.rs` (arboard), `paylas.rs` (isteğe bağlı yükleme, `ureq`), `lib.rs` (tepsi, popup, komutlar). Arayüz iş mantığı taşımaz; çıktı kodlama/yazma Rust'ta.

### Çekim akışı
1. Kısayol (ya da popup düğmesi) → `cekim_baslat(mod)`: izin denetimi → her monitör için tam çözünürlüklü RGBA yakalanır (macOS `CGDisplayCreateImage`; Retina'da fiziksel piksel) → bellekte `Cekim{id, monitorler[]}`.
2. Her monitörde kaplama penceresi açılır; görüntü `ekran://localhost/<cekim>/<monitor>.png` (CORS başlıklı) ile verilir. PNG kodlama `Fast`.
3. Kaplamada seçim CSS pikselinde; kırpma görüntü pikselinde (`ölçek = doğalGenişlik / innerWidth`) → Retina doğru.
4. Anotasyonlar kaplamadaki canvas'a vektör nesneler olarak çizilir (geri al/yinele = nesne yığını). Bitirirken tam çözünürlükte ekran dışı canvas'a kompozit edilir.
5. `cekim_bitir(png, eylem)` (ham bayt gövdesi): `kopyala` → arboard; `kaydet` → klasör + dosya adı kalıbı; `paylas` → yükleme. Her çıktı geçmişe de yazılır (küçük resim + tam PNG, son N).

### Kısayol
Varsayılan: Windows `PrintScreen`, macOS `Control+Shift+4`. Ayarlar'da tuş yakalama kutusu; kayıt başarısız olursa (başka uygulama tutuyor) hata gösterilir, eski kısayol korunur.

### Seçim kipleri
- **Bölge:** sürükle; kenar/köşe tutamaçlarıyla yeniden boyutla, içeriden taşı.
- **Pencere:** fare üstündeki pencere vurgulanır, tıkla (macOS `CGWindowListCopyWindowInfo`, Windows `EnumWindows`).
- **Tüm ekran:** imlecin bulunduğu monitör hazır seçili gelir.

### Anotasyon araçları
Ok, çizgi, dikdörtgen, vurgu (fosforlu), serbest çizim, metin, bulanıklaştır/piksellendir; renk paleti (9 renk), kalınlık (3 kademe), geri al / yinele. Bulanıklaştırma piksellendirme olarak uygulanır (geri döndürülemez; ham görüntü dosyaya yazılmaz).

### Ayarlar
Tema (kit) · Genel (Dil, Girişte Başlat, Kısayol, Kayıt klasörü, Dosya adı kalıbı, Otomatik kaydet, Çekimden sonra kopyala, Geçmiş sınırı) · Paylaşım (varsayılan **kapalı**; adres alanı) · Hakkında (kit).
Dosya adı kalıbı: `{tarih}`, `{saat}`, `{sira}`, `{ekran}` → varsayılan `Ekran Alıntısı {tarih} {saat}`.

## 3. Marka
Anahtar `ekran-alintisi-yoneticisi`, ad «tarus Ekran Alıntısı Yöneticisi», glif lucide `crop`, renk **#DB2777** (gül, **öneri; kullanıcı onayı bekliyor** — mevcut ürünlerle (mavi/amber/yeşil/kırmızı Posta #dc2626) karışmaması için pembe-mor ailesi). Pafta numarası: 08 / EKRAN.

## 4. Riskler
1. **Ekran kaydı izni (macOS 10.15+).** İzin, kodu çalıştıran *ana yürütülebilir* için verilir. Geliştirme derlemesi (ad-hoc imza) her derlemede yeni kimlik alır; TCC kaydı sıfırlanır → her derlemede yeniden izin gerekir. Developer ID ile imzalı sürümde kalıcıdır. İzin yokken `CGDisplayCreateImage` hata vermez, **yalnız duvar kağıdı/boş masaüstü döner**; bu yüzden her çekimden önce `CGPreflightScreenCaptureAccess` denetlenir, yoksa `CGRequestScreenCaptureAccess` + Ayarlar'da açma yönlendirmesi gösterilir. İzin verildikten sonra uygulamanın yeniden başlatılması gerekebilir (sistem davranışı), arayüz bunu söyler.
2. **Kısayol çakışması.** macOS `⌘⇧3/4/5` sistemindir; `PrintScreen` Mac'te yoktur. Windows'ta `PrintScreen` Ekran Alıntısı Aracı'na bağlı olabilir (Ayarlar › Erişilebilirlik › Klavye); kayıt reddedilirse kullanıcıya söylenir.
3. **Kaplama penceresi düzeyi.** Menü çubuğu/Dock'un üstünde ve tam ekran uygulamaların Space'inde görünmesi için NSWindow düzeyi ve collection behavior elle ayarlanır (objc2). Yalnız gerçek makinede doğrulanır.
4. **Çoklu monitör / DPI karışımı.** Her monitör kendi kaplamasında, kendi ölçeğiyle; monitörler arası tek seçim yok (kısıt). Windows'ta farklı DPI'lı ekranlar denenmedi.
5. **Büyük ekranlar.** 5K+ PNG kodlama ve bellek (~60 MB/ekran); çekim bitince bellekten atılır.
6. **Windows.** Kod yazıldı (`BitBlt/GetDIBits`, `EnumWindows`, kayıt defteri başlangıcı) fakat bu Mac'ten **derlenmedi/çalıştırılmadı**; ilk Windows derlemesinde derleme hataları beklenir. Windows'ta yüksek DPI için manifest `PerMonitorV2` gerekir (Tauri varsayılanı).
7. **Paylaşım gizliliği.** Yükleme yalnız ayar açıkken ve kullanıcı düğmeye basınca olur; adres kullanıcı tarafından girilir, varsayılan boş.
8. **Güncelleyici anahtarı** ve imzalama: `tarus-guncelleyici.key` ortak; ilk yayından önce `tauri.conf.json` içindeki uç nokta/depo doğrulanır (depo henüz oluşturulmadı).

## 5. Kapsam dışı (sonra)
Çok monitörlü tek seçim, gecikmeli çekim, kaydırmalı sayfa çekimi, ekran kaydı (video), geçmiş öğesini yeniden düzenleme, sistem paylaşım sayfası.

## 6. Geliştirme kancaları ve istisnalar
- **Test kancaları (yalnız geliştirme):** `EKRAN_TEST="x,y,w,h"` ve `EKRAN_TEST_EYLEM=kopyala|kaydet` ortam değişkenleri kaplamayı verilen bölge ve eylemle otomatik sürer (sentetik fare olayı Erişilebilirlik izni olmadan işlemediği için). CLI: `--probe`, `--self-test`, `--baslat=<kip>`, `--goster=<popup|gecmis|ayarlar[/sekme]|hakkinda>`.
- **Sabit renk istisnası:** Kaplamanın karartma/siyah/beyaz katmanı ve ek açıklama paleti tema bağımsız, bilerek sabittir (ekran görüntüsü üzerinde okunurluk). Arayüzün geri kalanı yalnız `--fs-*` belirteçlerini kullanır.
- **Kit isteği:** Paylaşım sekmesi, kitte `paylasim` sekme türü olmadığı için `gizlilik` (Shield) türünü kullanır; kite ayrı tür eklenmesi önerilir.

## 7. Doğrulama durumu (macOS, 2026-12-06)
Doğrulandı: `tsc --noEmit`, `cargo check` temiz; `--probe`/`--self-test` (2 ekran, izin var); kaplama iki monitörde menü çubuğunun üstünde; dikdörtgen/ok/vurgu/metin/kalem/bulanıklaştırma canlı ve çıktı PNG'sinde; kopyala (panoda PNG), kaydet (dosya + geçmiş); açılır pencere, Son Çekimler, Ayarlar (Tema/Genel/Paylaşım), Hakkında; sürüm `.app` derlemesi (imzalı, notarize edilmemiş).
Doğrulanmadı: gerçek fare sürükleme/klavye, gerçek kısayol basışı, izin-yok akışı (yalnız mantık), paylaşım yüklemesi, kısayol çakışması, **Windows'un tamamı**.

## 8. Ad ve arayüz kararları (2026-12-06)
- Ürün adı **Ekran Alıntısı Yöneticisi** (kısa ad «Ekran Alıntısı»); marka anahtarı `ekran-alintisi-yoneticisi`; varsayılan kayıt klasörü `~/Pictures/Ekran Alıntıları`, dosya adı kalıbı `Ekran Alıntısı {tarih} {saat}`.
- Seçim alanı Lightshot gibi iki tonlu **sabit kesikli** çerçeve (beyaz zemin + siyah kesik), küçük kare tutamaklar, boyut etiketi seçimin üstünde. Anotasyon «dikdörtgen» aracı düz çerçeve, varsayılan kırmızı.
- Araç düzeni Lightshot gibi: çizim araçları/renk/kalınlık seçimin yanında dikey çubuk, kopyala/kaydet/kapat seçimin altında yatay çubuk.
