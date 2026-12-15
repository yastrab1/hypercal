// The sidebar lists built-in layouts, custom views and shared views in one
// user-defined order. Entries are keyed "layout:day", "view:ID", "shared:ID".
export const sidebarKeyPattern =
  /^(layout:(day|week|month|year)|view:[^\s]{1,200}|shared:[^\s]{1,200})$/;

// Sort `keys` by the saved `order`. Keys the order does not mention yet (new
// views) keep their default position relative to the key before them, so a
// new view appears right after its default neighbour instead of jumping.
export function orderSidebar(keys, order = []) {
  const rank = new Map(order.map((key, i) => [key, i]));
  const known = keys.filter((key) => rank.has(key));
  known.sort((a, b) => rank.get(a) - rank.get(b));
  const result = [...known];
  keys.forEach((key, i) => {
    if (rank.has(key)) return;
    const before = keys
      .slice(0, i)
      .reverse()
      .find((k) => result.includes(k));
    result.splice(before ? result.indexOf(before) + 1 : 0, 0, key);
  });
  return result;
}

export function moveKey(keys, from, to) {
  const next = [...keys];
  const [key] = next.splice(from, 1);
  next.splice(to, 0, key);
  return next;
}
