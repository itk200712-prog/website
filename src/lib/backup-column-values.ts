import { SCHEMA_STRUCTURED_COLUMNS } from "@/lib/backup-catalog.generated";

const columnTypes = SCHEMA_STRUCTURED_COLUMNS as Record<string, Record<string, string>>;
const sqlQuote = (text: string) => `'${text.replace(/'/g, "''")}'`;

// PostgreSQL arrays are NOT JSON literals: '["one"]' cannot restore into text[].
function pgArray(values: unknown[]): string {
  return `{${values.map(value => Array.isArray(value) ? pgArray(value) : value === null ? "NULL" : `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")}}`;
}

export function serializeBackupValue(value: unknown, table = "", column = ""): string {
  if (value === null || value === undefined) return "NULL";
  const type = columnTypes[table]?.[column];
  if (/^jsonb?$/.test(type ?? "")) return sqlQuote(JSON.stringify(value));
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (Array.isArray(value) && !/^jsonb?$/.test(type ?? "")) return sqlQuote(pgArray(value));
  return sqlQuote(typeof value === "object" ? JSON.stringify(value) : String(value));
}

function parsePgArray(text: string, type: string): unknown[] {
  let offset = 0;
  const bad = () => new Error(`Invalid ${type} value in backup; import stopped`);
  const scalar = (value: string): unknown => {
    if (/^(?:smallint|integer|int|int2|int4|real|double precision|float4|float8|numeric|decimal)\[\]$/i.test(type)) {
      const number = Number(value); if (!Number.isFinite(number)) throw bad(); return number;
    }
    if (/^(?:boolean|bool)\[\]$/i.test(type)) {
      if (/^(?:true|t)$/i.test(value)) return true;
      if (/^(?:false|f)$/i.test(value)) return false;
      throw bad();
    }
    return value;
  };
  function array(): unknown[] {
    if (text[offset++] !== "{") throw bad();
    const result: unknown[] = [];
    if (text[offset] === "}") { offset++; return result; }
    for (;;) {
      if (text[offset] === "{") result.push(array());
      else {
        let value = "";
        const quoted = text[offset] === '"';
        if (quoted) {
          offset++;
          let closed = false;
          while (offset < text.length) {
            const char = text[offset++];
            if (char === '"') { closed = true; break; }
            if (char === "\\") { if (offset >= text.length) throw bad(); value += text[offset++]; }
            else value += char;
          }
          if (!closed) throw bad();
        } else {
          while (offset < text.length && text[offset] !== "," && text[offset] !== "}") {
            const char = text[offset++];
            if (char === "\\") { if (offset >= text.length) throw bad(); value += text[offset++]; }
            else value += char;
          }
          value = value.trim();
          if (!value) throw bad();
        }
        result.push(!quoted && value === "NULL" ? null : scalar(value));
      }
      const separator = text[offset++];
      if (separator === "}") return result;
      if (separator !== ",") throw bad();
    }
  }
  const result = array();
  if (offset !== text.length) throw bad();
  return result;
}

/** Only schema-declared structured columns are decoded. JSON-looking TEXT settings stay TEXT. */
export function decodeBackupColumnValue(table: string, column: string, value: unknown): unknown {
  if (value === null || typeof value !== "string") return value;
  const type = columnTypes[table]?.[column];
  if (/^jsonb?$/.test(type ?? "")) return JSON.parse(value);
  if (type?.endsWith("[]")) {
    const text = value.trim();
    // Read older app backups too: their SQL used JSON for text[] columns.
    if (text.startsWith("[")) { const parsed: unknown = JSON.parse(text); if (Array.isArray(parsed)) return parsed; }
    return parsePgArray(text, type);
  }
  return value;
}
