// Include categories from every status, plus the value currently being edited.
export function knowledgeCategories(rows = [], current = "") {
  const categories = new Map();
  const add = value => {
    if (typeof value !== "string") return;
    const name = value.trim();
    if (!name || name.length > 60) return;
    const key = name.toLowerCase();
    if (!categories.has(key)) categories.set(key, name);
  };
  add(current);
  ["General Information", "Technical Information"].forEach(add);
  rows.forEach(row => add(row?.category));
  return [...categories.values()].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}

export function canonicalCategory(value, categories) {
  const name = String(value || "").trim();
  return categories.find(category => category.toLowerCase() === name.toLowerCase()) || name;
}
