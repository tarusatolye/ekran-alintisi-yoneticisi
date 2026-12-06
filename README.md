<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/afis-koyu.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/afis-acik.svg">
  <img alt="tarus Ekran Görüntüsü Yöneticisi — macOS ve Windows" src="docs/readme/afis-koyu.svg" width="100%">
</picture>

<p align="center">
  <a href="LICENSE"><img alt="Lisans: MIT" src="https://img.shields.io/github/license/tarusatolye/ekran-goruntusu-yoneticisi?style=flat-square&color=c8b89a&labelColor=0c0b0a&label=lisans"></a>
  <img alt="Platform: macOS ve Windows" src="https://img.shields.io/badge/platform-macOS%20%C2%B7%20Windows-c8b89a?style=flat-square&labelColor=0c0b0a">
  <a href="https://github.com/tarusatolye/ekran-goruntusu-yoneticisi/releases/latest"><img alt="Son sürüm" src="https://img.shields.io/github/v/release/tarusatolye/ekran-goruntusu-yoneticisi?style=flat-square&color=c8b89a&labelColor=0c0b0a&label=s%C3%BCr%C3%BCm"></a>
</p>

**Ekran Görüntüsü Yöneticisi**, macOS ve Windows için genel kısayolla ekranı donduran, fareyle bölge (ya da pencere / tüm ekran) seçtiren, seçimin yanında anında işaretleme araçları sunan ve sonucu panoya kopyalayan ya da dosyaya kaydeden, sistem tepsisinde çalışan Tauri 2 tabanlı hafif bir masaüstü uygulamasıdır.

<img src="docs/readme/ekran-kaplama.png" alt="Bölge seçimi, işaretleme araç çubuğu ve renk/kalınlık seçimi" width="100%">

<table>
  <tr>
    <td width="50%"><img src="docs/readme/ekran-popup.png" alt="Tepsi popup'ı: çekim kipleri ve son çekimler"></td>
    <td width="50%"><img src="docs/readme/ekran-ayarlar.png" alt="Ayarlar: kısayol, kayıt klasörü ve dosya adı kalıbı"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>01</b> · TEPSİ</sub></td>
    <td align="center"><sub><b>02</b> · AYARLAR</sub></td>
  </tr>
</table>

### ◢ Ne yapar

- **Kısayolla çekim:** ekran donar ve kararır; sürükleyerek bölge seçilir, kenar tutamaçlarıyla yeniden boyutlandırılır, içeriden taşınır.
- **Pencere ve tüm ekran:** pencere kipinde fare üstündeki pencere vurgulanır; tüm ekran kipinde imlecin bulunduğu monitör seçili gelir.
- **İşaretleme:** ok, çizgi, dikdörtgen, vurgu (fosforlu kalem), serbest çizim, metin, bulanıklaştır (piksellendirme); renk ve kalınlık seçimi; geri al / yinele.
- **Panoya kopyala ya da kaydet:** kayıt klasörü ve dosya adı kalıbı (`{tarih} {saat} {sira} {ekran}`) ayarlanır.
- **Çoklu monitör ve Retina:** her monitör kendi kaplamasında, gerçek piksel çözünürlüğüyle yakalanır.
- **Son çekimler:** tepsi popup'ında küçük galeri, ana pencerede tam galeri; tek tıkla kopyala, klasörde göster, kaydet, sil.
- **İsteğe bağlı paylaşım:** varsayılan kapalıdır; açılırsa görüntü yalnız siz «Paylaş»a basınca, sizin girdiğiniz adrese gönderilir.
- **Girişte başlat, 9 tema, Türkçe / English** arayüz; kısayol Ayarlar'dan değiştirilir.

### ◢ Kurulum

[**Son sürümü indir →**](https://github.com/tarusatolye/ekran-goruntusu-yoneticisi/releases/latest)

- **macOS:** indirdiğiniz paketi açıp uygulamayı *Uygulamalar* klasörüne sürükleyin. İlk çekimde macOS **Ekran Kaydı** izni ister: *Sistem Ayarları › Gizlilik ve Güvenlik › Ekran ve Sistem Ses Kaydı* bölümünde uygulamaya izin verip uygulamayı yeniden başlatın. İmzasız bir sürümde Gatekeeper uyarı verirse uygulamaya sağ tıklayıp «Aç»ı seçin.
- **Windows:** kurulum dosyasını çalıştırın. İmzasız bir sürümde SmartScreen uyarı verirse «Ek bilgi → Yine de çalıştır»ı seçin. `PrintScreen` tuşu Windows'un Ekran Alıntısı Aracı'na bağlıysa *Ayarlar › Erişilebilirlik › Klavye* bölümünden kapatın ya da farklı bir kısayol seçin.

Varsayılan kısayol: Windows'ta `PrintScreen`, macOS'ta `Ctrl+Shift+4`. Güncellemeler uygulama içinden (Hakkında › Güncellemeleri Denetle) ya da [Releases](https://github.com/tarusatolye/ekran-goruntusu-yoneticisi/releases) sayfasından yapılır. Sürümler `A.B.C` biçimindedir.

### ◢ Komut satırı

```bash
"Ekran Görüntüsü Yöneticisi.app/Contents/MacOS/ekran-goruntusu-yoneticisi" --probe
```

`--probe` ekranları, ekran kaydı iznini, kısayolu ve geçmiş sayısını yazar (yalnız okur); `--self-test` ekranı yakalayıp bellekte kodlar, diske yazmaz; `--help` seçenekleri listeler.

<details>
<summary><b>Kaynaktan derleme</b></summary>

Node.js 20 ya da üstü, Rust (stable) ve macOS ya da Windows gerekir.

```bash
npm install
npm run tauri build
```

</details>

### ◢ Notlar ve sınırlar

- Seçim tek monitör içindedir; monitörler arası tek seçim yoktur.
- macOS'ta izin verilmeden yakalama yapılamaz; uygulama izin durumunu denetler ve ilgili ayar sayfasını açar.
- Çekimler ve ayarlar yalnız bu bilgisayarda saklanır.

### ◢ Lisans ve atıf

[MIT](LICENSE) © 2026 Tarus. Kullanım koşulları ve sorumluluk reddi: [KULLANIM-SOZLESMESI.md](KULLANIM-SOZLESMESI.md). Kullanılan üçüncü taraf yazılımlar: Tauri, React, lucide, Tailwind CSS, image, arboard, serde ve windows-rs (kendi lisanslarıyla, Hakkında sayfasında listelidir).

---

<details>
<summary><b>English</b></summary>

**Ekran Görüntüsü Yöneticisi** (Screenshot Manager) is a lightweight Tauri 2 tray app for macOS and Windows. A global shortcut freezes the screen; you select a region, window or full screen, annotate it (arrow, line, rectangle, highlighter, pen, text, blur, colors and thickness, undo/redo) and copy it to the clipboard or save it. It supports multiple monitors and Retina displays, keeps a small gallery of recent captures, and has an opt-in upload option that is off by default. On macOS it needs the Screen Recording permission. Get it from [Releases](https://github.com/tarusatolye/ekran-goruntusu-yoneticisi/releases/latest). MIT licensed.

</details>

<p align="center"><sub><a href="https://tarus.tr">tarus.tr</a> · <a href="mailto:bilgi@tarus.tr">bilgi@tarus.tr</a> · PAFTA 08 · EKRAN · ÇARŞAMBA, SAMSUN</sub></p>
