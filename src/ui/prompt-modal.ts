import { App, Modal, Setting } from 'obsidian';

/** Basit input modalı — window.prompt yerine kullanılır (Electron'da bazen takılır). */
export class PromptModal extends Modal {
  private value: string;
  private resolved = false;

  constructor(
    app: App,
    private title: string,
    initial: string,
    private onSubmit: (value: string | null) => void,
  ) {
    super(app);
    this.value = initial;
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl('h3', { text: this.title });

    const setting = new Setting(contentEl);
    let inputEl!: HTMLInputElement;
    setting.addText(text => {
      inputEl = text.inputEl;
      text.setValue(this.value).onChange(v => { this.value = v; });
      text.inputEl.style.width = '100%';
    });

    setting.controlEl.style.width = '100%';
    inputEl.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); this.submit(); }
      if (e.key === 'Escape') { e.preventDefault(); this.cancel(); }
    });

    const btnRow = contentEl.createDiv({ cls: 'modal-button-container' });
    const submitBtn = btnRow.createEl('button', { text: 'Kaydet', cls: 'mod-cta' });
    submitBtn.addEventListener('click', () => this.submit());
    const cancelBtn = btnRow.createEl('button', { text: 'İptal' });
    cancelBtn.addEventListener('click', () => this.cancel());

    setTimeout(() => { inputEl.focus(); inputEl.select(); }, 0);
  }

  private submit(): void {
    if (this.resolved) return;
    this.resolved = true;
    const v = this.value.trim();
    this.close();
    this.onSubmit(v || null);
  }

  private cancel(): void {
    if (this.resolved) return;
    this.resolved = true;
    this.close();
    this.onSubmit(null);
  }

  onClose(): void {
    if (!this.resolved) {
      this.resolved = true;
      this.onSubmit(null);
    }
    this.contentEl.empty();
  }
}
