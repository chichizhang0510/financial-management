import { parseUsdToCents } from "@/domain/money";

export type CsvKind = "checking" | "credit";

export type ParsedCsvRow = {
  line: number;
  date: string;
  name: string;
  amountBankCents: number;
};

export type ParsedCsvFile = {
  kind: CsvKind;
  mask: string | null;
  endingBalanceCents: number | null;
  rows: ParsedCsvRow[];
  failed: Array<{ line: number; error: string }>;
};

export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === ",") {
      out.push(current.trim());
      current = "";
    } else if (ch === '"') {
      inQuotes = true;
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[.\s]+/g, " ").trim();
}

function isHeaderRow(cells: string[]): boolean {
  const names = cells.map(normalizeHeader);
  const hasDate = names.some((name) => name === "date" || name === "posted date" || name === "transaction date");
  const hasAmount = names.some((name) => name === "amount" || name === "amt");
  const hasName = names.some((name) => name === "description" || name === "name" || name === "payee" || name === "memo");
  return hasDate && hasAmount && hasName;
}

function columnIndex(headers: string[], candidates: string[]): number {
  const normalized = headers.map(normalizeHeader);
  for (const candidate of candidates) {
    const idx = normalized.indexOf(candidate);
    if (idx >= 0) return idx;
  }
  return -1;
}

export function parseBankDate(raw: string): string {
  const value = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(value);
  if (!us) throw new Error("bad_date");
  const year = us[3].length === 2 ? `20${us[3]}` : us[3];
  return `${year}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
}

function detectMask(text: string): string | null {
  const patterns = [
    /account(?:\s+number)?[:\s]+(?:x+|\*+)?(\d{4})\b/i,
    /\bxxxx(\d{4})\b/i,
    /\bending in\s+(\d{4})\b/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match) return match[1];
  }
  return null;
}

function detectEndingBalance(text: string): number | null {
  const match =
    /ending balance as of [^,]*,+\s*"?(-?\$?[\d,]+(?:\.\d{2})?)/i.exec(text) ??
    /current balance[:\s]+"?(-?\$?[\d,]+(?:\.\d{2})?)/i.exec(text);
  if (!match) return null;
  try {
    return parseUsdToCents(match[1]);
  } catch {
    return null;
  }
}

export function parseBoaCsv(text: string): ParsedCsvFile {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  let headerIndex = -1;
  let headers: string[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i]?.trim()) continue;
    const cells = parseCsvLine(lines[i]);
    if (isHeaderRow(cells)) {
      headerIndex = i;
      headers = cells;
      break;
    }
  }
  if (headerIndex < 0) {
    throw new Error("missing_header");
  }

  const dateIdx = columnIndex(headers, ["posted date", "transaction date", "date"]);
  const nameIdx = columnIndex(headers, ["payee", "description", "name", "memo"]);
  const amountIdx = columnIndex(headers, ["amount", "amt"]);
  const balanceIdx = columnIndex(headers, ["running bal", "running balance", "balance"]);
  const kind: CsvKind =
    columnIndex(headers, ["posted date", "reference number", "payee"]) >= 0 && balanceIdx < 0
      ? "credit"
      : "checking";

  const rows: ParsedCsvRow[] = [];
  const failed: Array<{ line: number; error: string }> = [];
  let latestBalanceDate = "";
  let lastBalance: number | null = null;
  for (let i = headerIndex + 1; i < lines.length; i += 1) {
    const raw = lines[i];
    if (!raw?.trim()) continue;
    const cells = parseCsvLine(raw);
    if (cells.every((cell) => !cell)) continue;
    const lineNumber = i + 1;
    try {
      const date = parseBankDate(cells[dateIdx] ?? "");
      const name = (cells[nameIdx] ?? "").trim();
      if (!name) throw new Error("bad_description");
      const amountBankCents = parseUsdToCents(cells[amountIdx] ?? "");
      rows.push({ line: lineNumber, date, name, amountBankCents });
      if (balanceIdx >= 0 && cells[balanceIdx]) {
        const balance = parseUsdToCents(cells[balanceIdx]);
        if (date >= latestBalanceDate) {
          latestBalanceDate = date;
          lastBalance = balance;
        }
      }
    } catch (err) {
      failed.push({
        line: lineNumber,
        error: err instanceof Error ? err.message : "bad_row",
      });
    }
  }

  const preamble = lines.slice(0, headerIndex).join("\n");
  return {
    kind,
    mask: detectMask(text),
    endingBalanceCents: detectEndingBalance(preamble) ?? lastBalance,
    rows,
    failed,
  };
}
