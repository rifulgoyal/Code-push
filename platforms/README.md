# Platform integrations

Each supported coding platform has its own directory under `platforms/`.

A platform integration owns the code that understands that website:

- `content/`: the page bridge and content script for that platform.
- `data/`: platform-specific static data, when required.
- `tests/`: tests for page detection, payload validation and platform behavior.

The integration converts a platform submission into the normalized object consumed by the shared background service. It should include a `platform` name along with the problem identifier, language, source code and any available metadata.

The shared background service owns GitHub authentication, destination selection, duplicate detection, atomic commits, README generation and local statistics. The shared content workflow owns serialized analysis, the review card and auto-push behavior. It chooses the destination platform folder from the normalized `platform` value; platform code should not reimplement GitHub synchronization.

Current integrations: [AlgoMaster](./algomaster/) and [LeetCode](./leetcode/).
