# 🕯️ Kandil

**Kandil**, Android (Capacitor + Gradle) ve web üzerinde çalışan, çevrimdışı odaklı bir **EPUB ve PDF okuyucu** uygulamasıdır.

## ✨ Öne Çıkan Özellikler

* **EPUB & Çevrimdışı PDF Okuma:** Kitapları yerel olarak açma, sayfa/bölüm geçişi ve okuma ilerleme yüzdesi takibi.
* **Metin Seçimi, Altını Çizme ve Notlar:** Seçili metinlerin altını çizme/vurgulama, not ekleme, çizgiyi geri alma/kaldırma ve kayıtları **Alıntılar & Notlar** ekranında görüntüleme.
* **RSVP Hızlı Okuma:** Seçilen kelime veya ifadeden başlayarak gözü sağa sola kaydırmadan tek odak noktasında kelime akışı (WPM hız ayarı, duraklatma/devam etme ve tema uyumu).
* **4 Farklı Okuma Teması:** Göz yormayan **Kandil**, **Bahçe**, **Gece** ve **Siyah** tema seçenekleri.
* **Yer İmleri ve Kaldığın Yerden Devam:** Son okunan konumu otomatik koruma ve önemli sayfalara yer imi bırakma.
* **JSON Yedekleme ve Geri Yükleme:** Kütüphane verilerini, alıntıları ve notları `JSON` dosyası olarak dışa aktarma ve geri yükleme.
* **Telefon ve Tablet Uyumlu Arayüz:** Tek bir ana menü yapısı ile dikey/yatay ekranlarda uyumlu yerleşim.

## 📱 Ekran Görüntüleri

![Kandil Kütüphane](Screenshot_2026-12-13-04-28-30-801_com.kandil.reader.jpg)
![Okuma Ekranı](Screenshot_2026-12-13-04-28-48-586_com.kandil.reader.jpg)
![Metin Seçimi ve Vurgulama](Screenshot_2026-12-13-04-28-54-708_com.kandil.reader.jpg)
![RSVP Hızlı Okuma](Screenshot_2026-12-13-04-29-02-089_com.kandil.reader.jpg)

### 🎨 Tema Seçenekleri (Bahçe • Gece • Kandil • Siyah)

![Tema Bahçe](Screenshot_2026-12-13-04-28-07-656_com.kandil.reader.jpg)
![Tema Gece](Screenshot_2026-12-13-04-28-16-627_com.kandil.reader.jpg)
![Tema Kandil](Screenshot_2026-12-13-04-28-12-192_com.kandil.reader.jpg)
![Tema Siyah](Screenshot_2026-12-13-04-28-21-245_com.kandil.reader.jpg)

## 📥 İndirme ve Kurulum (Kullanıcılar İçin)

1. Sağ menüdeki **[Releases](../../releases)** bölümüne gidin.
2. En son sürümün altındaki **`.apk`** dosyasını cihazınıza indirin.
3. İndirilen dosyaya dokunarak kurulumu tamamlayın.

## 🛠️ Proje Yapısı

* `index.html` — Ana uygulama iskeleti ve arayüz bileşenleri
* `css/` — Tema (`themes.css`) ve yerleşim (`app.css`) stilleri
* `js/` — Okuyucu mantığı, çevrimdışı PDF işleme, notlar/alıntılar, RSVP hızlı okuma ve `IndexedDB` depolama modülleri
* `.github/workflows/build-apk.yml` — Capacitor senkronizasyonu ve Gradle debug APK derleme iş akışı

## ⚙️ Derleme (Geliştiriciler İçin)

### GitHub Actions ile APK Alma
1. `.github/workflows/build-apk.yml` iş akışı `main` dalına yapılan push'larda çalışır ve debug APK üretir.
2. Başarılı koşu sonrasında **Actions** sekmesindeki ilgili çalıştırmadan `kandil-debug-apk` artefaktını indirip içindeki `.apk` dosyasını Android cihazına kurabilirsin.

### Yerel Geliştirme / Capacitor
```bash
npx cap sync android
cd android && ./gradlew assembleDebug
```
