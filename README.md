# Handoff

English | [中文](README.zh-CN.md)

A Paseo plugin that forks the session you're in into a **new visible session** with the whole conversation already in the box.

Summaries lose the thing you needed — the constraint you mentioned once, the error you pasted, the reason you rejected the first approach. Handoff carries the transcript instead, so the next agent starts where the last one stopped, not where a summary said it stopped.

## What it does

- One click in the composer creates a new session from the current one.
- Inherits **provider, model, thinking level and permission mode**.
- Pre-fills the full user/assistant transcript as editable input.
- Drops the previous handoff card, so handoffs don't stack up like a game of telephone.

## Why not just summarize

A summary is a lossy re-encoding by a model that doesn't know what you'll need next. For short sessions a summary is fine. For the sessions where you actually need to hand off — long, messy, half-failed — the transcript is the only artifact that still contains the original constraints.

The card is deliberately boring: user and assistant text in order, nothing else. Tool calls are dropped, because their outputs are the part that goes stale first and the part that makes a transcript unreadable.

## Install

Requires Paseo `>= 0.20.2` (desktop app; the `paseo` CLI is bundled with it).

```sh
paseo plugin install https://github.com/fly8848/paseo-handoff
```

Then restart Paseo and enable **Handoff** in the composer.

From a local checkout, `paseo plugin install <path-to-this-directory>` works the same way.

## Usage

1. Open any session with history you care about.
2. Click the **Handoff** pill in the composer.
3. A new session opens with the transcript pre-filled and the same model settings.
4. Edit the last message if you want to change direction, then send.

## What carries over

| Carried | Not carried |
|---|---|
| Provider, model, thinking level, permission mode | Tool call outputs and file diffs |
| Full user/assistant transcript | The previous handoff card |
| — | Session-scoped state held by the extension |

## How it's built

A client-side Paseo plugin. `paseo-plugin.json` declares it, `index.client.tsx` registers the composer pill, `client/card.ts` builds the card. No server component, no network calls.

```
paseo-plugin.json   plugin manifest (id, requirements, zh-CN copy)
index.client.tsx    composer pill: refresh, fetch timeline, create session
client/card.ts      pure functions: paginate the timeline, render the card
tests/              node:test coverage for client/card.ts
```

`client/card.ts` has no React and no Paseo imports, so it is tested offline. Node 20 or newer, then install dependencies once:

```sh
npm ci          # devDependencies: TypeScript, React types
npm test        # compiles card.ts, then 8 tests
npm run typecheck
```

## Limits

- The card is capped at 40 pages × 200 entries. A longer session keeps its newest part and says so in the card.
- Tool calls are not carried. If the next agent needs a file the previous one wrote, it will re-read it.
- One handoff at a time per plugin instance.

## Compatibility

Paseo `>= 0.20.2`, tested at `0.20.2`. Other versions may work; the manifest requirement is the only guard.

## License

MIT
