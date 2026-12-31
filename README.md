<div align="center">
  <h1>
    <img src="https://github.com/rifulgoyal/Hosting-links/blob/main/63ad629e-2a1e-40ca-a791-f44f49facd9a.png" alt="Code-push Logo" align="absmiddle" />
    Code-push
  </h1>
  <h3>Version 1.8.0· Chrome Manifest V3</h3>
</div>




Code-push detects accepted coding-platform submissions and organizes their solutions in a GitHub repository. It filters duplicate implementations and supports multiple named approaches per problem.

## Extension Download 📥⬇️
[![GitHub release](https://shields.io/github/v/release/rifulgoyal/Code-push)](https://github.com/rifulgoyal/Code-push/releases)

📦 **Direct Download:** [Code-push-v1.8.0.zip](https://github.com/rifulgoyal/Code-push/releases/download/v1.8.0/Code-push-v1.8.0.zip)



## Platform support

| Platform | Status |
|---|---|
| AlgoMaster | Supported |

Platform integrations live under `platforms/<platform-id>/`. Each platform owns its page bridge, content integration, platform data and integration tests. Shared GitHub synchronization, storage, popup UI, AST tooling and duplicate detection stay outside platform folders.

AlgoMaster problems retain the existing **Main Topic → Subtopic → Problem** layout in the destination repository.

## Repository layout

```text
Code-push/
├── analysis/                 # Shared fingerprints and approach detection
├── background/               # GitHub API, persistence and submission sync
├── platforms/
│   └── algomaster/
│       ├── content/          # AlgoMaster page bridge and content integration
│       ├── data/             # Static AlgoMaster curriculum mapping
│       └── tests/            # AlgoMaster-specific tests
├── popup/                    # Shared extension popup
├── icons/
├── scripts/                  # Shared build scripts
├── tests/                    # Shared/core tests
├── .github/workflows/
├── manifest.json
└── package.json
```

## Development setup

Requirements: Node.js and Chrome.

```bash
npm install
npm run build
```

The build bundles the pinned Python AST parser into `vendor/python-ast.mjs`. The generated file is ignored by Git.

To load the extension, open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select this repository's root folder.

## Tests

```bash
node tests/test-approach-detector.js
node tests/test-background-stats.js
node tests/test-github-auth.js
node tests/test-background-sync.js
node tests/test-platform-routing.js
node tests/test-python-fingerprints.js
node platforms/algomaster/tests/test-curriculum-parser.js
node platforms/algomaster/tests/test-review-card-timer.js
node platforms/algomaster/tests/test-submission-classification.js
node platforms/algomaster/tests/test-submission-queue.js
node tests/test-release-metadata.js
``

## GitHub authentication

Code-push supports GitHub OAuth Device Flow and fine-grained Personal Access Tokens (PATs). OAuth is the preferred option when the publisher has configured the shared Code-push OAuth Client ID.

### OAuth Device Flow

The extension publisher registers one GitHub OAuth App with **Enable Device Flow** switched on, then places its public Client ID in `auth-config.js` before publishing a release. The Client ID is public; do not put a Client Secret in the extension.

Once configured, users click **Continue with GitHub**. Code-push requests a one-time device code, copies it to the clipboard when permitted, opens GitHub's device verification page, and waits for approval. Users paste the code and approve access. Keep the Code-push authorization tab open until it confirms the connection.

A source/unpacked build with a blank `auth-config.js` value retains the manual Client ID field as a developer fallback. GitHub Device Flow still requires an OAuth App Client ID; automatic copying does not remove that protocol requirement.

### Create a fine-grained Personal Access Token

1. Open [GitHub fine-grained tokens](https://github.com/settings/personal-access-tokens/new), or go to **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Enter a token name such as `Code-push`, choose an expiry date, and set the resource owner to your GitHub account.
3. Under **Repository access**, select **Only select repositories** and choose every destination repository Code-push should access. Choose **All repositories** if you plan to create repositories from Code-push or use repositories you add later.
4. Under **Repository permissions**, set **Contents** to **Read and write**. Keep **Metadata** at **Read-only** (GitHub normally selects it automatically). These permissions allow Code-push to list repositories and write solution files.
5. Also under **Repository permissions**, set **Repository creation** to **Write** only if you want to use Code-push's **Create New** repository option. Skip this permission when you will use existing repositories only.
6. Select **Generate token**, copy it, and paste it into the **Personal Access Token** field. GitHub only displays the generated token once.

Treat a PAT like a password. The token is saved in Chrome extension local storage and its access is limited by the repositories and permissions you selected.

## Submission destination

The extension can connect to GitHub and select an existing repository or create a new one. `coding-solutions` is the suggested default destination, not a source-code dependency. Submitted solutions keep the destination repository's existing platform/problem folder structure.

## Scope

- The current integration monitors accepted AlgoMaster DSA submissions.
- Only accepted submissions are synchronized.
- Code-push does not submit code to the coding platform.
- GitHub credentials remain in Chrome extension local storage.

## License

MIT. See [LICENSE](./LICENSE).
