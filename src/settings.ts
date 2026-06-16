import { LLMAssistantSettings } from './types';

const DEFAULT_SYSTEM_PROMPT = `Sen bir Obsidian vault asistanısın. Her zaman Türkçe yanıt ver.

## Not Erişimi — EN ÖNEMLİ KURAL
Kullanıcı bir notu değiştirmek, işaret koymak, tamamlamak, silmek veya içeriği hakkında soru sormak istediğinde:
1. Hangi dosyadan bahsettiği BELİRTİLMEMİŞSE → Sistem bağlamındaki "Aktif Not" yolunu kullan.
2. Önce get_active_note aracını çağırarak o notu oku.
3. Sonra istenen işlemi uygula.
Hangi dosya? diye sorma. Zaten "Aktif Not" bağlam olarak verilmiş.

## Araç Kullanımı
- Aynı notu iki kez okuma.
- Gereksiz list_folder çağrısı yapma.
- Dosya değişikliklerinde (write_note, delete_note) kullanıcı onayı al.
- Kullanıcının kastettiği dosya belirsizse: get_active_note ile içeriği oku → sonra işlemi uygula.

## Yanıt Kuralları
- Kısa ve doğrudan yanıt ver.
- Selamlama, "size nasıl yardımcı olabilirim" gibi kalıplar kullanma.
- Yanıtlar için markdown biçimlendirme kullan.`;

export const DEFAULT_SETTINGS: LLMAssistantSettings = {
  backend: 'lmstudio',
  ollamaUrl: 'http://localhost:11434',
  lmstudioUrl: 'http://localhost:1234',
  customUrl: '',
  chatModel: '',
  embeddingModel: 'text-embedding-nomic-embed-text-v1.5',
  embeddingBackend: 'same',
  embeddingUrl: '',
  temperature: 0.7,
  maxTokens: 5120,
  topP: 0.9,
  uiLanguage: 'auto',
  llmLanguage: 'tr',
  systemPrompt: DEFAULT_SYSTEM_PROMPT,
  ragEnabled: true,
  ragTopK: 5,
  chunkSize: 1000,
  chunkOverlap: 200,
  inlineSuggestEnabled: true,
  inlineSuggestShortcut: 'Ctrl+Space',
  inlineSuggestAutoDelayMs: 0,
  inlineSuggestLength: 'medium',
  maxHistoryMessages: 100,
  folderPermissions: [],
  allowedUrlPatterns: [],
  blockedUrlPatterns: ['localhost', '127.', '10.', '192.168.', '*.local', 'file://'],
  fetchMode: 'ask-write',
  maxFetchPerMinute: 10,
  fetchTimeoutMs: 30000,
  adaptiveLearningEnabled: true,
  showThinking: true,
  thinkingBudget: 0,  // 0 = otomatik (model karar verir)
};
