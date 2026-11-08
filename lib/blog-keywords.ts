import { AdminError } from "./admin-model";
export type BlogKeyword = { keyword: string; volume: number | null; position: number | null; visits: number | null; difficulty: number | null };
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Supports BOM, quoted fields, escaped quotes and embedded newlines.
export function parseBlogKeywordCsv(input: unknown): BlogKeyword[] {
  if (typeof input !== "string" || !input.trim() || new TextEncoder().encode(input).length > 200000) throw new AdminError("Use um CSV de palavras-chave de até 200 KB.");
  const csv = input.replace(/^\uFEFF/, "");
  const first = csv.split(/\r?\n/, 1)[0];
  const separator = first.split(";").length > first.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];
    if (char === '"') {
      if (quoted && csv[i + 1] === '"') { cell += '"'; i++; }
      else if (quoted || !cell.trim()) quoted = !quoted;
      else throw new AdminError("CSV inválido: confira as aspas dos campos.");
    } else if (!quoted && (char === separator || char === "\n" || char === "\r")) {
      row.push(cell.trim()); cell = "";
      if (char !== separator) {
        if (char === "\r" && csv[i + 1] === "\n") i++;
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else cell += char;
    if (rows.length > 1000) throw new AdminError("Importe no máximo 1000 linhas por arquivo.");
  }
  if (quoted) throw new AdminError("CSV inválido: há um campo com aspas abertas.");
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  const headers = (rows.shift() ?? []).map(normalize);
  const find = (...names: string[]) => headers.findIndex(value => names.includes(value));
  const keywordIndex = find("keyword", "palavra chave", "palavras chave");
  if (keywordIndex < 0) throw new AdminError("O CSV precisa da coluna Keyword ou Palavra-chave. Exporte as palavras-chave de uma única página.");
  const columns = { volume: find("volume", "search volume"), position: find("position", "posicao"), visits: find("est visits", "estimated visits", "visitas est", "visitas estimadas"), difficulty: find("seo difficulty", "dificuldade seo", "sd") };
  const metric = (value: string | undefined) => {
    if (!value?.trim()) return null;
    const parsed = Number(value.trim().replace(",", "."));
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  };
  const result = new Map<string, BlogKeyword>();
  for (const cells of rows) {
    const keyword = cells[keywordIndex]?.replace(/\s+/g, " ").trim();
    if (!keyword) continue;
    // Rejecting C0 control characters is the purpose of this check.
    // eslint-disable-next-line no-control-regex
    if (keyword.length > 120 || /[<>\u0000-\u001f]/.test(keyword)) throw new AdminError("Há uma palavra-chave inválida ou com mais de 120 caracteres.");
    const key = normalize(keyword);
    if (!result.has(key)) result.set(key, { keyword, volume: metric(cells[columns.volume]), position: metric(cells[columns.position]), visits: metric(cells[columns.visits]), difficulty: metric(cells[columns.difficulty]) });
  }
  if (!result.size) throw new AdminError("Nenhuma palavra-chave encontrada no CSV.");
  if (result.size > 100) throw new AdminError("Importe até 100 palavras-chave de uma única página por artigo.");
  return [...result.values()];
}
