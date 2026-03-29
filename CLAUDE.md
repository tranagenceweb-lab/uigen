# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run setup          # First-time setup: install deps, generate Prisma client, run migrations
npm run dev            # Start dev server with Turbopack at http://localhost:3000
npm run build          # Production build
npm run start          # Start production server
npm run lint           # Run Next.js linter
npm run test           # Run Vitest tests (jsdom environment, @testing-library/react)
npm run db:reset       # Reset database (destructive)
```

To run a single test file: `npx vitest path/to/test.ts`

## Environment

Copy `.env` and set `ANTHROPIC_API_KEY` to use the real Claude model. Without it, `MockLanguageModel` returns static Counter/Form/Card components.

```
ANTHROPIC_API_KEY=sk-ant-...
```

## Node Compatibility Shim

`node-compat.cjs` is required via `NODE_OPTIONS` in all scripts. It deletes `globalThis.localStorage` and `globalThis.sessionStorage` on the server to fix Node 25+ Web Storage API breakage during SSR. Do not remove it from the npm scripts.

## Architecture

UIGen is an AI-powered React component generator. Users describe components in a chat interface; Claude generates JSX files in a virtual file system that renders in a live preview iframe.

### Core Data Flow

1. User sends prompt → `POST /api/chat` streams a response via Vercel AI SDK
2. Claude calls `str_replace_editor` / `file_manager` tools → tool results update `FileSystemContext`
3. `PreviewFrame` picks up file changes → Babel transforms JSX → injects into sandboxed iframe with an ESM import map

### Key Systems

**Virtual File System** (`src/lib/file-system.ts`, `src/lib/contexts/file-system-context.tsx`)
In-memory only — no disk writes. `FileSystemContext` is the source of truth for all generated files and processes AI tool call results to mutate state.

**AI Tools** (`src/lib/tools/`)
Two tools exposed to Claude: `str_replace_editor` (view/create/edit files) and `file_manager` (rename/delete). Tool schemas defined here; tool execution handled in `FileSystemContext`.

**Preview Pipeline** (`src/components/preview/PreviewFrame.tsx`, `src/lib/transform/jsx-transformer.ts`)
Babel standalone runs in the browser to transform JSX. React is loaded via `esm.sh` import maps injected into the iframe `srcdoc`. Tailwind is loaded from `cdn.tailwindcss.com` inside the iframe — it is not PostCSS/build-time Tailwind. Any npm package imported in generated code is auto-resolved to `https://esm.sh/<package>` at runtime; no install needed.

**Chat** (`src/lib/contexts/chat-context.tsx`, `src/app/api/chat/route.ts`)
`ChatContext` wraps Vercel AI SDK's `useChat`. The API route uses `streamText()` with up to 40 steps, 10k max tokens, and a 120s timeout. Project state is persisted to SQLite after each response for authenticated users.

**Auth** (`src/lib/auth.ts`, `src/actions/index.ts`)
JWT sessions (7-day expiry) stored in httpOnly cookies. Server actions in `src/actions/` handle sign-up/sign-in/sign-out. Anonymous users are tracked via `src/lib/anon-work-tracker.ts` (sessionStorage — cleared on tab close).

**Mock Provider** (`src/lib/provider.ts`)
When `ANTHROPIC_API_KEY` is absent, a `MockLanguageModel` returns static Counter/Form/Card components using step-based tool calls (limited to 4 steps vs 40 for real model). Real model is Claude Haiku 4.5.

### Routing

- `/` — Home; anonymous users see the generator, authenticated users redirect to their first project
- `/[projectId]` — Protected project page (requires auth)
- `/api/chat` — Streaming POST endpoint

### Database

Prisma + SQLite (`prisma/dev.db`). Two models: `User` and `Project`. `Project.messages` and `Project.data` store JSON-serialized chat history and virtual file system respectively.

### Path Alias

`@/` maps to `./src/` (configured in `tsconfig.json`).

### Generation Prompt

`src/lib/prompts/generation.tsx` contains the system prompt. Claude is instructed to use `/App.jsx` as the entry point, use Tailwind for styling, and use `@/` aliases for local imports.

### UI Components

Shadcn/ui components live in `src/components/ui/`. Add new shadcn components with `npx shadcn@latest add <component>`.

### Non-Obvious Behaviors

- **`/api/chat` is unauthenticated** — project saving inside the route is gated by session, but the endpoint itself has no auth middleware.
- **FileSystemContext double-writes on file create** — `handleToolCall` calls `fileSystem.createFileWithParents()` directly and then also calls the `createFile` callback, which calls it again. This is intentional to ensure the UI refresh trigger fires.
- **Import map aliases** — `jsx-transformer.ts` registers each generated file under 5+ path variants (`/Foo.jsx`, `Foo.jsx`, `Foo`, `@/Foo`, `@/components/Foo`, etc.) to satisfy any import style Claude might emit.
- **CSS imports are stripped silently** — `jsx-transformer.ts` removes `import '*.css'` lines; styles don't load and no error is shown.
- **Entry point auto-detection is silent** — if `/App.jsx` doesn't exist, `PreviewFrame` picks the first `.jsx`/`.tsx` file found without notifying the user.
- **Next.js 15 async params** — dynamic route params must be awaited: `const { projectId } = await params`.
- **`VirtualFileSystem.serialize()` omits `children` Maps** — directories are reconstructed from path keys on deserialization; never rely on `children` being present in serialized data.
