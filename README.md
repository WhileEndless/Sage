# LLM Assistant for Obsidian

Yerel LLM (Ollama / LM Studio) ile çalışan, vault'unuza erişebilen,
RAG arama yapabilen ve düzenli izin yönetimine sahip bir Obsidian
asistan eklentisi.

## Özellikler

- **Yerel LLM** — Ollama veya LM Studio üzerinde çalışan herhangi bir model
- **Reasoning desteği** — `<think>` blokları + reasoning_content (DeepSeek-R1, Qwen3, QwQ)
- **Düşünme bütçesi** — chat üzerinden hızlı seçim (Otomatik / Hızlı / Normal / Derin / Kapalı)
- **Araç kullanımı** — Notları okuma, yazma, taşıma, klasör ağacı, web fetch, hafıza
- **Vault checkpoint** — Değişikliklerden önce otomatik git commit (vault'ta geri dön)
- **RAG** — Vector store + embedding tabanlı vault araması (klasör filtreli)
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

1. [Releases sayfasından](https://github.com/whileendless/obsidian-llm-assistant/releases) en son `.zip` dosyasını indir
2. Zip'i aç → içindeki dosyaları vault'unun şu klasörüne kopyala:
   ```
   <vault>/.obsidian/plugins/obsidian-llm-assistant/
   ```
3. Obsidian'ı aç → **Ayarlar → Üçüncü taraf eklentiler → "LLM Assistant"** → Etkinleştir

### Yöntem 2 — Kaynaktan derle (`make` ile)

```bash
git clone https://github.com/whileendless/obsidian-llm-assistant.git
cd obsidian-llm-assistant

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

İlk açılışta **Ayarlar → LLM Assistant** sekmesinden:

1. **Backend seç** — Ollama (`http://localhost:11434`) veya LM Studio (`http://localhost:1234`)
2. **Bağlantıyı test et** — yeşil tik göründüğünde modeller otomatik dolar
3. **Sohbet modeli** ve **embedding modeli** seç
4. **Sistem promptu**, **sıcaklık**, **max token** gibi ayarları gerekirse düzenle

İzinler için **Ayarlar → İzin Tablosu** üzerinden klasör bazlı yetkiler tanımlanabilir; tanımsız klasörlerde her işlem onaya düşer.

## Kullanım

- **Sohbet paneli** — sol kenardaki bot ikonuna tıkla (`Ctrl+P → LLM Assistant`)
- **Düşünme bütçesi** — chat header'daki 🧠 butonu (5 hazır seviye)
- **Sohbet geçmişi** — başlık butonu → tüm thread'ler, yeniden adlandırma, silme, markdown export
- **Inline öneri** — herhangi bir notta `Ctrl+Space` (varsayılan kısayol)
- **Klasör navigasyonu** — "Bu klasörde en son güncellenen not?" tarzı sorular tek tool çağrısında yanıtlanır

## Geliştirici Notları

- TypeScript + esbuild
- Yapı: `src/api/` (provider'lar), `src/agent/` (tool executor + tool'lar), `src/rag/` (vector store), `src/ui/` (chat view)
- `src/agent/tools/` altına yeni `BaseTool` ekleyip `main.ts:registerTools()` listesine koy → otomatik yüklenir
- Vault checkpoint: ilk mutasyon işleminde vault'ta `.git` başlatılır, her tool çalışmasından önce snapshot alınır (`git log` ile geri dönülebilir)

## Sorun Giderme

| Belirti | Çözüm |
|---|---|
| `make: command not found` | `xcode-select --install` (macOS) / `apt install build-essential` (Linux) |
| `npm: command not found` | https://nodejs.org/ üzerinden Node 18+ kur |
| Backend bağlantı yok | LM Studio Server / Ollama servisinin çalıştığını doğrula, URL ayarını kontrol et |
| Modeller listelenmiyor | LM Studio'da en az bir modeli yüklü olmalı; bağlantıyı test et + yenile |
| Düşünce göstergesi boş | Modelin reasoning desteklediğini (Qwen3, DeepSeek-R1, QwQ) doğrula |
| İzin penceresi açılmıyor | Status bar'daki turuncu nokta → bekleyen onay var; tıklayıp aç |

## Lisans

MIT
