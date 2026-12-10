// Teknolojinin Bilinçli Kullanımı – Soru-Cevap
// Tek dosyalık Windows uygulaması: Python, Ollama ya da internet gerektirmez.
// Arayüz yerleşik WebView2 penceresinde açılır; WebView2 yoksa varsayılan tarayıcıya düşer.
package main

import (
	"embed"
	"encoding/json"
	"flag"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sync/atomic"
	"syscall"
	"time"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
)

//go:embed web
var webFS embed.FS

const appTitle = "Teknolojinin Bilinçli Kullanımı · Soru-Cevap"

var lastPing atomic.Int64

func exeDir() string {
	p, err := os.Executable()
	if err != nil {
		return "."
	}
	return filepath.Dir(p)
}

func startServer() (string, error) {
	sub, _ := fs.Sub(webFS, "web")
	files := http.FileServer(http.FS(sub))
	mux := http.NewServeMux()

	// İsteğe bağlı: exe ile aynı klasörde "bilgi_bankasi.json" varsa onu kullan (yeniden derlemeden içerik güncelleme).
	override := filepath.Join(exeDir(), "bilgi_bankasi.json")
	mux.HandleFunc("/kb.json", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		if b, err := os.ReadFile(override); err == nil && json.Valid(b) {
			w.Write(b)
			return
		}
		b, _ := webFS.ReadFile("web/kb.json")
		w.Write(b)
	})
	mux.HandleFunc("/ping", func(w http.ResponseWriter, r *http.Request) {
		lastPing.Store(time.Now().Unix())
		w.WriteHeader(204)
	})
	mux.Handle("/", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		files.ServeHTTP(w, r)
	}))

	// Sabit port: tercihler (yazı boyutu, tema, en iyi skor) oturumlar arasında korunur.
	ln, err := net.Listen("tcp", "127.0.0.1:47821")
	if err != nil {
		ln, err = net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			return "", err
		}
	}
	go http.Serve(ln, mux)
	return "http://" + ln.Addr().String() + "/", nil
}

func openBrowser(url string) {
	cmd := exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	_ = cmd.Start()
}

func messageBox(title, text string) {
	user32 := syscall.NewLazyDLL("user32.dll")
	mb := user32.NewProc("MessageBoxW")
	t, _ := syscall.UTF16PtrFromString(title)
	m, _ := syscall.UTF16PtrFromString(text)
	mb.Call(0, uintptr(unsafe.Pointer(m)), uintptr(unsafe.Pointer(t)), 0x40)
}

func main() {
	browser := flag.Bool("tarayici", false, "Uygulamayı varsayılan web tarayıcısında aç")
	flag.Parse()

	url, err := startServer()
	if err != nil {
		messageBox(appTitle, "Uygulama başlatılamadı: "+err.Error())
		return
	}

	if !*browser {
		dataDir := filepath.Join(os.Getenv("LOCALAPPDATA"), "BilincliKullanimQA")
		_ = os.MkdirAll(dataDir, 0o755)
		w := webview2.NewWithOptions(webview2.WebViewOptions{
			Debug:     false,
			AutoFocus: true,
			DataPath:  dataDir,
			WindowOptions: webview2.WindowOptions{
				Title:  appTitle,
				Width:  1280,
				Height: 820,
				IconId: 2, // rsrc: 1 = manifest, 2 = simge grubu
				Center: true,
			},
		})
		if w != nil {
			defer w.Destroy()
			w.SetSize(960, 620, webview2.HintMin)
			w.Navigate(url)
			w.Run()
			return
		}
	}

	// Yedek yol: WebView2 bulunamazsa varsayılan tarayıcıda aç.
	lastPing.Store(time.Now().Unix())
	openBrowser(url)
	// Sekme kapandıktan bir süre sonra kendini kapat.
	for {
		time.Sleep(5 * time.Second)
		if time.Now().Unix()-lastPing.Load() > 45 {
			return
		}
	}
}
