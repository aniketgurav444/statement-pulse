import { useState, type FormEvent } from "react";
import * as XLSX from "xlsx";
import { detectColumnMapping, worksheetRows, type ColumnMapping, type DateOrder } from "./parsers";
import { finishMappedImport, type FileImportResult, type PendingMapping } from "./importing/statements";

export default function ColumnMapper({ fileName, pending, onComplete, onCancel }: { fileName: string; pending: PendingMapping; onComplete: (result: FileImportResult) => void; onCancel: () => void }) {
  const firstSheet = pending.suggested?.sheet ?? pending.workbook.SheetNames[0];
  const [sheet, setSheet] = useState(firstSheet);
  const [headerRow, setHeaderRow] = useState((pending.suggested?.headerRow ?? 0) + 1);
  const [order, setOrder] = useState<DateOrder>(pending.suggested?.dateOrder ?? "DMY");
  const [columns, setColumns] = useState({ date: pending.suggested?.date ?? -1, narration: pending.suggested?.narration ?? -1, debit: pending.suggested?.debit ?? -1, credit: pending.suggested?.credit ?? -1, amount: pending.suggested?.amount ?? -1, direction: pending.suggested?.direction ?? -1, balance: pending.suggested?.balance ?? -1, reference: pending.suggested?.reference ?? -1 });
  const [error, setError] = useState("");
  const rows = worksheetRows(pending.workbook, sheet);
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const labels = rows[headerRow - 1] ?? [];
  const chooseSheet = (value: string) => { setSheet(value); const suggestion = detectColumnMapping(worksheetRows(pending.workbook, value), value); setHeaderRow((suggestion?.headerRow ?? 0) + 1); setColumns({ date: suggestion?.date ?? -1, narration: suggestion?.narration ?? -1, debit: suggestion?.debit ?? -1, credit: suggestion?.credit ?? -1, amount: suggestion?.amount ?? -1, direction: suggestion?.direction ?? -1, balance: suggestion?.balance ?? -1, reference: suggestion?.reference ?? -1 }); };
  const field = (label: string, key: keyof typeof columns) => <label>{label}<select value={columns[key]} onChange={event => setColumns(current => ({ ...current, [key]: Number(event.target.value) }))}><option value={-1}>Not mapped</option>{Array.from({ length: width }, (_, index) => <option key={index} value={index}>{XLSX.utils.encode_col(index)}{labels[index] ? ` — ${String(labels[index]).slice(0, 65)}` : ""}</option>)}</select></label>;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!Number.isInteger(headerRow) || headerRow < 1 || headerRow > rows.length || columns.date < 0 || columns.narration < 0 || !((columns.debit >= 0 && columns.credit >= 0 && columns.amount < 0 && columns.direction < 0) || (columns.amount >= 0 && columns.debit < 0 && columns.credit < 0))) { setError("Choose a valid header row, date and narration, plus either debit/credit or an amount column (optionally with DR/CR)."); return; }
    const mapped = Object.values(columns).filter(index => index >= 0); if (new Set(mapped).size !== mapped.length) { setError("Map each column to at most one field."); return; }
    const optional = (index: number) => index < 0 ? undefined : index;
    const mapping: ColumnMapping = { sheet, headerRow: headerRow - 1, date: columns.date, narration: columns.narration, debit: optional(columns.debit), credit: optional(columns.credit), amount: optional(columns.amount), direction: optional(columns.direction), balance: optional(columns.balance), reference: optional(columns.reference), dateOrder: order };
    onComplete(finishMappedImport(fileName, pending, mapping));
  };
  return <form className="column-mapper" onSubmit={submit}><h3>Map columns: {fileName}</h3><p>Preview headers only. Your statement stays in this browser session. For a signed amount without a DR/CR column, negative means debit and positive means credit.</p><label>Worksheet<select value={sheet} onChange={event => chooseSheet(event.target.value)}>{pending.workbook.SheetNames.map((name, index) => <option value={name} key={name}>Sheet {index + 1}</option>)}</select></label><label>Header row (1-based)<input type="number" min={1} max={Math.max(1, rows.length)} value={headerRow} onChange={event => setHeaderRow(Number(event.target.value))}/></label><label>Date order<select value={order} onChange={event => setOrder(event.target.value as DateOrder)}><option value="DMY">Day / Month / Year</option><option value="MDY">Month / Day / Year</option><option value="YMD">Year / Month / Day</option></select></label>{field("Date", "date")}{field("Narration", "narration")}{field("Debit / withdrawal", "debit")}{field("Credit / deposit", "credit")}{field("Signed amount", "amount")}{field("DR/CR direction (optional)", "direction")}{field("Running balance (optional)", "balance")}{field("Reference (optional)", "reference")}{error && <p role="alert">{error}</p>}<div><button type="submit">Import mapped rows</button> <button type="button" onClick={onCancel}>Cancel</button></div></form>;
}
