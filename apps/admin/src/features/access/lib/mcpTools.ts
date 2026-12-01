// Ferramentas do MCP na aba "MCP e agentes" (McpTab.tsx).

/** Busca da tabela de ferramentas: nome, título, descrição ou permissão, sem acento e sem caixa. */
export function filterTools<T extends { name: string; title: string; description: string; scope: string }>(tools: T[], q: string): T[] {
  const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return tools;
  return tools.filter((t) => {
    const hay = fold(`${t.name} ${t.title} ${t.description} ${t.scope}`);
    return words.every((w) => hay.includes(w));
  });
}
