# Obsidian LLM Assistant — Makefile
#
# Kullanım:
#   make            → Bağımlılıkları kur ve eklentiyi derle
#   make install    → Eklentiyi VAULT klasörüne kopyala
#                     (VAULT="/path/to/vault" zorunlu; ilk seferden sonra
#                      ~/.obsidian-llm-vault dosyasına kaydedilir)
#   make dev        → Kaynak değişikliklerini canlı izle (watch mode)
#   make package    → Dağıtım için zip arşivi oluştur (release/)
#   make clean      → Üretilmiş dosyaları sil
#   make help       → Bu mesaj
#
# Örnek:
#   make install VAULT="$HOME/Documents/Obsidian Vault"

SHELL := /bin/bash

PLUGIN_ID  := obsidian-llm-assistant
DIST_FILES := main.js manifest.json styles.css
VAULT_CONFIG := $(HOME)/.obsidian-llm-vault

ifdef VAULT
PLUGIN_DIR := $(VAULT)/.obsidian/plugins/$(PLUGIN_ID)
endif

VERSION := $(shell node -p "require('./manifest.json').version")

.PHONY: all help install dev build package clean reinstall doctor

all: build
	@echo ""
	@echo "✓ Build tamamlandı (sürüm $(VERSION))."
	@echo "  Eklentiyi vault'a kurmak için: make install VAULT=\"<vault yolu>\""

help:
	@awk 'BEGIN{FS=":.*##"; printf "\nKomutlar:\n"} /^[a-zA-Z_-]+:.*?##/ {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)
	@echo ""

node_modules: package.json package-lock.json ## npm bağımlılıklarını kur
	@echo "▸ npm install"
	@npm install
	@touch node_modules

build: node_modules ## Eklentiyi üretim modunda derle
	@echo "▸ Üretim derlemesi"
	@npm run build

dev: node_modules ## Canlı izleme modu (dosyalar kaydedildikçe derle)
	@echo "▸ İzleme modu — Ctrl+C ile çık"
	@npm run dev

install: build ## Eklentiyi VAULT klasörüne kopyala
	@if [ -z "$$VAULT" ] && [ -f "$(VAULT_CONFIG)" ]; then \
		VAULT=$$(cat "$(VAULT_CONFIG)"); \
	fi; \
	if [ -z "$$VAULT" ]; then \
		echo ""; \
		echo "✗ VAULT belirtilmedi."; \
		echo "  Kullanım: make install VAULT=\"<vault yolu>\""; \
		echo "  Örnek:    make install VAULT=\"$$HOME/Documents/Obsidian Vault\""; \
		exit 1; \
	fi; \
	if [ ! -d "$$VAULT/.obsidian" ]; then \
		echo "✗ \"$$VAULT\" geçerli bir Obsidian vault değil (.obsidian klasörü yok)."; \
		exit 1; \
	fi; \
	TARGET="$$VAULT/.obsidian/plugins/$(PLUGIN_ID)"; \
	mkdir -p "$$TARGET"; \
	cp $(DIST_FILES) "$$TARGET/"; \
	echo "$$VAULT" > "$(VAULT_CONFIG)"; \
	echo ""; \
	echo "✓ Kuruldu: $$TARGET"; \
	echo "  Obsidian → Ayarlar → Üçüncü taraf eklentileri → \"LLM Assistant\" → Etkinleştir"

reinstall: ## Build atlamadan sadece kopyala (hızlı dev kurulum)
	@if [ -z "$$VAULT" ] && [ -f "$(VAULT_CONFIG)" ]; then \
		VAULT=$$(cat "$(VAULT_CONFIG)"); \
	fi; \
	if [ -z "$$VAULT" ]; then \
		echo "✗ VAULT belirtilmedi. make install komutunu en az bir kez çalıştırın."; \
		exit 1; \
	fi; \
	cp $(DIST_FILES) "$$VAULT/.obsidian/plugins/$(PLUGIN_ID)/"; \
	echo "✓ Yeniden kuruldu: $$VAULT/.obsidian/plugins/$(PLUGIN_ID)"

package: build ## Dağıtılabilir zip arşivi üret (release/)
	@mkdir -p release
	@STAGE="release/$(PLUGIN_ID)-$(VERSION)"; \
	ZIP="$(PLUGIN_ID)-$(VERSION).zip"; \
	rm -rf "$$STAGE" "release/$$ZIP"; \
	mkdir -p "$$STAGE"; \
	cp $(DIST_FILES) "$$STAGE/"; \
	cp README.md "$$STAGE/" 2>/dev/null || true; \
	cp LICENSE "$$STAGE/" 2>/dev/null || true; \
	( cd release && zip -qr "$$ZIP" "$(PLUGIN_ID)-$(VERSION)" ); \
	rm -rf "$$STAGE"; \
	echo "✓ Paket: release/$$ZIP"

clean: ## Üretilmiş dosyaları sil
	@rm -rf main.js release node_modules
	@echo "✓ Temizlendi"

doctor: ## Ortamı kontrol et (Node sürümü, npm, vs.)
	@echo "▸ Ortam kontrolü"
	@printf "  Node:       "; node --version 2>/dev/null || echo "✗ kurulu değil (https://nodejs.org)"
	@printf "  npm:        "; npm --version 2>/dev/null || echo "✗ kurulu değil"
	@printf "  Plugin:     "; echo "$(PLUGIN_ID) v$(VERSION)"
	@if [ -f "$(VAULT_CONFIG)" ]; then \
		printf "  Vault yolu: "; cat "$(VAULT_CONFIG)"; \
	else \
		echo "  Vault yolu: (kayıtlı değil — make install ile ayarlayın)"; \
	fi
