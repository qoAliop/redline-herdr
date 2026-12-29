# Redline

Redline puts a crimson masthead above a terminal workspace and a pixel-art sidebar. Open the Guild Hall from Live Agents to watch helpers carry work and results between desks.

![Redline's Guild Hall with ten adventurers](preview.png)

## What you see

- A 60px masthead with an angular badge, a serif Herdr wordmark, draggable tabs, and Field Notes on the right. OpenCode tab labels use two words at most; hover for the full title.
- A 230px sidebar over dark crimson clouds. Spaces use 32px building markers. Live Agents uses 32px faces, angular cards, and status chips. A collapsed parent shows a working count or a red `!` beside its arrow.
- The active tab takes the remaining width. Terminal panes have 31px headers, thin borders, and a red focus rim. The Files and Changes buttons toggle a 300px side panel.
- Guild Hall uses ten desks per page, 16×16 animated characters, and a throne for the parent. Workspace-style room pills sit between the Hall title and the Quest Ledger button.

## How it behaves

- Hover over a terminal pane to focus it. Drag a masthead tab to preview the new order and release over the bar to save it.
- Each parent gets a separate Guild room with its own helpers. Room pills show a working count, a red `!` for blockers, and a brief torch glow on returned work. Click a character to inspect it. OpenCode child navigation waits for the bridge to confirm it opened the exact session.
- Working characters show activity; blockers show a red marker. Task and result handoffs play a short walking animation in the visible room. Idle characters stay at their desks. Quest Ledger filters active, attention-needed, and returned tasks; clearing history keeps active work and later results.

## Built from

- `layouts/redline.json`, `themes/redline.json`, and the SVG background define the frame and palette.
- `mods/redline` renders the masthead, terminal headers, Live Agents, Guild Hall, and Quest Ledger using `gpui-kit`, `gpui-base`, and Herdr's live pane, agent, and terminal APIs.
- `mods/redline-spaces` and `mods/redline-tabs` are adapted from the shipped `sheet-side` and `sheet-tabs` mods. Bundled Herdr mods supply the terminal menus, icons, Files, and Changes.
- `opencode/herdr-guild` is a local TUI plugin. It publishes one status snapshot per local Herdr terminal and handles child-session navigation requests. `opencode/compact-sidebar` is optional.

## Watch out

- Install the theme as well as the layout and mods. The OpenCode plugin is separate from Herdr's mod loader; see the README for setup.
- The OpenCode bridge only reads child sessions for a local terminal running the plugin. This build uses Gabriela Tot portraits for all agents; some screenshots show CraftPix portraits from the original setup.

## Done when

- Redline renders the masthead, Spaces, Live Agents, and split terminals without mod errors.
- Tabs move with the pointer while held, and moving the pointer into a terminal gives it keyboard focus.
- Delegating work from two OpenCode parents places their children in separate rooms, and returned work appears in the Quest Ledger.
