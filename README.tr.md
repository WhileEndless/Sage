# Sage

*[English](README.md) · [Türkçe](README.tr.md)*

Yerel LLM (Ollama / LM Studio) ile çalışan, vault'unuza araçlarla erişip
düzenleyebilen, RAG ile arama yapabilen, PDF/DOCX belgelerini okuyabilen ve
klasör bazlı izin yönetimine sahip bir Obsidian asistan eklentisi — hiçbir
veri makinenizden çıkmaz.

## Özellikler

- **Yerel LLM** — Ollama veya LM Studio üzerinde çalışan herhangi bir model
- **Reasoning desteği** — `<think>` blokları + `reasoning_content` (DeepSeek-R1, Qwen3, QwQ)
- **Düşünme bütçesi** — chat üzerinden hızlı seçim (Otomatik / Hızlı / Normal / Derin / Kapalı)
- **Araç kullanımı** — Notları okuma, yazma, taşıma, klasör ağacı, web fetch, hafıza
- **Belge okuma** — PDF ve DOCX dosyalarını metne çevirip okuma (sayfalı, sayfa-farkında); not içine gömülü PDF'lere doğrudan erişim
- **Pencereli okuma** — Uzun notları/belgeleri offset/limit ile parça parça okuma + dosya içinde metin bulma (`find_in_note`)
- **Vault checkpoint** — Her değişiklikten önce otomatik git commit (vault içinden geri dön)
- **RAG** — Vektör deposu + embedding tabanlı vault araması (klasör filtreli); Markdown, PDF, DOCX ve düz metin dosyalarını indeksler
- **İzin sistemi** — Klasör bazlı oku/yaz/sil onayları, git-style diff önizleme
- **Sohbet yönetimi** — Çoklu thread, otomatik isimlendirme, markdown export
- **Live markdown** — Streaming sırasında markdown anlık render
- **Inline öneri** — Editör içi ghost text tamamlama

## Gereksinimler

- **Obsidian** 1.4.0+
- **Node.js** 18+ (build için; son kullanıcı için gerekli değil)
- **LM Studio** veya **Ollama** — yerel olarak çalışan en az bir LLM

## Kurulum

### Yöntem 1 — Hazır paketten (en kolay)

1. [Releases sayfasından](https://github.com/WhileEndless/Sage/releases) en son `.zip` dosyasını indir
2. Zip'i aç → içindeki dosyaları vault'unun şu klasörüne kopyala:
   ```
   <vault>/.obsidian/plugins/sage/
   ```
3. Obsidian'ı aç → **Ayarlar → Üçüncü taraf eklentiler → "Sage"** → Etkinleştir

### Yöntem 2 — Kaynaktan derle (`make` ile)

```bash
git clone https://github.com/WhileEndless/Sage.git
cd Sage

# Ortam kontrolü (opsiyonel)
make doctor

# Bağımlılıkları kur + derle + vault'a kur
make install VAULT="$HOME/Documents/Obsidian Vault"
```

`VAULT` yolu `~/.obsidian-llm-vault` dosyasına kaydedilir — sonraki kurulumlarda sadece `make install` yeterli.

### Yöntem 3 — Manuel derleme

```bash
npm install
npm run build
# main.js, styles.css, manifest.json dosyalarını vault'a kopyala
```

## Makefile Komutları

| Komut | Açıklama |
|---|---|
| `make` | Bağımlılıkları kur + derle |
| `make install VAULT=...` | Eklentiyi vault'a kur (VAULT yolu kaydedilir) |
| `make reinstall` | Build atlayıp sadece kopyala (hızlı dev) |
| `make dev` | Canlı izleme modu (kaydedildikçe derle) |
| `make package` | Dağıtım için `release/` altında zip üret |
| `make clean` | `main.js`, `node_modules`, `release/` sil |
| `make doctor` | Ortam kontrolü (Node, npm, vault yolu) |
| `make help` | Tüm komutları listele |

## Yapılandırma

İlk açılışta **Ayarlar → Sage** sekmesinden:

1. **Backend seç** — Ollama (`http://localhost:11434`) veya LM Studio (`http://localhost:1234`)
2. **Bağlantıyı test et** — yeşil tik göründüğünde modeller otomatik dolar
3. **Sohbet modeli** ve **embedding modeli** seç
4. **Sistem promptu**, **sıcaklık**, **max token** gibi ayarları gerekirse düzenle

İzinler için **Ayarlar → İzin Tablosu** üzerinden klasör bazlı yetkiler tanımlanabilir; tanımsız klasörlerde her işlem onaya düşer.

## Kullanım

- **Sohbet paneli** — sol kenardaki bot ikonuna tıkla (`Ctrl+P → Sage`)
- **Düşünme bütçesi** — chat header'daki 🧠 butonu (5 hazır seviye)
- **Sohbet geçmişi** — başlık butonu → tüm thread'ler, yeniden adlandırma, silme, markdown export
- **Belge okuma** — bir PDF/DOCX aç ve asistandan oku/özetle iste; `read_note` / `get_active_note` ile sayfalar, `find_in_note` ile içinde metin bulur
- **Inline öneri** — herhangi bir notta `Ctrl+Space` (varsayılan kısayol)
- **Klasör navigasyonu** — "Bu klasörde en son güncellenen not?" tarzı sorular tek tool çağrısında yanıtlanır

## Geliştirici Notları

- TypeScript + esbuild
- Yapı: `src/api/` (provider'lar), `src/agent/` (tool executor + tool'lar), `src/rag/` (vektör deposu + belge çıkarımı), `src/ui/` (chat view)
- `src/agent/tools/` altına yeni `BaseTool` ekleyip `main.ts:registerTools()` listesine koy → otomatik yüklenir
- Belge çıkarımı `src/rag/document-extractor.ts` içinde (PDF için pdf.js, DOCX için mammoth); hem okuma araçları hem RAG indeksleyici kullanır
- Vault checkpoint: ilk mutasyon işleminde vault'ta `.git` başlatılır, her tool çalışmasından önce snapshot alınır (`git log` ile geri dönülebilir)

## Sorun Giderme

| Belirti | Çözüm |
|---|---|
| `make: command not found` | `xcode-select --install` (macOS) / `apt install build-essential` (Linux) |
| `npm: command not found` | https://nodejs.org/ üzerinden Node 18+ kur |
| Backend bağlantı yok | LM Studio Server / Ollama servisinin çalıştığını doğrula, URL ayarını kontrol et |
| Modeller listelenmiyor | LM Studio'da en az bir model yüklü olmalı; bağlantıyı test et + yenile |
| Düşünce göstergesi boş | Modelin reasoning desteklediğini (Qwen3, DeepSeek-R1, QwQ) doğrula |
| İzin penceresi açılmıyor | Status bar'daki turuncu nokta → bekleyen onay var; tıklayıp aç |

## Lisans

MIT — [LICENSE](LICENSE) dosyasına bak.
