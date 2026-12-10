# Teknolojinin Bilinçli Kullanımı – Soru-Cevap

“Teknolojinin Bilinçli Kullanımı – Dijital Çağda Ebeveyn Olmak” sunumu (Hazırlayan: Maral ANADOL) için hazırlanmış, **internet, Python ya da yapay zekâ modeli gerektirmeyen** tek dosyalık Windows soru-cevap uygulaması.

- Sorulara ortalama **1 ms’nin altında** cevap verir (yerel arama motoru).
- 103 soru-cevap, 39 soruluk bilgi yarışması.
- Yaş algılama, yazım hatası düzeltme, önceki cevaba dayalı devam soruları, kişiye özel (isim/yaş) cevaplar.

## Klasör yapısı

```
app/
  main.go                  Windows uygulaması (WebView2 penceresi + yerel sunucu)
  go.mod, go.sum           Go bağımlılıkları
  rsrc_windows_amd64.syso  Exe simgesi ve manifest (derlemeye otomatik dahil edilir)
  icon.ico, app.manifest   Simge ve manifest kaynakları
  web/
    index.html             Arayüz
    engine.js              Soru-cevap arama motoru
    kb.json                Bilgi bankası (soru-cevaplar ve yarışma soruları)
tools/
  test.js                  Regresyon testleri (node tools/test.js)
docs/
  BENIOKU.txt              Kullanıcı kılavuzu
  YeniSlaytlar_12-13.pptx  Sunuma eklenen iki slayt
build.bat                  Windows’ta derleme
build.sh                   Linux/macOS’ta Windows exe derleme
```

## Başka bir bilgisayarda çalıştırma

1. **Go’yu kurun:** https://go.dev/dl/ (1.24 veya üstü).
2. Depoyu indirin: `git clone <depo-adresi>` ya da GitHub’da **Code → Download ZIP**.
3. Windows’ta **build.bat** dosyasına çift tıklayın (Linux/macOS’ta `./build.sh`).
4. Oluşan **BilincliKullanim_SoruCevap.exe** dosyasını çalıştırın.

Uygulama Windows 10/11’de hazır gelen Microsoft Edge WebView2 ile kendi penceresinde açılır; WebView2 yoksa varsayılan tarayıcıda açılır.

## Arayüzü derlemeden denemek

```
cd app/web
python -m http.server 8765
```
Tarayıcıda `http://127.0.0.1:8765/index.html` adresini açın.

## İçeriği güncellemek

- Bilgi bankası `app/web/kb.json` dosyasındadır: `qa` bölümünde soru (`q`), alternatif sorular (`alt`), anahtar kelimeler (`kw`), cevap (`a`); `quiz` bölümünde yarışma soruları.
- Değişiklikten sonra `node tools/test.js` ile testleri çalıştırıp yeniden derleyin.
- Derlemeden güncellemek için: `kb.json` dosyasını exe ile aynı klasöre `bilgi_bankasi.json` adıyla koyun.

## Not

`go.mod` içindeki `replace golang.org/x/sys => github.com/golang/sys` satırı, kısıtlı ağlarda derlemeyi kolaylaştırmak için eklenmiştir; normal internet bağlantısında da sorunsuz çalışır.
