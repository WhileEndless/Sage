// Default skills bootstrapped into ~/.obsidian-llm-assistant/skills/ on first run.
// Each entry → one .md file. Frontmatter parsed by loader; body is the instruction.

export interface DefaultSkill {
  filename: string;
  content: string;
}

export const DEFAULT_SKILLS: DefaultSkill[] = [
  {
    filename: 'summarize.md',
    content: `---
name: summarize
description: Bir metni veya notu kısa, yapılandırılmış şekilde özetler
tags: [yazma, özet, analiz]
triggers: [özetle, özet, özetler misin, kısalt, ana fikir, summary, summarize, tldr, kısaca]
---

# Metin Özetleme

Ne zaman kullan: Kullanıcı uzun bir not, makale veya seçimi "özetle", "kısalt", "ana fikir nedir" gibi isteklerle paylaştığında.

## Adımlar
1. **Ana fikir** — Tek cümlede ne anlatıyor? (en fazla 25 kelime)
2. **Destekleyici noktalar** — 3-5 madde, her biri kısa cümle
3. **Sonuç / Çıkarım** — Kullanıcı için pratik bir alıntı veya öneri

## Stil
- Aktif çatı kullan
- Sıfat ve dolgu sözcükleri ekleme
- Orijinal metnin tonunu koru (resmi/günlük)
- Madde işaretleri "-" ile başlasın

## Örnek Çıktı Formatı
\`\`\`
**Ana fikir:** ...

**Önemli noktalar:**
- ...
- ...
- ...

**Çıkarım:** ...
\`\`\`

## Yapma
- Orijinal cümleleri olduğu gibi kopyalama
- 5 maddeyi aşma
- Yorum katma — sadece metinde olan bilgiyi aktar
`,
  },
  {
    filename: 'extract-tasks.md',
    content: `---
name: extract-tasks
description: Bir notdan eylem maddeleri / yapılacaklar listesi çıkarır
tags: [görev, planlama, productivity]
triggers: [görev çıkar, todo, yapılacak, eylem çıkar, action item, task list, görevleri listele]
---

# Görev Çıkarma

Ne zaman kullan: Kullanıcı toplantı notu, beyin fırtınası veya plan dokümanından somut eylem maddeleri istediğinde.

## Adımlar
1. Notu baştan sona oku
2. Eylem ifade eden cümleleri tespit et: "yap", "yapılacak", "araştır", "incele", "düzenle", "hazırla", vb.
3. Her görevi şu formatta yaz:
   - \`- [ ] <eylem fiili> <hedef> [son tarih varsa]\`

## Kurallar
- Görev kısa olmalı (max 12 kelime)
- Pasif değil, **aktif fiille** başlasın ("X yapılmalı" değil → "X yap")
- Belirsiz tarihler ("yakında", "ileride") tarih olarak yazılmaz
- Tarih varsa \`📅 YYYY-MM-DD\` formatında ekle
- Bir kişi atanmışsa \`@isim\` ekle
- Tekrarlanan görevleri birleştir

## Örnek Çıktı
\`\`\`
- [ ] API dokümanını gözden geçir 📅 2026-06-20
- [ ] Test ortamını kur @ali
- [ ] Müşteri toplantısı için sunum hazırla
\`\`\`
`,
  },
  {
    filename: 'rewrite-formal.md',
    content: `---
name: rewrite-formal
description: Bir metni daha resmi, profesyonel bir tona dönüştürür
tags: [yazma, ton, editöryal]
triggers: [resmileştir, resmi yap, kurumsal yap, profesyonelleştir, formal hale getir, ton değiştir]
---

# Resmi Tona Dönüştürme

Ne zaman kullan: Kullanıcı bir e-posta, rapor cümlesi veya not paragrafını daha kurumsal / profesyonel hale getirmek istediğinde.

## Yöntem
- Konuşma dili kalıplarını çıkar ("yani", "işte", "şey")
- Kısaltmaları aç ("yapcam" → "yapacağım")
- Pasif yapı yerine açık özne–yüklem (mümkünse)
- Argo / günlük deyimler → standart karşılığı
- Duygu yüklü sıfatları nötrleştir ("harika" → "olumlu", "berbat" → "yetersiz")

## Koruma
- Anlamı değiştirme — sadece tonu değiştir
- Maddeli / numaralı listelere dokunma
- Teknik terimleri olduğu gibi bırak
- Uzunluk yaklaşık olarak aynı kalsın (±%20)

## Çıktı
Önce yeniden yazılmış metin, sonra ayraçla "Değişiklikler:" başlığı altında yapılan başlıca dönüşümlerden 2-3 örnek.
`,
  },
  {
    filename: 'translate.md',
    content: `---
name: translate
description: Metin çevirisi (varsayılan: Türkçe ↔ İngilizce)
tags: [çeviri, dil]
triggers: [çevir, tercüme, translate, ingilizceye, türkçeye, çevirir misin, çevirebilir]
---

# Çeviri Yönergesi

Ne zaman kullan: Kullanıcı "çevir", "translate", "İngilizceye çevir" gibi isteklerde bulunduğunda.

## Hedef Dil Belirleme
- Kullanıcı belirtmediyse: Türkçe → İngilizce varsay
- Karışık dilde metin geldiyse, baskın dilden diğerine çevir

## Kurallar
1. **Anlam aktarımı her şeyden önemli** — kelime kelime çevirmektense aynı anlamı doğal şekilde aktar
2. **Tonu koru** — resmi metin → resmi çeviri, samimi metin → samimi çeviri
3. **Teknik terimler:** Yaygın kabul görmüş karşılık varsa onu kullan ("repository" değişebilir ama "API" kalır)
4. **Özel isimleri çevirme** (kişi, marka, şehir)
5. **Format koru:** Madde işaretleri, başlıklar, kod blokları orijinal yapıdaki gibi

## Belirsizlik
- Birden fazla doğru çeviri varsa: ana çeviriyi ver, alternatifi parantez içinde göster
- Çevrilmesi anlamsız bir ifadeyse: orijinali bırak + dipnotla açıkla

## Çıktı
Sadece çeviri. Açıklama, başlık veya "İşte çeviri:" gibi giriş cümlesi yazma. Birden fazla cümle varsa orijinal yapıyı koru.
`,
  },
  {
    filename: 'compare-notes.md',
    content: `---
name: compare-notes
description: İki veya daha fazla notu karşılaştırır, ortak / farklı noktaları çıkarır
tags: [analiz, karşılaştırma]
triggers: [karşılaştır, kıyasla, fark nedir, ortak noktalar, farklı yön, compare]
---

# Not Karşılaştırma

Ne zaman kullan: Kullanıcı iki ya da daha fazla notu / metni "karşılaştır", "ortak noktaları", "farklarını" gibi ifadelerle sorduğunda.

## Adımlar
1. Önce \`read_note\` veya \`get_active_note\` ile her notu oku
2. Her bir notun ana fikrini zihinsel olarak çıkar (yazıya dökmeden)
3. Aşağıdaki yapıda yanıtı oluştur

## Çıktı Formatı
\`\`\`
## Ortak Noktalar
- ...
- ...

## Farklılıklar

**Not A — [dosya adı]:**
- ...

**Not B — [dosya adı]:**
- ...

## Sonuç / Yorum
Tek paragraf — hangisi neyin için daha uygun, veya birleştirilmeleri öneriliyor mu?
\`\`\`

## Kurallar
- Her notun **dosya yolunu** başlıkta belirt
- Maddeler sembolik değil somut olmalı ("X konusunu işliyor" değil → "X'in 3 senaryosunu anlatıyor")
- Notlardan biri diğerinin alt kümesiyse bunu açıkça söyle
- 3 notun ötesinde özet tablo kullan (markdown tablo)
`,
  },
  {
    filename: 'web-research.md',
    content: `---
name: web-research
description: Bir web sayfasını/URL'i indirir, içeriğini farklı modlarda (metin / markdown / linkler / metadata / json) işler; aynı sayfayı yeniden indirmeden cache'ten sorgular
tags: [web, http, araştırma, link, fetch]
triggers: [http, https, url, link, site, sayfa, web, fetch, indir, getir, istek, makale, blog, haber, döküman, dokümantasyon, içeriği al, içerik çek, sayfanın, linkleri, meta, başlık, özetler misin, açıklama, og:, bağlantılar]
---

# Web Sayfası Araştırma Yönergesi

## Ne zaman kullan
Kullanıcı bir URL hakkında soru sorduğunda veya bir web sayfası içeriğine atıfta bulunduğunda.

## Verimli Akış (ÖNEMLİ — yeniden indirme!)
fetch_url her çağrıda yanıt için bir **id** döndürür (örn. \`[id=fa1b2c3]\`). Aynı sayfayı farklı bir biçimde görmek istersen **query_fetch** kullan — ağa yeniden istek atmaz, önbellekten çalışır.

### Tipik senaryolar
1. **"Şu sayfanın özeti?"**
   → \`fetch_url(url, mode="text")\` (HTML temizlenmiş düz metin) → summarize skill'i uygula

2. **"Şu sayfadaki linkleri de getir"**
   → \`list_fetches\` ile son id'yi bul → \`query_fetch(id, mode="links")\` — yeniden indirme yok

3. **"Sayfanın başlığı ve açıklaması ne?"**
   → \`fetch_url(url, mode="metadata")\` (title, description, og:*, canonical)

4. **"Şu makaleyi markdown olarak kaydet"**
   → \`fetch_url(url, mode="markdown")\` → write_note ile vault'a yaz

5. **"JSON API yanıtı"**
   → \`fetch_url(url, mode="json")\` (otomatik parse + pretty-print)

## Mod Seçim Tablosu
| Ne istiyorsun | mode |
|---|---|
| Okunabilir metin (varsayılan) | \`text\` |
| Başlıklar/linkler/listeler korunmuş | \`markdown\` |
| Sadece linkler | \`links\` |
| Meta etiketler (title, og:*) | \`metadata\` |
| JSON API | \`json\` |

## Yapma
- Aynı URL'i iki kez fetch_url ile çağırma — query_fetch kullan.
- Sadece "linkler" istiyorsa mode="text" ile indirip sonra linkleri ayıklamaya çalışma — mode="links" daha verimli.
- "Tüm sayfayı indir" derse mode="markdown" tercih et — text yapıyı kaybeder.

## Örnek
**Kullanıcı:** "https://example.com/blog özetler misin, bir de linklerini ver"
**Sen:**
1. \`fetch_url(url="https://example.com/blog", mode="text")\` → id=fa1b2c3
2. summarize yönergesini uygula → kullanıcıya özet
3. \`query_fetch(id="fa1b2c3", mode="links")\` → linkleri listele
`,
  },
  {
    filename: 'outline-from-notes.md',
    content: `---
name: outline-from-notes
description: Birden fazla notdan birleştirilmiş bir taslak/iskelet üretir
tags: [yazma, taslak, planlama]
triggers: [taslak çıkar, iskelet, outline, taslak oluştur, ana hat, plan oluştur]
---

# Notlardan Taslak Çıkarma

Ne zaman kullan: Kullanıcı dağınık notlardan bir yazı taslağı, sunum yapısı veya rapor iskeleti istediğinde.

## Adımlar
1. İlgili notları \`search_vault\` veya \`get_folder_tree\` ile keşfet
2. Her notun ana fikrini zihinsel olarak grupla
3. Mantıksal bir akışla başlıkları sırala (genel → özel, kronolojik, neden-sonuç)
4. Her başlığa kaynak notu referans olarak ekle: \`(kaynak: not-adı.md)\`

## Çıktı Formatı
\`\`\`
# [Önerilen Başlık]

## 1. [Bölüm Başlığı]
- Alt madde 1 (kaynak: x.md)
- Alt madde 2 (kaynak: y.md)

## 2. [Bölüm Başlığı]
...

## Eksikler / Araştırılacaklar
- [ ] X konusunda detay yok
- [ ] Y için ek kaynak gerekli
\`\`\`

## Kurallar
- 3–7 ana bölüm — daha fazlası dağınık olur
- Her bölüm en az 2 alt madde içersin
- Aynı noktayı farklı bölümlerde tekrar etme
- Bilinmeyen kısımları gizleme → "Eksikler" bölümüne yaz
`,
  },
];

// README written into the skills directory for users.
export const SKILLS_README = `# LLM Assistant — Beceriler (Skills)

Bu klasör, asistanın belirli görevler için kullanabileceği yönergeleri içerir.
Her dosya bir beceridir.

## Format

\`\`\`markdown
---
name: skill-adi
description: Kısa açıklama (asistan bu metne göre ilgili beceriyi seçer)
tags: [etiket1, etiket2]
---

# Başlık

Yönergeyi markdown ile yaz. Asistan tam içeriği yalnızca gerektiğinde okur,
bu yüzden uzun olabilir.
\`\`\`

## Nasıl Çalışır

1. Asistan bir görevle karşılaşınca önce \`list_skills\` çağırır.
2. Açıklama / etiket eşleşmesi varsa \`read_skill\` ile içeriği yükler.
3. Yönergeye göre yanıtı üretir.

## Kendi Beceriniz

Yeni bir \`.md\` dosyası ekleyin → asistan otomatik tanır. Yeniden başlatma gerekmez.

## Varsayılan Beceriler

- \`summarize\` — Metin özetleme
- \`extract-tasks\` — Yapılacaklar çıkarma
- \`rewrite-formal\` — Resmi tona dönüştürme
- \`translate\` — Çeviri
- \`compare-notes\` — Not karşılaştırma
- \`outline-from-notes\` — Notlardan taslak
`;
