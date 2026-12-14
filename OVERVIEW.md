Handoff adds a pill above the composer that forks the session you are in into a new visible session, with the earlier conversation already written into the new prompt.

It does not summarize. It carries the user and assistant text in order, so a constraint mentioned once, a pasted error, or the reason an approach was rejected still reaches the next agent. Tool calls and file diffs are left behind because their output ages fastest and makes a transcript hard to read.

## What carries over

The new session keeps the provider, model, thinking level and permission mode of the source session. If the source session was itself started by a handoff, its previous card is dropped whole rather than stacked.

## Requirements

Paseo 0.20.2 or newer. Nothing to configure, no account, and no network access beyond the local daemon.

## Limits

A card keeps at most 40 pages of 200 entries, so an unusually long session carries its newest part and says so in the card. Tool call output is never carried. One handoff runs at a time per plugin instance, and the pill only appears in sessions that have a composer.
