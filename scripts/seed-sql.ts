// Gera supabase/seed.sql a partir de src/lib/seed.ts
// Uso: node scripts/seed-sql.ts > supabase/seed.sql
import { SEED } from "../src/lib/seed.ts";

const JSONB = new Set(["links", "connections", "slides", "refs", "proposal"]);

const q = (v: unknown, col = ""): string => {
  if (JSONB.has(col)) return `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`;
  if (v === null || v === undefined) return "null";
  if (typeof v === "boolean" || typeof v === "number") return String(v);
  if (Array.isArray(v) && v.every((x) => typeof x === "string")) return `array[${v.map((x) => q(x)).join(",")}]::text[]`;
  if (typeof v === "object") return `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`;
  return `'${String(v).replace(/'/g, "''")}'`;
};

const lines: string[] = ["-- Dados de exemplo (Damatta + duas marcas fictícias). Corre depois de 0001_init.sql.", ""];
for (const table of ["brands", "posts", "comments"] as const) {
  for (const row of SEED[table] as unknown as Record<string, unknown>[]) {
    const cols = Object.keys(row);
    lines.push(`insert into public.${table} (${cols.map((c) => `"${c}"`).join(", ")}) values (${cols.map((c) => q(row[c], c)).join(", ")}) on conflict (id) do nothing;`);
  }
}
console.log(lines.join("\n"));
