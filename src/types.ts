export type LLMBackend = 'ollama' | 'lmstudio' | 'custom';
export type PermMode = 'auto' | 'ask-write' | 'ask-all' | 'read-only' | 'blocked';
export type MessageRole = 'user' | 'assistant' | 'system' | 'tool';
export type MemorySource = 'user-explicit' | 'inferred' | 'vault-analysis';
export type MemoryImportance = 'high' | 'medium' | 'low';
export type OperationType = 'read' | 'write' | 'delete';

export interface TextPart {
  type: 'text';
  text: string;
}

export interface ImagePart {
  type: 'image_url';
  image_url: { url: string };
}

export type ContentPart = TextPart | ImagePart;

export interface ToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string | ContentPart[];
  thinking?: string;
  thinkingMs?: number;
  toolCallId?: string;
  toolName?: string;
  toolArgs?: string;
  toolCalls?: ToolCall[];
  timestamp: number;
  isStreaming?: boolean;
}

export interface LLMModel {
  id: string;
  name: string;
  supportsVision: boolean;
  supportsTools: boolean;
}

export interface StreamCallbacks {
  onChunk: (text: string) => void;
  onToolCall?: (toolCall: { id: string; name: string; args: string }) => void;
  onDone: () => void;
  onError: (error: string) => void;
}

export interface VaultChunk {
  id: string;
  filePath: string;
  fileName: string;
  heading: string;
  headingPath: string[];
  content: string;
  embedding?: number[];
  mtime: number;
  tags: string[];
}

export interface FolderPermission {
  id: string;
  pattern: string;
  readMode: PermMode;
  writeMode: PermMode;
  deleteMode: PermMode;
  createdAt: number;
}

export interface SessionGrant {
  pattern: string;
  mode: PermMode;
  operation: OperationType;
}

export interface PendingOperation {
  id: string;
  toolName: string;
  targetPath: string;
  description: string;
  oldContent?: string;
  newContent?: string;
  isDangerous?: boolean;
  itemCount?: number;
}

export interface MemoryEntry {
  id: string;
  content: string;
  source: MemorySource;
  createdAt: number;
  importance: MemoryImportance;
  tags: string[];
}

export interface StyleProfile {
  avgSentenceLength: number;
  prefersBullets: boolean;
  headingDepth: number;
  commonTags: string[];
  writingHours: number[];
  turkishRatio: number;
  avgNoteLength: number;
  lastAnalyzed: number;
}

export interface ChatThread {
  id: string;
  name: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
  /** true: user manually renamed; auto-rename must NOT touch this thread */
  customName?: boolean;
  /** true: auto-rename already ran once; don't run again */
  autoRenamed?: boolean;
}

export interface PluginData {
  threads: ChatThread[];
  activeThreadId: string;
  memoryEntries: MemoryEntry[];
  styleProfile: StyleProfile | null;
  indexedMtimes: Record<string, number>;
}

export interface LLMAssistantSettings {
  backend: LLMBackend;
  ollamaUrl: string;
  lmstudioUrl: string;
  customUrl: string;
  chatModel: string;
  embeddingModel: string;
  embeddingBackend: 'same' | 'lmstudio' | 'ollama';
  embeddingUrl: string;
  temperature: number;
  maxTokens: number;
  topP: number;
  uiLanguage: 'auto' | 'tr' | 'en';
  llmLanguage: 'auto' | 'tr' | 'en';
  systemPrompt: string;
  ragEnabled: boolean;
  ragTopK: number;
  chunkSize: number;
  chunkOverlap: number;
  inlineSuggestEnabled: boolean;
  inlineSuggestShortcut: string;
  inlineSuggestAutoDelayMs: number;
  inlineSuggestLength: 'short' | 'medium' | 'long';
  maxHistoryMessages: number;
  folderPermissions: FolderPermission[];
  allowedUrlPatterns: string[];
  blockedUrlPatterns: string[];
  fetchMode: PermMode;
  maxFetchPerMinute: number;
  fetchTimeoutMs: number;
  adaptiveLearningEnabled: boolean;
  showThinking: boolean;
  thinkingBudget: number;
  skillsEnabled: boolean;
  skillsDirectory: string;
  mcpEnabled: boolean;
  mcpServers: Record<string, import('./mcp/types').McpServerConfig>;
  /** "server::tool" entries the user has disabled per-tool */
  mcpDisabledTools: string[]; // -1=kapalı, 0=otomatik, >0=token limiti
}
