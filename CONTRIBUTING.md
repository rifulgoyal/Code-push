# Contributing to Code-push

Thanks for helping improve the Chrome extension.

## Development setup

1. Fork or clone [Code-push](https://github.com/rifulgoyal/Code-push).
2. Install dependencies with `npm install`.
3. Build the bundled Python AST parser with `npm run build`.
4. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**.
5. Select the repository root and use **Reload** after editing.

## Project structure

Shared extension behavior belongs in the root-level `background/`, `analysis/`, `popup/` and `scripts/` folders.

Platform-specific page bridges, content integrations, static data and integration tests belong under `platforms/<platform-id>/`. Keep platform adapters responsible for producing the normalized submission object consumed by the shared background service.

## Before opening a pull request

Run the Node.js tests listed in the repository README and ensure the parser build succeeds.

For AlgoMaster curriculum changes, use the checked-in static file at `platforms/algomaster/data/algomaster-curriculum-extraction.json`. Do not infer missing topics from unrelated page text.

Keep changes focused, preserve the GitHub destination's existing solution folder format, and update documentation when user-facing behavior changes.

## Contributors Name :
1. Vivek Koundal
