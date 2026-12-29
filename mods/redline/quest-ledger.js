import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { setShared, shared, theme } from "herdr";
import { guildLabel, shortModel, subagentName } from "./guild-identity.js";

const archiveKey = "redline.guild.questArchive";
const terminalStatuses = new Set(["done", "failed", "interrupted"]);
const statuses = {
  blocked: { label: "Needs you", rank: 0 },
  failed: { label: "Failed", rank: 1, color: "blocked" },
  interrupted: { label: "Interrupted", rank: 2, color: "dim" },
  working: { label: "Working", rank: 3 },
  idle: { label: "Idle", rank: 4 },
  done: { label: "Returned", rank: 5 },
};
const filters = [
  { id: "all", label: "All quests", match: () => true },
  { id: "attention", label: "Needs attention", match: quest => ["blocked", "failed", "interrupted"].includes(quest.status) },
  { id: "active", label: "In progress", match: quest => ["working", "idle"].includes(quest.status) },
  { id: "done", label: "Returned", match: quest => quest.status === "done" },
];

function questArchive() {
  const saved = shared(archiveKey);
  if (Array.isArray(saved)) return { entries: saved, clearedAt: 0 };
  return saved ?? { entries: [], clearedAt: 0 };
}

function wasCleared(quest, clearedAt) {
  if (!(clearedAt > 0) || !terminalStatuses.has(quest.status)) return false;
  const stamp = quest.finished ?? quest.updated ?? quest.created;
  // Native Herdr helpers have no timestamps. Do not mistake unknown time for 1970;
  // their fresh done/failed quests must remain visible after a history clear.
  return typeof stamp === "number" && Number.isFinite(stamp) && stamp > 0 && stamp <= clearedAt;
}

function deleteHistory() {
  setShared(archiveKey, { entries: [], clearedAt: Date.now() });
}

function historyButton(id, label, enabled, danger, action) {
  const t = theme();
  return div().id(id).h(27).px(8).flex_none().flex().items_center().justify_center()
    .bg(danger ? "#4e2228" : "#281b22").border_1().border_color(danger ? "#8f3b43" : "#51333c")
    .text_size(11).font_semibold().text_color(enabled ? t.foreground : t.dim)
    .when(enabled, el => el.cursor_pointer().hover(style => style.bg(danger ? "#6b2930" : "#47232c"))
      .on_click(action))
    .child(label);
}

export function rememberQuests(snapshots, leads) {
  const { entries, clearedAt } = questArchive();
  const records = new Map(entries.map(quest => [quest.session, quest]));
  let changed = false;
  for (const [address, snapshot] of snapshots) {
    const lead = leads.find(agent => agent.address === address);
    for (const child of snapshot.children) {
      if (!terminalStatuses.has(child.status) || wasCleared(child, clearedAt)) continue;
      const { id: session, name, title, status, created, updated, finished } = child;
      const prior = records.get(session);
      const parent = snapshot.children.find(member => member.id === child.parent);
      const next = {
        id: `${address}/${session}`, session, root: snapshot.root, owner: address,
        name, title, status, created, updated, finished, parent: address,
        model: child.model || prior?.model,
        description: child.description || prior?.description,
        parentName: parent ? subagentName(parent.id) : lead?.pane_name || lead?.program?.name || "OpenCode",
        space: lead?.space_name,
      };
      if (JSON.stringify(prior) === JSON.stringify(next)) continue;
      records.set(session, next);
      changed = true;
    }
  }
  if (changed) setShared(archiveKey, {
    clearedAt,
    entries: [...records.values()]
      .sort((a, b) => (b.finished ?? b.updated ?? 0) - (a.finished ?? a.updated ?? 0)).slice(0, 150),
  });
}

export function guildQuests(party) {
  const { entries, clearedAt } = questArchive();
  const quests = new Map(entries.map(quest => [quest.session, quest]));
  const byID = new Map(party.map(actor => [actor.id, actor]));
  for (const actor of party) {
    const parent = byID.get(actor.parent);
    if (!parent || wasCleared(actor, clearedAt)) continue;
    const key = actor.session || actor.id;
    const archive = quests.get(key);
    quests.set(key, {
      ...actor, parentName: guildLabel(parent),
      model: actor.model || archive?.model,
      description: actor.description || archive?.description,
      space: actor.space || parent.space || archive?.space,
    });
  }
  return [...quests.values()].sort((a, b) =>
    (statuses[a.status]?.rank ?? 4) - (statuses[b.status]?.rank ?? 4)
    || (b.updated ?? b.created ?? 0) - (a.updated ?? a.created ?? 0));
}

export class QuestLedger {
  constructor() {
    this.filter = filters[0];
    this.confirmDelete = false;
  }

  render(quests, { portrait, source, open }) {
    const t = theme();
    const visible = quests.filter(this.filter.match);
    const hasHistory = quests.some(quest => terminalStatuses.has(quest.status)) || questArchive().entries.length > 0;
    return v_flex().flex_1().min_h(0).gap(8)
      .child(h_flex().gap(8).flex_none().items_center()
        .child(h_flex().gap(5).flex_1().min_w(0).overflow_x_scroll().children(filters.map(filter => {
          const selected = filter === this.filter;
          return h_flex().id(`quest-filter-${filter.id}`).flex_none().h(27).px(8).gap(6).items_center()
            .border_1().border_color(selected ? "#bd7756" : "#51333c")
            .bg(selected ? "#54252e" : "#281b22").hover(el => el.bg("#47232c")).cursor_pointer()
            .on_click((_e, cx) => { this.filter = filter; cx.notify(); })
            .child(div().text_size(11).font_semibold().text_color(t.foreground).child(filter.label))
            .child(div().text_size(10).text_color(t.muted).child(String(quests.filter(filter.match).length)));
        })))
        .child(historyButton("quest-delete-history", "Delete history", hasHistory, true, (_e, cx) => {
          this.confirmDelete = true;
          cx.notify();
        })))
      .when(this.confirmDelete && hasHistory, el => el.child(
        v_flex().flex_none().gap(6).p(9).bg("#351d25").border_1().border_color("#8f3b43")
          .child(div().text_size(12).font_semibold().text_color(t.foreground).child("Delete quest history?"))
          .child(div().whitespace_normal().text_size(11).text_color(t.muted)
            .child("Removes finished quests from the ledger. Active quests and OpenCode sessions are kept."))
          .child(h_flex().gap(6).justify_end()
            .child(historyButton("quest-cancel-delete", "Cancel", true, false, (_e, cx) => {
              this.confirmDelete = false;
              cx.notify();
            }))
            .child(historyButton("quest-confirm-delete", "Delete history", true, true, (_e, cx) => {
              deleteHistory();
              this.confirmDelete = false;
              cx.notify();
            })))))
      .child(v_flex().id("quest-ledger-scroll").flex_1().min_h(0).gap(6)
        .overflow_y_scrollbar().mode("hover")
        .when(visible.length === 0, list => list.child(v_flex().p(12).gap(5).bg("#241820")
          .child(div().font_bold().text_size(13).text_color("#edceaa").child(quests.length ? "No matching quests" : "No quests yet"))
          .child(div().text_size(11).text_color(t.muted)
            .child(quests.length ? "Choose a different filter to see other quest cards." : "Delegated work appears here as agents hand out tasks."))))
        .children(visible.map(quest => {
          const status = statuses[quest.status] ?? statuses.idle;
          const color = t[status.color || quest.status] ?? t.dim;
          const canOpen = source(quest);
          const assignee = [shortModel(quest.model), subagentName(quest.session || quest.id)].filter(Boolean).join(" ");
          const description = quest.description || quest.title || "No task description reported.";
          const detail = [quest.description && quest.title, `Assigned by ${quest.parentName}`, quest.space].filter(Boolean).join(" · ");
          return h_flex().id(`quest-${quest.session || quest.id}`).flex_none().min_h(72)
            .gap(8).px(9).py(7).items_center()
            .border_l(2).border_color(color).bg("#2c1b23")
            .child(h_flex().size(34).flex_none().justify_center().items_center().bg("#191219")
              .child(portrait(quest, 28)))
            .child(v_flex().flex_1().min_w(0).gap(3)
              .child(div().truncate().font_semibold().text_size(13).text_color(t.foreground)
                .tooltip(quest.model || assignee).child(assignee))
              .child(div().truncate().text_size(12).text_color(t.foreground).tooltip(description).child(description))
              .child(div().truncate().text_size(11).text_color(t.muted).tooltip(detail).child(detail)))
            .child(v_flex().flex_none().gap(3).items_end()
              .child(h_flex().items_center().gap(4)
                .when(quest.status === "done", el => el.child(image("mods/redline/guild-art/result.png").size(15)))
                .child(div().font_bold().text_size(11).text_color(color).child(status.label)))
              .when(canOpen, el => el.child(div().id(`quest-open-${quest.session || quest.id}`)
                .px(5).py(2).bg("#412631").text_color(t.foreground).text_size(10)
                .hover(el => el.bg(t.hover)).cursor_pointer().on_click((_e, cx) => open(quest, cx))
                .child(quest.status === "done" ? "Open result" : "Open session"))));
        })));
  }
}
