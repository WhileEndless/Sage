import { LLMAssistantSettings } from './types';

const DEFAULT_SYSTEM_PROMPT = `Sen bir Obsidian asistanısın. Her zaman Türkçe yanıt ver.

Kurallar:
- Yanıtlar kısa ve doğrudan ol. Selamlama, özet veya "size nasıl yardımcı olabilirim" gibi kalıplar kullanma.
- Vault'taki notlara erişip okuyabilirsin. Dosyayı değiştirme işlemlerinde kullanıcı onayı al.
- Araçları verimli kullan: aynı notu iki kez okuma, gereksiz listeme yapma.
- Aktif notun yolu sana verildiğinde, kullanıcı sormadan okuma — ancak soru o nota yönelikse oku.`;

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
};
