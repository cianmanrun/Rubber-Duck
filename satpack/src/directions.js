export const groups = {
  core: "Bitcoin Core Contributors",
  quantum: "Bitcoin Quantum Researchers",
  solana: "Solana Post-Quantum Research",
  ethereum: "Ethereum Post-Quantum Research",
};
const tags = { core: "c", quantum: "q", solana: "s", ethereum: "e" };

export function directionTag(person, group) {
  if (!group) return "";
  if (!Object.hasOwn(tags, group) || !person.groups.includes(group))
    throw Error("Choose a support direction listed on this recipient's profile.");
  return "|" + tags[group];
}

export function recordedDirection(person, tag) {
  return person.groups.find((group) => tags[group] === tag) || null;
}
