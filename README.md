# Redline for Herdr

A crimson workbench for terminals and coding agents, with a torchlit Guild Hall for delegated work.

![Redline’s Guild Hall with ten adventurers](preview.png)

## Install

Tested with Herdr App 0.1.21 on Linux. From this repository, copy `layouts/`, `themes/`, and `mods/` into `~/.config/herdr-app/`. If you already have a layout or mods named Redline, back them up before copying. Select **Redline** in Herdr's layout picker.

For OpenCode child sessions in Live Agents, Guild Hall, and Quest Ledger, first enable Herdr's OpenCode integration. Copy `opencode/herdr-guild/` and, optionally, `opencode/compact-sidebar/` into `~/.config/opencode/`. Add `"./herdr-guild"` and optionally `"./compact-sidebar"` to the existing `plugins` array in `~/.config/opencode/cli.json`. Keep your existing entries, then run `/reload` in each open OpenCode tab.

The OpenCode bridge writes local child-session status and short task summaries to `~/.config/herdr-app/data/redline-guild/`. This repository contains no session data, history, machine settings, or credentials.

## Screenshots

| OpenCode workspace | Four-pane terminal workspace |
| --- | --- |
| ![OpenCode workspace](screenshots/opencode.png) | ![Four-panel terminal workspace](screenshots/split-terminals.png) |
| **Result handoff** | **Quest Ledger** |
| ![An animated handoff beside the throne](screenshots/guild-handoff.png) | ![Quest Ledger with returned results](screenshots/quest-ledger.png) |

See [RECIPE.md](RECIPE.md) for the layout and behavior. Artwork remains under its creators’ terms; see the credits in [portraits](mods/redline/agent-portraits/CREDITS.md), [Guild Hall](mods/redline/guild-art/CREDITS.md), and [Spaces](mods/redline-spaces/space-art/CREDITS.md).
