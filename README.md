# Kandil

**Kandil**, Android (Capacitor + Gradle) ve web üzerinde çalışan, çevrimdışı odaklı bir **EPUB ve PDF okuyucu** uygulamasıdır.

## Öne Çıkan Özellikler

* **EPUB & Çevrimdışı PDF Okuma:** Kitapları yerel olarak açma, sayfa/bölüm geçişi ve okuma ilerleme yüzdesi takibi.
* **Metin Seçimi, Altını Çizme ve Notlar:** Seçili metinlerin altını çizme/vurgulama, not ekleme, çizgiyi geri alma/kaldırma ve kayıtları **Alıntılar & Notlar** ekranında görüntüleme.
* **RSVP Hızlı Okuma:** Seçilen kelime veya ifadeden başlayarak gözü sağa sola kaydırmadan tek odak noktasında kelime akışı (WPM hız ayarı, duraklatma/devam etme ve tema uyumu).
* **Yer İmleri ve Kaldığın Yerden Devam:** Son okunan konumu otomatik koruma ve önemli sayfalara yer imi bırakma.
* **JSON Yedekleme ve Geri Yükleme:** Kütüphane verilerini, alıntıları ve notları `JSON` dosyası olarak dışa aktarma ve geri yükleme.
* **Telefon ve Tablet Uyumlu Arayüz:** Tek bir ana menü yapısı ile dikey/yatay ekranlarda uyumlu yerleşim ve tema seçenekleri.

## Proje Yapısı

* `index.html` — Ana uygulama iskeleti ve arayüz bileşenleri
* `css/` — Tema (`themes.css`) ve yerleşim (`app.css`) stilleri
* `js/` — Okuyucu mantığı, çevrimdışı PDF işleme, notlar/alıntılar, RSVP hızlı okuma ve `IndexedDB` depolama modülleri
* `.github/workflows/build-apk.yml` — Capacitor senkronizasyonu ve Gradle debug APK derleme iş akışı

## Kurulum ve Derleme

### GitHub Actions ile APK Alma
1. `.github/workflows/build-apk.yml` iş akışı `main` dalına yapılan push'larda çalışır ve debug APK üretir.
2. Başarılı koşu sonrasında **Actions** sekmesindeki ilgili çalıştırmadan `kandil-debug-apk` artefaktını indirip içindeki `.apk` dosyasını Android cihazına kurabilirsin.

### Yerel Geliştirme / Capacitor
```bash
npx cap sync android
cd android && ./gradlew assembleDebug
