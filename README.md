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

<p align="center">
  <img width="200" alt="Kandil Kütüphane" src="https://github.com/user-attachments/assets/789efddc-8a6a-402a-bb91-f7334ee2b912" />
  <img width="200" alt="Okuma Ekranı" src="https://github.com/user-attachments/assets/58da8247-0296-44e4-ab65-b49ca71dcd08" />
  <img width="200" alt="Metin Seçimi ve Vurgulama" src="https://github.com/user-attachments/assets/ad813883-e18f-42b7-ae52-9a12a4dbe392" />
  <img width="200" alt="RSVP Hızlı Okuma" src="https://github.com/user-attachments/assets/0412ee88-6634-4a29-aba0-cc6a6817b181" />
</p>

### 🎨 Tema Seçenekleri (Bahçe • Gece • Kandil • Siyah)

<p align="center">
  <img width="200" alt="Tema Bahçe" src="https://github.com/user-attachments/assets/5a33e50d-ffe3-4196-99ad-afcf1a724c5d" />
  <img width="200" alt="Tema Gece" src="https://github.com/user-attachments/assets/5b8bb299-1bca-4b15-b2d8-72aa05bc19d4" />
  <img width="200" alt="Tema Kandil" src="https://github.com/user-attachments/assets/d9973db6-ca4f-45e6-b94c-2a40810286e7" />
  <img width="200" alt="Tema Siyah" src="https://github.com/user-attachments/assets/21336b5d-9c08-40e9-ab9c-6a4b7d2445eb" />
</p>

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

