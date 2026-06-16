import { App, PluginSettingTab, Setting, Notice } from 'obsidian';
import type LLMAssistantPlugin from '../main';
import { t } from '../i18n';
import type { PermMode } from '../types';

export class LLMSettingsTab extends PluginSettingTab {
  private plugin: LLMAssistantPlugin;

  constructor(app: App, plugin: LLMAssistantPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    this.renderBackendSection(containerEl);
    this.renderModelSection(containerEl);
    this.renderLanguageSection(containerEl);
    this.renderSystemPromptSection(containerEl);
    this.renderRagSection(containerEl);
    this.renderPermissionsSection(containerEl);
    this.renderHttpSection(containerEl);
    this.renderInlineSuggestSection(containerEl);
    this.renderHistorySection(containerEl);
    this.renderMemorySection(containerEl);
  }

  private renderBackendSection(el: HTMLElement): void {
    el.createEl('h2', { text: t('backendSettings') });

    new Setting(el)
      .setName(t('provider'))
      .addDropdown(d => d
        .addOption('ollama', 'Ollama')
        .addOption('lmstudio', 'LM Studio')
        .addOption('custom', 'Custom')
        .setValue(this.plugin.settings.backend)
        .onChange(async v => {
          this.plugin.settings.backend = v as 'ollama' | 'lmstudio' | 'custom';
          await this.plugin.saveSettings();
          this.display();
        }));

    if (this.plugin.settings.backend !== 'lmstudio') {
      new Setting(el)
        .setName(t('ollamaUrl'))
        .addText(t => t
          .setValue(this.plugin.settings.ollamaUrl)
          .onChange(async v => { this.plugin.settings.ollamaUrl = v; await this.plugin.saveSettings(); }));
    }

    if (this.plugin.settings.backend === 'lmstudio') {
      new Setting(el)
        .setName(t('lmstudioUrl'))
        .addText(t => t
          .setValue(this.plugin.settings.lmstudioUrl)
          .onChange(async v => { this.plugin.settings.lmstudioUrl = v; await this.plugin.saveSettings(); }));
    }

    if (this.plugin.settings.backend === 'custom') {
      new Setting(el)
        .setName(t('customUrl'))
        .addText(t => t
          .setValue(this.plugin.settings.customUrl)
          .onChange(async v => { this.plugin.settings.customUrl = v; await this.plugin.saveSettings(); }));
    }

    new Setting(el)
      .setName(t('testConnection'))
      .addButton(b => b.setButtonText(t('testConnection')).onClick(async () => {
        const ok = await this.plugin.detectBackend();
        b.setButtonText(ok ? t('connectionOk') : t('connectionFail'));
        setTimeout(() => b.setButtonText(t('testConnection')), 3000);
      }));
  }

  private renderModelSection(el: HTMLElement): void {
    el.createEl('h2', { text: t('modelSettings') });

    // --- Chat model ---
    const chatModels = this.plugin.availableModels.filter(m =>
      !m.id.toLowerCase().includes('embed')
    );
    const chatModelSetting = new Setting(el)
      .setName(t('chatModel'))
      .addDropdown(d => {
        d.addOption('', t('noModelSelected'));
        for (const m of chatModels) {
          d.addOption(m.id, m.name);
        }
        d.setValue(this.plugin.settings.chatModel);
        d.onChange(async v => { this.plugin.settings.chatModel = v; await this.plugin.saveSettings(); });
        return d;
      })
      .addButton(b => b.setButtonText('↺').setTooltip(t('refreshModels')).onClick(async () => {
        await this.plugin.refreshModels();
        this.display();
      }));
    if (chatModels.length === 0) {
      chatModelSetting.setDesc('Önce "Bağlantıyı Test Et" veya ↺ butonuna bas');
    }
    void chatModelSetting;

    // --- Embedding backend ---
    new Setting(el)
      .setName(t('embeddingBackend') || 'Embedding Kaynağı')
      .setDesc('Chat modeliyle aynı kaynağı kullanmak için "Aynı" seçin')
      .addDropdown(d => d
        .addOption('same', 'Aynı (Chat ile)')
        .addOption('lmstudio', 'LM Studio')
        .addOption('ollama', 'Ollama')
        .setValue(this.plugin.settings.embeddingBackend)
        .onChange(async v => {
          this.plugin.settings.embeddingBackend = v as 'same' | 'lmstudio' | 'ollama';
          await this.plugin.saveSettings();
          this.display();
        }));

    if (this.plugin.settings.embeddingBackend !== 'same') {
      new Setting(el)
        .setName('Embedding URL')
        .setDesc('Boş bırakırsanız yukarıdaki backend URL\'i kullanılır')
        .addText(tx => tx
          .setPlaceholder(
            this.plugin.settings.embeddingBackend === 'ollama'
              ? 'http://localhost:11434'
              : 'http://localhost:1234'
          )
          .setValue(this.plugin.settings.embeddingUrl)
          .onChange(async v => { this.plugin.settings.embeddingUrl = v; await this.plugin.saveSettings(); }));
    }

    // --- Embedding model ---
    const embedModels = this.plugin.availableEmbedModels;
    const embedSetting = new Setting(el)
      .setName(t('embeddingModel'))
      .setDesc('Embedding için kullanılacak model');

    if (embedModels.length > 0) {
      embedSetting.addDropdown(d => {
        for (const m of embedModels) {
          d.addOption(m.id, m.id);
        }
        // ensure saved value is in the list; if not, add it
        if (this.plugin.settings.embeddingModel && !embedModels.find(m => m.id === this.plugin.settings.embeddingModel)) {
          d.addOption(this.plugin.settings.embeddingModel, this.plugin.settings.embeddingModel);
        }
        d.setValue(this.plugin.settings.embeddingModel);
        d.onChange(async v => { this.plugin.settings.embeddingModel = v; await this.plugin.saveSettings(); });
        return d;
      });
    } else {
      embedSetting
        .setDesc('Embedding modeli (↺ ile listele veya elle gir)')
        .addText(tx => tx
          .setValue(this.plugin.settings.embeddingModel)
          .onChange(async v => { this.plugin.settings.embeddingModel = v; await this.plugin.saveSettings(); }));
    }

    embedSetting.addButton(b => b.setButtonText('↺').setTooltip('Embedding modellerini getir').onClick(async () => {
      await this.plugin.refreshEmbedModels();
      this.display();
    }));

    // --- Temperature ---
    let tempDisplay: HTMLSpanElement;
    const tempSetting = new Setting(el)
      .setName(t('temperature'))
      .addSlider(s => {
        s.setLimits(0, 2, 0.05)
          .setValue(this.plugin.settings.temperature)
          .onChange(async v => {
            this.plugin.settings.temperature = v;
            if (tempDisplay) tempDisplay.textContent = v.toFixed(2);
            await this.plugin.saveSettings();
          });
        return s;
      });
    tempDisplay = tempSetting.controlEl.createSpan({ text: this.plugin.settings.temperature.toFixed(2), cls: 'llm-setting-value' });

    // --- Max tokens ---
    new Setting(el)
      .setName(t('maxTokens'))
      .addText(tx => tx
        .setValue(String(this.plugin.settings.maxTokens))
        .onChange(async v => {
          const n = parseInt(v);
          if (!isNaN(n) && n > 0) { this.plugin.settings.maxTokens = n; await this.plugin.saveSettings(); }
        }));
  }

  private renderLanguageSection(el: HTMLElement): void {
    el.createEl('h2', { text: t('language') });

    new Setting(el)
      .setName(t('uiLanguage'))
      .addDropdown(d => d
        .addOption('auto', t('langAuto'))
        .addOption('tr', t('langTr'))
        .addOption('en', t('langEn'))
        .setValue(this.plugin.settings.uiLanguage)
        .onChange(async v => {
          this.plugin.settings.uiLanguage = v as 'auto' | 'tr' | 'en';
          await this.plugin.saveSettings();
        }));

    new Setting(el)
      .setName(t('llmLanguage'))
      .addDropdown(d => d
        .addOption('auto', t('langAuto'))
        .addOption('tr', t('langTr'))
        .addOption('en', t('langEn'))
        .setValue(this.plugin.settings.llmLanguage)
        .onChange(async v => {
          this.plugin.settings.llmLanguage = v as 'auto' | 'tr' | 'en';
          await this.plugin.saveSettings();
        }));
  }

  private renderSystemPromptSection(el: HTMLElement): void {
    el.createEl('h2', { text: t('systemPrompt') });
    new Setting(el)
      .setDesc(t('systemPromptDesc'))
      .addTextArea(ta => ta
        .setValue(this.plugin.settings.systemPrompt)
        .onChange(async v => { this.plugin.settings.systemPrompt = v; await this.plugin.saveSettings(); }))
      .settingEl.querySelector('textarea')?.setAttribute('rows', '6');
  }

  private renderRagSection(el: HTMLElement): void {
    el.createEl('h2', { text: t('ragSettings') });

    new Setting(el).setName(t('ragEnabled'))
      .addToggle(t => t.setValue(this.plugin.settings.ragEnabled)
        .onChange(async v => { this.plugin.settings.ragEnabled = v; await this.plugin.saveSettings(); }));

    new Setting(el).setName(t('topK'))
      .addSlider(s => s.setLimits(1, 20, 1).setValue(this.plugin.settings.ragTopK)
        .setDynamicTooltip()
        .onChange(async v => { this.plugin.settings.ragTopK = v; await this.plugin.saveSettings(); }));

    new Setting(el).setName(t('chunkSize'))
      .addText(t => t.setValue(String(this.plugin.settings.chunkSize))
        .onChange(async v => {
          const n = parseInt(v);
          if (!isNaN(n)) { this.plugin.settings.chunkSize = n; await this.plugin.saveSettings(); }
        }));

    new Setting(el).setName(t('chunkOverlap'))
      .addText(t => t.setValue(String(this.plugin.settings.chunkOverlap))
        .onChange(async v => {
          const n = parseInt(v);
          if (!isNaN(n)) { this.plugin.settings.chunkOverlap = n; await this.plugin.saveSettings(); }
        }));

    new Setting(el).setName(t('reindexAll'))
      .addButton(b => b.setButtonText(t('reindexAll')).onClick(async () => {
        await this.plugin.reindexVault(true);
        new Notice(t('success'));
      }));
  }

  private renderPermissionsSection(el: HTMLElement): void {
    el.createEl('h2', { text: t('permissionTable') });

    const perms = this.plugin.permissionStore.getAll();
    const table = el.createEl('table', { cls: 'llm-perm-table' });
    const thead = table.createEl('thead');
    const headerRow = thead.createEl('tr');
    [t('pattern'), t('readMode'), t('writeMode'), t('deleteMode'), ''].forEach(h => {
      headerRow.createEl('th', { text: h });
    });

    const tbody = table.createEl('tbody');
    for (const perm of perms) {
      const row = tbody.createEl('tr');
      row.createEl('td', { text: perm.pattern });
      row.createEl('td', { text: this.modeLabel(perm.readMode) });
      row.createEl('td', { text: this.modeLabel(perm.writeMode) });
      row.createEl('td', { text: this.modeLabel(perm.deleteMode) });
      const actions = row.createEl('td');
      const delBtn = actions.createEl('button', { text: t('removeRule'), cls: 'llm-btn-danger-sm' });
      delBtn.addEventListener('click', async () => {
        await this.plugin.permissionStore.remove(perm.id);
        this.display();
      });
    }

    new Setting(el).setName(t('addRule')).addButton(b => b.setButtonText('+').onClick(() => {
      this.showAddPermissionModal();
    }));
  }

  private renderHttpSection(el: HTMLElement): void {
    el.createEl('h2', { text: t('httpSettings') });

    new Setting(el).setName(t('fetchMode'))
      .addDropdown(d => d
        .addOption('auto', t('permAuto'))
        .addOption('ask-write', t('permAskWrite'))
        .addOption('blocked', t('permBlocked'))
        .setValue(this.plugin.settings.fetchMode)
        .onChange(async v => { this.plugin.settings.fetchMode = v as PermMode; await this.plugin.saveSettings(); }));

    new Setting(el).setName(t('maxFetchPerMin'))
      .addText(t => t.setValue(String(this.plugin.settings.maxFetchPerMinute))
        .onChange(async v => {
          const n = parseInt(v);
          if (!isNaN(n)) { this.plugin.settings.maxFetchPerMinute = n; await this.plugin.saveSettings(); }
        }));
  }

  private renderInlineSuggestSection(el: HTMLElement): void {
    el.createEl('h2', { text: t('inlineSuggest') });

    new Setting(el).setName(t('inlineSuggestEnabled'))
      .addToggle(t => t.setValue(this.plugin.settings.inlineSuggestEnabled)
        .onChange(async v => { this.plugin.settings.inlineSuggestEnabled = v; await this.plugin.saveSettings(); }));

    new Setting(el).setName(t('shortcut'))
      .addText(t => t.setValue(this.plugin.settings.inlineSuggestShortcut)
        .onChange(async v => { this.plugin.settings.inlineSuggestShortcut = v; await this.plugin.saveSettings(); }));

    new Setting(el).setName(t('suggestionLength'))
      .addDropdown(d => d
        .addOption('short', t('short'))
        .addOption('medium', t('medium'))
        .addOption('long', t('long'))
        .setValue(this.plugin.settings.inlineSuggestLength)
        .onChange(async v => {
          this.plugin.settings.inlineSuggestLength = v as 'short' | 'medium' | 'long';
          await this.plugin.saveSettings();
        }));
  }

  private renderHistorySection(el: HTMLElement): void {
    el.createEl('h2', { text: t('historySettings') });

    new Setting(el).setName(t('maxMessages'))
      .addText(t => t.setValue(String(this.plugin.settings.maxHistoryMessages))
        .onChange(async v => {
          const n = parseInt(v);
          if (!isNaN(n)) { this.plugin.settings.maxHistoryMessages = n; await this.plugin.saveSettings(); }
        }));

    new Setting(el).setName(t('clearHistory'))
      .addButton(b => b.setButtonText(t('clearHistory')).setWarning().onClick(async () => {
        if (confirm(t('confirmClearHistory'))) {
          this.plugin.conversationMemory.createThread();
          await this.plugin.savePluginData();
          new Notice(t('success'));
        }
      }));
  }

  private renderMemorySection(el: HTMLElement): void {
    el.createEl('h2', { text: t('memorySettings') });

    new Setting(el).setName(t('adaptiveLearning'))
      .addToggle(t => t.setValue(this.plugin.settings.adaptiveLearningEnabled)
        .onChange(async v => { this.plugin.settings.adaptiveLearningEnabled = v; await this.plugin.saveSettings(); }));

    const entries = this.plugin.userMemory.getAll();
    el.createEl('h3', { text: `${t('memoryEntries') || 'Hafıza Girdileri'} (${entries.length})` });
    if (entries.length === 0) {
      el.createEl('p', {
        text: 'Henüz kaydedilmiş bilgi yok. Chat\'te "Bunu hatırla: ..." diyerek bilgi ekleyebilirsin.',
        cls: 'llm-setting-hint',
      });
    } else {
      for (const entry of entries.slice(0, 20)) {
        new Setting(el)
          .setName(entry.content.slice(0, 80))
          .setDesc(`[${entry.importance}] ${entry.source} • ${new Date(entry.createdAt).toLocaleDateString('tr-TR')}`)
          .addButton(b => b.setButtonText(t('forget')).onClick(async () => {
            await this.plugin.userMemory.remove(entry.id);
            this.display();
          }));
      }
      if (entries.length > 20) {
        el.createEl('p', { text: `... ve ${entries.length - 20} girdi daha`, cls: 'llm-setting-hint' });
      }
    }

    new Setting(el).setName(t('clearMemory'))
      .addButton(b => b.setButtonText(t('clearMemory')).setWarning().onClick(async () => {
        if (confirm(t('confirmClearMemory'))) {
          await this.plugin.userMemory.clear();
          this.display();
        }
      }));

    const profile = this.plugin.styleProfileAnalyzer.getProfile();
    el.createEl('h3', { text: t('styleProfile') });
    if (profile) {
      el.createEl('p', { text: `${t('prefersBullets') || 'Bullet tercih'}: ${profile.prefersBullets ? 'Evet' : 'Hayır'}` });
      el.createEl('p', { text: `Ort. cümle: ${profile.avgSentenceLength.toFixed(1)} kelime` });
      el.createEl('p', { text: `Son analiz: ${new Date(profile.lastAnalyzed).toLocaleDateString('tr-TR')}` });
    } else {
      el.createEl('p', { text: t('noProfile') });
    }

    new Setting(el).setName(t('reanalyzeVault'))
      .addButton(b => b.setButtonText(t('reanalyzeVault')).onClick(async () => {
        await this.plugin.styleProfileAnalyzer.analyzeVault(this.app);
        await this.plugin.savePluginData();
        new Notice(t('success'));
        this.display();
      }));
  }

  private modeLabel(mode: PermMode): string {
    const map: Record<PermMode, string> = {
      auto: t('permAuto'),
      'ask-write': t('permAskWrite'),
      'ask-all': t('permAskAll'),
      'read-only': t('permReadOnly'),
      blocked: t('permBlocked'),
    };
    return map[mode] ?? mode;
  }

  private showAddPermissionModal(): void {
    const pattern = prompt('Klasör kalıbı (örn. Projects/**)');
    if (!pattern) return;
    this.plugin.permissionStore.add({
      pattern,
      readMode: 'auto',
      writeMode: 'ask-write',
      deleteMode: 'ask-all',
    }).then(() => this.display());
  }
}
