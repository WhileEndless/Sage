# Sage

*[English](README.md) · [Türkçe](README.tr.md)*

A local-first AI assistant plugin for Obsidian. It runs on your own LLM
(Ollama / LM Studio), reads and edits your vault through tools, searches it
with RAG, reads PDF/DOCX documents, and respects a folder-based permission
system — nothing leaves your machine.

## Features

- **Local LLM** — any model running on Ollama or LM Studio
- **Reasoning support** — `<think>` blocks + `reasoning_content` (DeepSeek-R1, Qwen3, QwQ)
- **Thinking budget** — quick selector in chat (Auto / Fast / Normal / Deep / Off)
- **Tool use** — read/write/move notes, folder tree, web fetch, memory, and more
- **Document reading** — extract and read PDF and DOCX files (paginated, page-aware), plus direct access to PDFs embedded inside a note
- **Windowed reading** — page through long notes/documents with offset/limit, and locate text in a file with `find_in_note`
- **Vault checkpoint** — automatic git commit before each change (revert from inside the vault)
- **RAG** — vector store + embedding-based vault search (with folder scoping); indexes Markdown, PDF, DOCX and plain-text files
- **Permission system** — per-folder read/write/delete approvals with git-style diff preview
- **Chat management** — multiple threads, auto-naming, markdown export
- **Live markdown** — markdown rendered while streaming
- **Inline suggestion** — in-editor ghost-text completion

## Requirements

- **Obsidian** 1.4.0+
- **Node.js** 18+ (for building; not needed by end users)
- **LM Studio** or **Ollama** — at least one locally running LLM

## Installation

### Option 1 — From a release (easiest)

1. Download the latest `.zip` from the [Releases page](https://github.com/WhileEndless/Sage/releases)
2. Unzip it and copy the files into your vault at:
   ```
   <vault>/.obsidian/plugins/sage/
   ```
3. Open Obsidian → **Settings → Community plugins → "Sage"** → Enable

### Option 2 — Build from source (`make`)

```bash
git clone https://github.com/WhileEndless/Sage.git
cd Sage

# Environment check (optional)
make doctor

# Install dependencies + build + install into the vault
make install VAULT="$HOME/Documents/Obsidian Vault"
```

The `VAULT` path is saved to `~/.obsidian-llm-vault`, so later you can just run `make install`.

### Option 3 — Manual build

```bash
npm install
npm run build
# copy main.js, styles.css, manifest.json into your vault
```

## Makefile commands

| Command | Description |
|---|---|
| `make` | Install dependencies + build |
| `make install VAULT=...` | Install the plugin into the vault (path is remembered) |
| `make reinstall` | Skip the build and just copy (fast dev loop) |
| `make dev` | Watch mode (rebuild on save) |
| `make package` | Produce a distributable zip under `release/` |
| `make clean` | Remove `main.js`, `node_modules`, `release/` |
| `make doctor` | Environment check (Node, npm, vault path) |
| `make help` | List all commands |

## Configuration

On first launch, open **Settings → Sage**:

1. **Pick a backend** — Ollama (`http://localhost:11434`) or LM Studio (`http://localhost:1234`)
2. **Test the connection** — once the green check appears, models load automatically
3. **Choose a chat model** and an **embedding model**
4. Adjust **system prompt**, **temperature**, **max tokens**, etc. if needed

Permissions can be defined per folder under **Settings → Permission Table**; any
operation on an undefined folder falls back to an approval prompt.

## Usage

- **Chat panel** — click the bot icon in the left ribbon (`Ctrl+P → Sage`)
- **Thinking budget** — the 🧠 button in the chat header (5 presets)
- **Chat history** — header button → all threads, rename, delete, markdown export
- **Reading documents** — open a PDF/DOCX and ask the assistant to read/summarize it; it pages through with `read_note` / `get_active_note` and locates text with `find_in_note`
- **Inline suggestion** — `Ctrl+Space` in any note (default shortcut)
- **Folder navigation** — questions like "most recently updated note in this folder?" are answered in a single tool call

## Developer notes

- TypeScript + esbuild
- Layout: `src/api/` (providers), `src/agent/` (tool executor + tools), `src/rag/` (vector store + document extraction), `src/ui/` (chat view)
- Add a new `BaseTool` under `src/agent/tools/` and register it in `main.ts:registerTools()` → it loads automatically
- Document extraction lives in `src/rag/document-extractor.ts` (PDF via pdf.js, DOCX via mammoth), shared by the reading tools and the RAG indexer
- Vault checkpoint: a `.git` is initialized in the vault on the first mutating operation, and a snapshot is taken before each tool run (revert via `git log`)

## Troubleshooting

| Symptom | Fix |
|---|---|
| `make: command not found` | `xcode-select --install` (macOS) / `apt install build-essential` (Linux) |
| `npm: command not found` | Install Node 18+ from https://nodejs.org/ |
| No backend connection | Make sure the LM Studio Server / Ollama service is running; check the URL setting |
| Models not listed | Load at least one model in LM Studio; test the connection and refresh |
| Empty thinking indicator | Confirm the model supports reasoning (Qwen3, DeepSeek-R1, QwQ) |
| Permission dialog doesn't open | Orange dot in the status bar → a pending approval; click to open |

## License

MIT — see [LICENSE](LICENSE).
