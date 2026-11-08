<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Product direction

Read `PRODUCT_SCOPE.md` before planning or changing product features. The current priority is ConnectedMind's own AI chat experience, persistent conversations, and application-owned memory, with OpenRouter providing inference. Memory capture means creating memories from the user's messages inside this app. Other providers' saved-memory integrations are optional future work only when requested and supported by the provider. Preserve the existing explicit permission boundaries for sharing between ConnectedMind accounts.
