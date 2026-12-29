import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  agents, appHome, checking, notify, panes, readTextFile, run, setShared, settings,
  shared, spaces, terminals, theme, window, writeTextFile,
} from "herdr";
import { QuestLedger, guildQuests, rememberQuests } from "./quest-ledger.js";
import { guildLabel } from "./guild-identity.js";

const assets = "mods/redline/guild-art";
const snapshotKey = "redline.guild.openCode";
const selectionKey = "redline.guild.selection";
const openingSessions = new Map();
const openReplyTimeout = 6500;
const roles = ["alchemist", "scout", "archer", "smith", "knight", "herald"];
const hallWidth = 416;
const hallHeight = 224;
const seats = [80, 193].flatMap(y => [52, 130, 208, 286, 364].map(x => [x, y]));
const throneSeat = 2;
const resultGlowMs = 2400;
const labels = {
  working: "Working", blocked: "Needs you", done: "Returned", idle: "Idle",
  failed: "Failed", interrupted: "Interrupted",
};

// Guild Hall and Quest Ledger identity: one of the 16x16 fantasy characters.
function roleFor(actor) {
  const title = `${actor.app ?? ""} ${actor.name}`.toLowerCase();
  if (/opencode/.test(title) && !actor.parent) return "mage";
  if (/explor|scout/.test(title)) return "scout";
  if (/review|verif/.test(title)) return "knight";
  if (/build|engineer/.test(title)) return "smith";
  const seed = [...actor.id].reduce((hash, letter) => Math.imul(hash, 31) + letter.codePointAt(0), 0);
  return roles[Math.abs(seed % roles.length)];
}

export function guildPortrait(actor, size) {
  return image(`${assets}/${roleFor(actor)}-face.png`).size(size).flex_none();
}

export function watchGuild(cx) {
  if (checking()) return null;
  let reading = false;
  let previous;
  const refresh = (cx) => {
    if (reading || window()?.visible === false) return;
    reading = true;
    const leads = agents().filter(a =>
      (a.app === "opencode" || a.program?.key === "opencode") && /^t[0-9a-z]+$/.test(a.address)
    );
    cx.spawn(async () => {
      try {
        const snapshots = await Promise.all(leads.map(async ({ address }) => {
          try {
            const path = `${appHome()}/data/redline-guild/${address}.json`;
            const data = JSON.parse(await readTextFile(path));
            if (Date.now() - data.written < 15_000 && data.root && Array.isArray(data.children)) {
              return [address, { root: data.root, children: data.children }];
            }
          } catch {
            // OpenCode may not be open in this terminal yet.
          }
          return null;
        }));
        const valid = snapshots.filter(Boolean);
        rememberQuests(valid, leads);
        const now = Date.now();
        const next = Object.fromEntries(valid.map(([address, snapshot]) => [address, {
          root: snapshot.root,
          children: snapshot.children.filter(child =>
            child.status === "working" || child.status === "blocked" || now - child.updated < 120_000),
        }]));
        const serialized = JSON.stringify(next);
        if (serialized !== previous) {
          previous = serialized;
          setShared(snapshotKey, next);
        }
      } finally {
        reading = false;
      }
    });
  };
  refresh(cx);
  return cx.timer.every(1000, refresh);
}

export function guildParty() {
  const roster = new Map();
  const core = terminals();
  const coreByID = new Map(core.map(term => [term.address, term]));
  for (const agent of agents()) {
    roster.set(agent.address, {
      id: agent.address, address: agent.address, parent: coreByID.get(agent.address)?.parent,
      name: agent.pane_name || agent.program?.name || agent.app || "Agent",
      app: agent.app, space: agent.space_name, status: agent.status, focused: agent.focused,
      tabName: agent.tab_name, tabIndex: agent.tab_index,
      created: agent.since,
    });
  }
  for (const term of core) {
    if (!term.parent || roster.has(term.address) || term.state !== "live") continue;
    roster.set(term.address, {
      id: term.address, address: term.address, parent: term.parent,
      name: term.name || term.program?.name || term.address,
      status: term.status || "working", nativeHelper: true,
    });
  }
  for (const [address, snapshot] of Object.entries(shared(snapshotKey) ?? {})) {
    if (!roster.has(address)) continue;
    for (const child of snapshot.children) {
      roster.set(`${address}/${child.id}`, {
        ...child, id: `${address}/${child.id}`, session: child.id, owner: address, root: snapshot.root,
        parent: child.parent === snapshot.root ? address : `${address}/${child.parent}`,
      });
    }
  }
  const children = new Map();
  for (const actor of roster.values()) {
    if (!roster.has(actor.parent)) continue;
    if (!children.has(actor.parent)) children.set(actor.parent, []);
    children.get(actor.parent).push(actor);
  }
  const party = [];
  const seen = new Set();
  function visit(actor, depth, roomId) {
    if (seen.has(actor.id)) return;
    seen.add(actor.id);
    const ownerRoom = roomId ?? actor.id;
    party.push({ ...actor, depth, roomId: ownerRoom });
    for (const child of children.get(actor.id) ?? []) visit(child, depth + 1, ownerRoom);
  }
  for (const actor of roster.values()) {
    if (!roster.has(actor.parent) && !actor.nativeHelper && !actor.owner) visit(actor, 0, actor.id);
  }
  return party;
}

// One room per root/parent session. A parent and its own helpers are never
// mixed into another parent's room, even when both parents are OpenCode.
export function guildRooms(party) {
  const byRoot = new Map();
  const rooms = [];
  for (const actor of party) {
    const root = actor.roomId ?? actor.id;
    let room = byRoot.get(root);
    if (!room) {
      room = { id: root, members: [] };
      byRoot.set(root, room);
      rooms.push(room);
    }
    room.members.push(actor);
  }
  return rooms;
}

export function openGuild(actor) {
  const space = spaces().find(space => space.active);
  const available = new Set(space?.tabs.map(tab => tab.id) ?? []);
  const existing = panes().find(pane => pane.mod === "redline" && available.has(pane.tab));
  if (actor) setShared(selectionKey, { id: actor.id, at: Date.now() });
  if (existing) run("tab.select", { id: existing.tab });
  else run("tab.new", { name: "Guild Hall", mod: "redline", props: { part: "guild" } });
}

export function inspectGuildActor(actor) {
  if (actor.nativeHelper) run("terminal.peek", { terminal: actor.address });
  else if (actor.owner) openGuild(actor);
  else run("agent.focus", { terminal: actor.address });
}

function openChildSession(actor, cx) {
  const title = "Guild Hall";
  const path = `${appHome()}/data/redline-guild/${actor.owner}.open`;
  const at = Date.now();
  const requestId = `${at}-${Math.random().toString(36).slice(2)}`;
  const request = JSON.stringify({ root: actor.root, id: actor.session, at, requestId });
  openingSessions.set(actor.owner, requestId);
  const isLatest = () => openingSessions.get(actor.owner) === requestId;
  const finish = (status) => {
    if (!isLatest()) return;
    openingSessions.delete(actor.owner);
    if (status === "opened") {
      run("agent.focus", { terminal: actor.owner });
      notify({ title, body: "Opened the subagent session in OpenCode.", level: "success" });
    } else if (status === "not-found") {
      notify({ title, body: "OpenCode could not find that subagent session.", level: "warning" });
    } else if (status !== "superseded") {
      notify({ title, body: "Could not confirm that OpenCode opened the session.", level: "warning" });
    }
  };
  const checkReply = (cx) => cx.spawn(async (cx) => {
    try {
      const [current, reply] = await Promise.all([
        readTextFile(`${path}.json`),
        readTextFile(`${path}-result.json`),
      ]);
      if (!isLatest()) return;
      if (current !== request) return finish("superseded");
      const result = reply && JSON.parse(reply);
      if (result?.requestId === requestId) return finish(result.status);
      if (Date.now() - at >= openReplyTimeout) return finish("timeout");
      cx.timer.after(400, checkReply);
    } catch {
      finish("unavailable");
    }
  });

  cx.spawn(async (cx) => {
    try {
      const expected = await readTextFile(`${path}.json`);
      if (!isLatest()) return;
      await writeTextFile(`${path}.json`, request, expected);
      if (isLatest()) checkReply(cx);
    } catch {
      finish("unavailable");
    }
  });
}

function textButton(id, title, action) {
  const t = theme();
  return div().id(id).px(8).py(3).flex_none().bg("#342229").border_1().border_color("#68424a")
    .text_color(t.foreground).text_size(11).cursor_pointer().hover(s => s.bg(t.hover))
    .on_click(action).child(title);
}

function actorToken(actor, seat, scale, selected, move, onClick) {
  const [x, y] = seat;
  const t = theme();
  const color = t[actor.status] ?? t.blocked;
  const moving = move?.phase === "out" || move?.phase === "back";
  const art = moving ? (move.left ? "left" : "walk") : "idle";
  const width = Math.min(118, 72 * scale);
  const height = 25 * scale;
  const barWidth = Math.min(width, Math.max(23, 21 * scale));
  return v_flex().id(`guild-actor-${actor.id}`).absolute().left(x * scale - width / 2)
    .top(y * scale - height - 10).w(width).items_center().cursor_pointer()
    .transition("left", 680).transition("top", 680)
    .tooltip(actor.description || actor.title || guildLabel(actor)).on_click(onClick)
    .child(div().relative().w(barWidth).h(5)
      .when(actor.status === "working", bar => bar.bg("#221319").border_1().border_color("#9e6851")
        .child(div().absolute().top(1).left(1).h(2).w(barWidth * 0.3).bg(t.working)
          .loop("left", { from: 1, to: barWidth * 0.65, period: 900 })))
      .when(actor.status === "blocked", bar => bar.bg(t.blocked)))
    .child(div().relative().w(25 * scale).h(height)
      .child(image(`${assets}/${roleFor(actor)}-${art}.webp`).w(24 * scale).h(height))
      .when(Boolean(move && move.phase !== "ready"), el => el.child(
        image(`${assets}/${move.kind}.png`).absolute().right(0).top(1).size(Math.max(12, 10 * scale)))))
    .child(div().max_w(width).px(4).truncate().bg(selected ? "#662834" : "#1c1219")
      .text_size(10).font_semibold().text_color(selected ? t.foreground : color).child(guildLabel(actor)));
}

function roomSeats(room) {
  const lead = room.findIndex(actor => !actor.depth);
  return new Map(room.map((actor, index) => {
    let seat = index;
    if (lead >= 0) {
      if (index === lead) seat = throneSeat;
      else if (index === throneSeat) seat = lead;
    }
    return [actor.id, seats[seat]];
  }));
}

export class GuildHall {
  constructor(view) {
    this.page = 0;
    this.room = 0;
    this.size = { width: 0, height: 0 };
    this.previous = new Map();
    this.resultGlows = new Map();
    this.queue = [];
    this.roomSeats = new Map();
    this.note = "";
    this.ledger = new QuestLedger();
    this.showLedger = view === "ledger";
    if (this.showLedger) this.lastSelection = shared(selectionKey)?.at;
  }

  track(party, cx) {
    const current = new Map(party.map(actor => [actor.id, actor]));
    const returnedRooms = new Set();
    for (const actor of party) {
      const parent = current.get(actor.parent);
      if (!parent) continue;
      const before = this.previous.get(actor.id);
      const newTask = !before || (before.status !== "working" && actor.status === "working");
      const recentTask = actor.created == null || Date.now() - actor.created < 10_000;
      if (newTask && before?.status !== "blocked" &&
          (actor.status === "working" || (!before && actor.status === "done")) &&
          (before || (recentTask && (this.ready || actor.created != null)))) {
        this.record("task", parent, actor);
      }
      if (actor.status === "done" && before?.status !== "done" &&
          (before || (actor.updated && Date.now() - actor.updated < 10_000))) {
        this.record("result", actor, parent);
        if (this.ready) returnedRooms.add(actor.roomId);
      }
    }
    for (const roomId of returnedRooms) {
      const expires = Date.now() + resultGlowMs;
      this.resultGlows.set(roomId, expires);
      cx.timer.after(resultGlowMs, cx => {
        if (this.resultGlows.get(roomId) !== expires) return;
        this.resultGlows.delete(roomId);
        cx.notify();
      });
    }
    this.ready = true;
    this.previous = current;
    if (!this.move) this.next(cx);
  }

  record(kind, from, to) {
    const note = `${guildLabel(from)} ${kind === "task" ? "handed a task to" : "returned a result to"} ${guildLabel(to)}`;
    this.queue.push({ kind, from: from.id, to: to.id, note });
    if (this.queue.length > 12) this.queue.shift();
  }

  next(cx) {
    while (this.queue.length) {
      const event = this.queue.shift();
      const from = this.roomSeats.get(event.from);
      const to = this.roomSeats.get(event.to);
      if (!from || !to) continue;
      const left = to[0] < from[0];
      this.move = { ...event, phase: "ready", left };
      this.advance("out", 110, cx);
      return;
    }
    this.move = null;
  }

  advance(phase, ms, cx) {
    cx.timer.after(ms, (cx) => {
      if (!this.move) return;
      if (phase === "done") {
        this.next(cx);
      } else {
        this.move.phase = phase;
        if (phase === "handoff") this.note = this.move.note;
        if (phase === "back") this.move.left = !this.move.left;
        if (phase === "out") this.advance("handoff", 720, cx);
        else if (phase === "handoff") this.advance("back", 450, cx);
        else this.advance("done", 720, cx);
      }
      cx.notify();
    });
  }

  render(cx) {
    const t = theme();
    const party = guildParty();
    const rooms = guildRooms(party);
    const selection = shared(selectionKey);
    if (selection && selection.at !== this.lastSelection) {
      this.lastSelection = selection.at;
      this.selected = selection.id;
      this.showLedger = false;
      const roomIndex = rooms.findIndex(entry => entry.members.some(actor => actor.id === this.selected));
      if (roomIndex >= 0) {
        this.room = roomIndex;
        const index = rooms[roomIndex].members.findIndex(actor => actor.id === this.selected);
        this.page = Math.floor(index / seats.length);
      }
    }
    this.room = Math.max(0, Math.min(this.room, rooms.length - 1));
    const activeRoom = rooms[this.room];
    const members = activeRoom?.members ?? [];
    const maxPage = Math.max(0, Math.ceil(members.length / seats.length) - 1);
    this.page = Math.min(this.page, maxPage);
    const visible = members.slice(this.page * seats.length, (this.page + 1) * seats.length);
    this.roomSeats = roomSeats(visible);
    this.track(party, cx);
    const chosen = visible.find(actor => actor.id === this.selected) ?? null;
    const lead = activeRoom?.members.find(actor => !actor.depth);
    const leadTab = lead?.tabName && !/^\d+$/.test(lead.tabName) ? lead.tabName : lead?.tabIndex ? `Tab ${lead.tabIndex}` : "";
    const roomLabel = lead ? [guildLabel(lead), leadTab].filter(Boolean).join(" · ") : "";
    const scale = Math.max(0, Math.min(this.size.width / hallWidth, this.size.height / hallHeight, 3));
    const currentMove = this.move && this.roomSeats.has(this.move.to) && this.roomSeats.has(this.move.from) ? this.move : null;

    const roomPills = rooms.length ? h_flex().id("guild-room-pills").flex_none().h(26).px(4).gap(3)
      .max_w(Math.max(40, this.size.width - 190)).overflow_x_scroll()
      .items_center().rounded(13).bg("#2a171e").border_1().border_color("#4e2c36")
      .children(rooms.map((entry, index) => {
        const active = index === this.room;
        const returned = this.resultGlows.has(entry.id);
        const roomLead = entry.members.find(actor => !actor.depth);
        const tab = roomLead?.tabName && !/^\d+$/.test(roomLead.tabName) ? roomLead.tabName
          : roomLead?.tabIndex ? `Tab ${roomLead.tabIndex}` : "";
        const working = entry.members.filter(actor => actor.status === "working").length;
        const blocked = entry.members.filter(actor => actor.status === "blocked").map(guildLabel);
        const details = [`Room ${index + 1}`, roomLead ? guildLabel(roomLead) : "", tab,
          blocked.length ? `Needs attention: ${blocked.join(", ")}` : "",
          working ? `${working} working` : "", returned ? "Quest returned" : ""].filter(Boolean).join(" · ");
        return h_flex().id(`guild-room-${entry.id}`).flex_none().h(20).min_w(active ? 28 : 22)
          .px(active ? 8 : 6).gap(4).rounded(10).items_center().justify_center()
          .cursor_pointer().text_size(11).font_bold()
          .when(active, el => el.bg("#e8c9b3").text_color("#1a1117"))
          .when(!active, el => el.text_color("#c7a6ad").hover(s => s.bg("#4c2631").text_color(t.foreground)))
          .accessibility_label(details)
          .tooltip(details)
          .on_click((_e, cx) => {
            this.room = index;
            this.page = 0;
            this.selected = null;
            cx.notify();
          })
          .child(String(index + 1))
          .when(blocked.length > 0, el => el.child(
            div().size(14).rounded(7).flex_none().bg("#8c233a").text_color("#fff0e6")
              .text_center().child("!")))
          .when(!blocked.length && working > 0, el => el.child(
            div().text_color(active ? "#6e420e" : "#f1c170").child(`· ${working} working`)))
          .child(svg(`${assets}/torch.svg`).size(10).flex_none()
            .text_color(returned ? (active ? "#9a490a" : "#ffd183") : (active ? "#785d50" : "#87656d"))
            .when(returned, el => el.loop("opacity", { from: 0.45, to: 1, period: 600 })));
      })) : div();

    const container = v_flex().size_full().min_h(0).p(12).gap(8).bg("#191219")
      .child(h_flex().items_center().gap(8).flex_none().border_b(1).border_color("#60343d").pb(7)
        .child(v_flex().min_w(0).flex_1()
          .child(div().font_family("DejaVu Serif").font_bold().text_size(22).text_color("#f0d9b5")
            .child(this.showLedger ? "Quest Ledger" : "Guild Hall"))
          .child(div().truncate().text_size(11).text_color(t.muted).child(this.showLedger
            ? "Delegated tasks and returned results"
            : activeRoom
              ? `${roomLabel || "Guild room"} · ${members.length} ${members.length === 1 ? "adventurer" : "adventurers"}`
              : "The hall is empty. Open an agent to bring it to life.")))
        .when(!this.showLedger && rooms.length > 0, row => row.child(roomPills))
        .child(h_flex().min_w(0).flex_1().justify_end().items_center().gap(8)
          .when(!this.showLedger && maxPage > 0, controls => controls
            .when(this.page > 0, controls => controls.child(textButton("guild-prev", "‹", (_e, cx) => {
              this.page--; this.selected = null; cx.notify();
            })))
            .child(div().text_size(11).text_color(t.muted).child(`Page ${this.page + 1}/${maxPage + 1} · ${visible.length}/${seats.length}`))
            .when(this.page < maxPage, controls => controls.child(textButton("guild-next", "›", (_e, cx) => {
              this.page++; this.selected = null; cx.notify();
            }))))
          .child(textButton("guild-toggle-ledger", this.showLedger ? "Back to hall" : "Quest Ledger", (_e, cx) => {
            this.showLedger = !this.showLedger;
            cx.notify();
          }))));

    if (this.showLedger) {
      const live = new Set(party.map(actor => actor.address).filter(Boolean));
      return container.child(this.ledger.render(guildQuests(party), {
        portrait: guildPortrait,
        source: quest => live.has(quest.owner || quest.address),
        open: (quest, cx) => quest.owner ? openChildSession(quest, cx) : inspectGuildActor(quest),
      }));
    }

    return container
      .child(h_flex().id("guild-viewport").flex_1().min_h(0).items_center().justify_center().overflow_hidden()
        .on_size_change((size, cx) => {
          const zoom = Number(settings().zoom) || 1;
          const next = { width: size.width / zoom, height: size.height / zoom };
          if (next.width === this.size.width && next.height === this.size.height) return;
          this.size = next;
          cx.notify();
        })
        .when(scale > 0, el => el.child(div().relative().w(hallWidth * scale).h(hallHeight * scale).flex_none()
          .child(image(`${assets}/hall-ten.png`).size_full())
          .children(visible.flatMap(actor => {
            if (actor.depth) return [];
            const [x, y] = this.roomSeats.get(actor.id);
            // The throne stays with the workstation while its owner walks away.
            return [image(`${assets}/throne.png`).absolute()
              .left((x - 29) * scale).top((y - 47) * scale).w(58 * scale).h(54 * scale)];
          }))
          .children(visible.map(actor => {
            const move = currentMove?.from === actor.id ? currentMove : null;
            const visiting = move?.phase === "out" || move?.phase === "handoff";
            const other = visiting ? this.roomSeats.get(move.to) : null;
            const target = other ? [other[0] + (move.left ? 30 : -30), other[1] + 4] : this.roomSeats.get(actor.id);
            return actorToken(actor, target, scale, chosen?.id === actor.id, move, (_e, cx) => {
              this.selected = actor.id;
              cx.notify();
            });
          })))))
      .child(v_flex().flex_none().gap(3).p(7).bg("#241820").border_l(2).border_color("#85404a")
        .when(Boolean(chosen), el => el.child(h_flex().gap(7).items_center()
          .child(guildPortrait(chosen, 24))
          .child(v_flex().min_w(0).flex_1()
            .child(div().truncate().font_bold().text_size(12).text_color(t.foreground)
              .child(`${guildLabel(chosen)} · ${labels[chosen.status] ?? "Unknown"}`))
            .child(div().truncate().text_size(11).text_color(t.muted)
              .child(chosen.title || chosen.space || (chosen.depth ? "Terminal helper" : "Herdr agent"))))
          .child(textButton("guild-inspect", chosen.nativeHelper ? "Peek" : chosen.owner ? "Open session" : "Open terminal",
            (_e, cx) => chosen.owner ? openChildSession(chosen, cx) : inspectGuildActor(chosen)))))
        .when(!chosen, el => el.child(div().text_size(11).text_color(t.dim)
          .child(party.length ? "Select an adventurer to inspect their work." : "The hall is empty. Open an agent to bring it to life.")))
        .when(Boolean(this.note), el => el.child(
          div().truncate().text_size(11).text_color("#d9ae83").child(this.note))));
  }
}
