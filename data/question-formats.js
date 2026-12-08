// Slot answers encode position and choice in a numeric token, compatible with existing history storage.
export const formatOf = q => q.format || String(q.selectCount);
export const formatLabel = q => q.format === "matching" ? "対応付け" : q.format === "ordering" ? "並べ替え" : q.selectCount === 1 ? "単一選択" : `複数選択・${q.selectCount}つ`;
export const slotToken = (q,slot,choice) => slot*q.choices.length+choice;
export function slotChoice(q,sel,slot) {
  for (const token of sel) if (Number.isInteger(token) && token >= 0 && Math.floor(token/q.choices.length)===slot) return token%q.choices.length;
  return -1;
}
export function complete(q,sel) {
  if (!q.format) return sel.size===q.selectCount;
  if(sel.size!==q.slots.length) return false;
  const chosen=q.slots.map((_,i)=>slotChoice(q,sel,i));
  return chosen.every(i=>i>=0)&&new Set(chosen).size===chosen.length;
}
export function grade(q,sel) {
  if(!complete(q,sel)) return false;
  return q.format ? q.key.every((choice,i)=>sel.has(slotToken(q,i,choice))) : q.choices.every((c,i)=>c.correct===sel.has(i));
}
