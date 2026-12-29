import { guildNames } from "./guild-names.js";

export function guildIdentityHash(id) {
  let hash = 2166136261;
  for (const letter of id) hash = Math.imul(hash ^ letter.codePointAt(0), 16777619);
  return hash >>> 0;
}

const portraits = "mods/redline/agent-portraits";
const parentFaces = [1, 2, 4, 5, 7, 8, 9, 10, 11, 12];

// The 32x32 portrait identity for the Live Agents sidebar only.
export function agentPortraitPath(actor) {
  const hash = guildIdentityHash(actor.session || actor.id || "");
  if (!actor.depth && actor.app === "opencode") {
    const face = parentFaces[hash % parentFaces.length];
    return `${portraits}/gabriela-${String(face).padStart(2, "0")}.png`;
  }
  const index = 1 + (hash >>> 1) % 12;
  return `${portraits}/gabriela-${String(index).padStart(2, "0")}.png`;
}

export function subagentName(id) {
  // The session ID picks a pseudorandom name once, including when a quest is reopened.
  return guildNames[guildIdentityHash(id) % guildNames.length];
}

export function guildLabel(actor) {
  return actor.depth ? subagentName(actor.session || actor.id) : actor.name;
}

export function shortModel(model) {
  if (!model) return "";
  const id = model.split("/").at(-1).toLowerCase();
  const gpt = /^gpt-(\d+)(?:\.\d+)?-(sol|astra|terra)(-fast)?$/.exec(id);
  if (gpt) return `gpt.${gpt[1]}${gpt[2]}${gpt[3] ?? ""}`;
  return id.replace(/^(gpt|deepseek)-/, "$1.").slice(0, 38);
}
