# Railcode

An original desktop coding agent inspired by the Codex layout. Ollama and model weights run exclusively on Railway. The Windows app keeps project files on your computer and runs tools locally. Relevant file contents, command output, and prompts are sent to your hosted model.

## Included

- Windows Electron desktop app and matching browser chat interface.
- Project folder selection, task history, model connection settings, file listing and reading, reviewed file writes, and reviewed shell commands.
- A multi-step Ollama tool-calling loop, cancellation between tool steps, and a 30-step limit.
- Model manager: list installed models, install Ollama names or public Hugging Face GGUF repositories, search Hugging Face, track downloads, and select the active model.
- A model dropdown directly in the chat composer lists every installed model. Switching takes effect on the next message.
- Hugging Face Hub Python SDK, `hf` CLI, and Xet download support installed in the Railway container; cache persisted at `/data/huggingface`. Public GGUFs download through the SDK and import into Ollama under an `hf-` model name. Other model formats, split GGUFs, and gated repositories are not automatically supported. Import temporarily needs enough disk for both the downloaded file and Ollama's copy.
- HTTPS gateway with bearer authentication. Ollama listens only on the container loopback interface.
- Docker and Railway deployment configuration. Models persist on a volume mounted at `/data`.

## Railway

Connect this repository's `main` branch to a Railway service. Add a volume at `/data`. Set `ACCESS_KEY` to a random secret of at least 24 characters. Set `MODEL=qwen3:4b` (default); the first boot downloads the model. Generate an HTTPS domain using port 8080. The gateway is healthy while model download is in progress; inference is ready after the download completes in the logs. CPU inference may be slow. Railway resource usage is paid, even though model inference has no token-based API charge.

## Desktop development

Install Node.js 24, then run `npm ci` and `npm start`. Build the Windows portable executable with `npm run dist`. No local Ollama installation is required. In Settings, enter the Railway URL, access key, and installed model name. Open a project and start a task. Secrets are encrypted using Electron safeStorage on Windows. Chats are stored locally in the application's user-data directory.

Shell commands run with your account's permissions after explicit approval; they are not sandboxed. File tools reject paths outside the selected project and protected `.git` and `.env` paths. Review all proposed edits and commands. Use version control to recover changes. Stop cancels model requests and pending approvals; an already-approved command can continue until its 60-second timeout.

## Current scope

This is an initial independent implementation, not OpenAI's app or a full feature-equivalent replacement. Computer/browser automation, MCP plugins, worktrees, scheduling, rich diff editing, automatic updates, and cross-device task sync are not yet implemented. Model capability depends on the selected Ollama model. The web interface supports chat only; local file tools require the desktop client. Access keys in the web interface are kept only in memory.

## Checks

`npm test` verifies project boundary enforcement, declined and approved writes, and command approval. The gateway can be integration-tested against a mock Ollama server without installing Ollama locally.

Reference: https://github.com/ilysenko/codex-desktop-linux — a distribution of OpenAI's app, used only as conceptual inspiration. No upstream app payload is included.
