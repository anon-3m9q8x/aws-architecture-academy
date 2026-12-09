// The immutable content ID is shared with answer history. Its spelling is kept
// in the public number so adding or reordering questions never renumbers them.
export const questionNumber = (id) => `Q-${id}`;

export function normalizeQuestionNumber(input) {
  return input.normalize("NFKC").trim().replace(/^#\s*/, "").replace(/^Q-/i, "").toUpperCase();
}
