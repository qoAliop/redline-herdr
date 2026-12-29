import { PathBuilder, View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { focused, panes, props, settings, theme, run } from "herdr";
import { GuildHall, guildParty, inspectGuildActor, openGuild, watchGuild } from "./guild.js";
import { agentPortraitPath, guildLabel } from "./guild-identity.js";

const statusLabels = {
  blocked: "Needs you",
  working: "Working",
  done: "Done",
  idle: "Idle",
  failed: "Failed",
  interrupted: "Stopped",
};

const agentEdges = [
  // Squared-off left side, pointed shoulder and a notch toward the bottom.
  [["1%", "6%"], ["86%", "6%"], ["91%", "16%"], ["95%", "15%"], ["99%", "43%"], ["96%", "88%"], ["75%", "96%"], ["70%", "86%"], ["66%", "96%"], ["5%", "96%"], ["1%", "76%"]],
  // Split lower corner and staggered top lip.
  [["2%", "16%"], ["26%", "14%"], ["30%", "4%"], ["96%", "5%"], ["99%", "77%"], ["95%", "94%"], ["15%", "96%"], ["11%", "86%"], ["8%", "94%"], ["1%", "72%"]],
  // Slashed nose and a chipped tail.
  [["1%", "36%"], ["7%", "5%"], ["89%", "5%"], ["93%", "15%"], ["98%", "13%"], ["96%", "33%"], ["99%", "44%"], ["96%", "88%"], ["7%", "97%"], ["1%", "81%"]],
].map(points => ({
  fill: PathBuilder.fill().add_polygon(points, true).build(),
  outline: PathBuilder.stroke(1.5).add_polygon(points, true).build(),
}));

function ink(points, color) {
  const path = PathBuilder.fill().add_polygon(points, true).build();
  return globalThis.window.paint_path(path, color).absolute().top(0).left(0).size_full();
}

function masthead() {
  const t = theme();
  return h_flex().size_full().items_center().px(15).gap(15)
    .child(div().relative().size(34).flex_none()
      .child(ink([[0, 0], [27, 0], [34, 7], [34, 34], [7, 34], [0, 27]], t.accent))
      .child(ink([[1, 1], [27, 1], [33, 7], [33, 33], [7, 33], [1, 27]], "#120e12"))
      .child(ink([[6, 25], [16, 8], [18, 8], [28, 25], [25, 25], [17, 12], [9, 25]], t.foreground))
      .child(ink([[12, 20], [22, 20], [23, 22], [11, 22]], t.foreground)))
    .child(v_flex().flex_none().gap(1)
      .child(div().font_family("DejaVu Serif").font_bold().text_size(24).text_color(t.foreground).child("Herdr"))
      .child(div().text_size(10).text_color("#e2bca8").child("A L I O W   /   W O R K B E N C H")));
}

function fieldNotes() {
  return h_flex().size_full().items_center().justify_end().pr(15).gap(15)
    .child(div().relative().flex_none().w(53).h(30)
      .child(ink([[22, 0], [40, 0], [18, 30], [0, 30]], "#61050b"))
      .child(ink([[47, 0], [52, 0], [30, 30], [25, 30]], "#ed3837")))
    .child(div().text_size(11).text_color("#e2bca8").child("FIELD NOTES   /   01"));
}

function agentRows(list, expanded) {
  const visible = [];
  const foldedUnder = new Map();
  const activity = new Map();
  // The roster visits every parent before its descendants.
  for (const agent of list) {
    const foldedParent = agent.depth && (foldedUnder.get(agent.parent)
      ?? (expanded.has(agent.parent) ? null : agent.parent));
    if (!foldedParent) {
      visible.push(agent);
      continue;
    }
    foldedUnder.set(agent.id, foldedParent);
    if (agent.status !== "working" && agent.status !== "blocked") continue;
    if (!activity.has(foldedParent)) activity.set(foldedParent, { working: 0, blocked: [] });
    const hidden = activity.get(foldedParent);
    if (agent.status === "working") hidden.working++;
    else hidden.blocked.push(guildLabel(agent));
  }
  return { visible, activity };
}

function agentRail(expanded) {
  const t = theme();
  const list = guildParty();
  const { visible, activity } = agentRows(list, expanded);
  const childCounts = new Map();
  const leadCounts = new Map();
  for (const agent of list) {
    if (agent.depth) childCounts.set(agent.parent, (childCounts.get(agent.parent) ?? 0) + 1);
    else leadCounts.set(agent.name, (leadCounts.get(agent.name) ?? 0) + 1);
  }
  return v_flex().size_full().p(10).gap(7)
    .child(h_flex().h(22).flex_none().items_center().gap(6).border_b(1).border_color(t.border)
      .child(div().relative().w(15).h(12).flex_none()
        .child(ink([[4, 0], [7, 0], [3, 12], [0, 12]], t.accent))
        .child(ink([[10, 0], [13, 0], [9, 12], [6, 12]], t.accent)))
      .child(div().flex_1().text_size(11).font_bold().text_color(t.foreground).child("LIVE AGENTS"))
      .child(div().px(5).bg(t.selected).text_size(11).font_bold().text_color(t.foreground)
        .child(String(list.length).padStart(2, "0")))
      .child(div().id("redline-open-guild").px(5).bg(t.canvas).text_color(t.foreground)
        .text_size(10).font_semibold().cursor_pointer().hover(s => s.bg(t.hover))
        .tooltip("Open Guild Hall").on_click(() => openGuild()).child("Guild")))
    .child(v_flex().id("redline-agent-list").flex_1().min_h(0).overflow_y_scroll().gap(5)
      .when(list.length === 0, el => el.child(div().py(6).text_size(12).text_color(t.dim).child("No active agents")))
      .children(visible.map((agent, index) => {
        const color = t[agent.status] ?? t.blocked;
        const childCount = childCounts.get(agent.id) ?? 0;
        const open = expanded.has(agent.id);
        const tab = agent.tabName && !/^\d+$/.test(agent.tabName) ? agent.tabName
          : agent.tabIndex ? `Tab ${agent.tabIndex}` : agent.address;
        const detail = agent.depth ? agent.title || "Subagent"
          : leadCounts.get(agent.name) > 1 ? [agent.space, tab].filter(Boolean).join(" · ") : agent.space;
        const toggleLabel = `${open ? "Hide" : "Show"} ${childCount} ${childCount === 1 ? "subagent" : "subagents"}`;
        const hidden = activity.get(agent.id);
        const helperDetails = [toggleLabel,
          hidden?.blocked.length ? `Hidden helpers needing you: ${hidden.blocked.join(", ")}` : "",
          hidden?.working ? `${hidden.working} hidden working` : "",
        ].filter(Boolean).join(" · ");
        const edge = agentEdges[index % agentEdges.length];
        return h_flex().id(`redline-${agent.id}`).relative().h(agent.depth ? 36 : 44).flex_none()
          .ml(Math.min(3, agent.depth) * 8)
          .pl(12).pr(12).gap(7).items_center().cursor_pointer()
          .child(globalThis.window.paint_path(edge.fill, agent.focused ? t.selected : t.surface)
            .absolute().top(0).left(0).size_full())
          .child(globalThis.window.paint_path(edge.outline, agent.focused ? t.ansi9 : t.border)
            .absolute().top(0).left(0).size_full())
          .tooltip(agent.title || [agent.name, detail].filter(Boolean).join(" · "))
          .on_click(() => inspectGuildActor(agent))
          .when(childCount > 0, el => el.child(
            h_flex().id(`redline-toggle-helpers-${agent.id}`).h(17).min_w(17).px(3).gap(3).flex_none().ml(-5)
              .items_center().justify_center().cursor_pointer()
              .text_color(t.foreground).bg(t.canvas).hover(style => style.bg(t.hover))
              .accessibility_label(helperDetails).tooltip(helperDetails)
              .on_click((_e, cx) => {
                cx.stop_propagation();
                if (open) expanded.delete(agent.id);
                else expanded.add(agent.id);
                cx.notify();
              })
              .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(11))
              .when(Boolean(hidden?.blocked.length), toggle => toggle.child(
                div().size(13).rounded(6).bg("#8c233a").text_center().text_color("#fff0e6")
                  .font_bold().text_size(10).child("!")))
              .when(Boolean(hidden?.working && !hidden.blocked.length), toggle => toggle.child(
                div().text_color("#f1c170").font_bold().text_size(10).child(String(hidden.working))))))
          .child(h_flex().size(34).flex_none().items_center().justify_center()
            .bg(t.canvas).border_1().border_color(color).child(image(agentPortraitPath(agent)).size(32)))
          .child(v_flex().min_w(0).flex_1()
            .child(div().truncate().font_bold().text_size(12).text_color(t.foreground).child(guildLabel(agent)))
            .child(div().truncate().text_size(10).text_color(t.dim).child(detail || "")))
          .child(h_flex().flex_none().h(16).items_center().px(4).gap(4).bg(t.canvas)
            .child(div().size(4).flex_none().bg(color))
            .child(div().font_semibold().text_size(9).text_color(color).child(statusLabels[agent.status] ?? "Unknown")));
      })));
}

function focusHoveredTerminal(view, pane, event, cx) {
  if (event.pressed_button) {
    view.pendingHover = null;
    return;
  }

  const focus = () => {
    const current = focused();
    if (current?.tab !== pane.tab || (view.pointerInTerminal && current.pane === pane.pane)) return;
    view.pointerInTerminal = true;
    run("pane.focus", { pane: pane.pane });
  };

  if (globalThis.window.is_window_active()) {
    view.pendingHover = null;
    focus();
    return;
  }
  if (view.pendingHover) {
    view.pendingHover.position = event.position;
    return;
  }
  // The compositor can deliver pointer entry before keyboard activation.
  const pending = { position: event.position };
  view.pendingHover = pending;
  cx.timer.after(120, () => {
    if (view.pendingHover !== pending) return;
    view.pendingHover = null;
    const pointer = globalThis.window.mouse_position();
    // The event and the current position can differ by a fraction of a pixel.
    const stillThere = Math.abs(pointer.x - pending.position.x) < 1 && Math.abs(pointer.y - pending.position.y) < 1;
    if (stillThere && globalThis.window.is_window_active()) {
      focus();
    }
  });
}

function paneHeader(view) {
  const t = theme();
  const pane = panes().find(item => item.pane === props()?.pane);
  if (!pane) return div();

  const name = pane.name || pane.program?.name || pane.title || "Terminal";
  const folder = pane.branch || pane.cwd?.split(/[\\/]/).filter(Boolean).at(-1) || "";
  const viewportHeight = globalThis.window.viewport_size().height / (Number(settings().zoom) || 1);
  return h_flex().id(`redline-pane-${pane.pane}`).relative().size_full().px(9).items_center().gap(8)
    .bg(pane.focused ? t.selected : t.chrome).border_b(1).border_color(t.border)
    .on_click(() => run("pane.focus", { pane: pane.pane }))
    .when(Boolean(pane.terminal), header => header.child(
      // Herdr clips this invisible mouse listener at the edges of its native pane.
      // It leaves the header controls, terminal clicks, and scrolling alone.
      div().id(`redline-terminal-hover-${pane.pane}`).absolute().top_0().left_0().right_0().h(viewportHeight)
        .on_hover(inside => {
          if (inside) return;
          view.pointerInTerminal = false;
          view.pendingHover = null;
        })
        .on_mouse_move((event, cx) => focusHoveredTerminal(view, pane, event, cx))))
    .child(div().relative().w(14).h(15).flex_none()
      .child(ink([[9, 0], [14, 0], [5, 15], [0, 15]], pane.focused ? t.accent : t.border)))
    .child(div().min_w(0).flex_1().truncate().text_size(12).font_semibold().text_color(t.foreground).child(name))
    .child(div().max_w(110).truncate().text_size(10).text_color(t.dim).child(folder))
    .child(div().id(`redline-zoom-${pane.pane}`).px(5).text_size(11).text_color(t.muted)
      .hover(el => el.bg(t.hover))
      .on_click((_event, cx) => {
        cx.stop_propagation();
        run("pane.zoom", { pane: pane.pane });
      }).child(pane.zoomed ? "Unzoom" : "Zoom"));
}

export default class Redline extends View {
  init(_props, cx) {
    const part = props()?.part;
    if (part === "agents") {
      this.expandedAgents = new Set();
      this.guildWatch = watchGuild(cx);
    }
    if (part === "guild") this.guild = new GuildHall(props()?.view);
  }

  close() {
    this.guildWatch?.cancel();
  }

  render(cx) {
    const part = props()?.part;
    if (part === "guild") return this.guild.render(cx);
    if (part === "agents") return agentRail(this.expandedAgents);
    if (part === "pane") return paneHeader(this);
    if (part === "field-notes") return fieldNotes();
    return masthead();
  }
}
