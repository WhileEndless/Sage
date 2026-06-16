import type { LLMAssistantSettings } from '../types';
import { LLMProvider } from './base';
import { OllamaProvider } from './ollama';
import { LMStudioProvider } from './lmstudio';

export class BackendDetector {
  static async detect(settings: LLMAssistantSettings): Promise<LLMProvider | null> {
    // Build candidate list: preferred backend first, then fallbacks
    const candidates: LLMProvider[] = [];

    if (settings.backend === 'lmstudio') {
      candidates.push(new LMStudioProvider(settings.lmstudioUrl));
      candidates.push(new OllamaProvider(settings.ollamaUrl));
    } else if (settings.backend === 'custom') {
      candidates.push(new OllamaProvider(settings.customUrl || settings.ollamaUrl));
      candidates.push(new LMStudioProvider(settings.lmstudioUrl));
    } else {
      // 'ollama' or unset — try Ollama first, then LM Studio
      candidates.push(new OllamaProvider(settings.ollamaUrl));
      candidates.push(new LMStudioProvider(settings.lmstudioUrl));
    }

    for (const provider of candidates) {
      const ok = await provider.checkConnection();
      if (ok) return provider;
    }
    return null;
  }

  static createProvider(settings: LLMAssistantSettings): LLMProvider {
    switch (settings.backend) {
      case 'lmstudio':
        return new LMStudioProvider(settings.lmstudioUrl);
      case 'custom':
        return new OllamaProvider(settings.customUrl || settings.ollamaUrl);
      default:
        return new OllamaProvider(settings.ollamaUrl);
    }
  }
}
