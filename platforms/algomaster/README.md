# AlgoMaster integration

This folder contains the AlgoMaster-specific part of Code-push.

- `content/page-bridge.js` observes the page's Run/Submit request and response boundary.
- `content/algomaster.js` extracts accepted submissions and normalizes their metadata for the shared background service.
- The shared `shared/content/submission-workflow.js` module owns the review card, auto-push flow and serialized submission processing.
- `data/algomaster-curriculum-extraction.json` maps AlgoMaster problem slugs to the course curriculum.
- `tests/` contains tests for the AlgoMaster integration and its review-card lifecycle.

The shared background service handles GitHub authentication, destination selection, duplicate detection, atomic commits and local popup statistics. Keep future platform integrations in sibling folders under `platforms/`.
