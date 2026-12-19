import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { Pie, PieChart, Cell, ResponsiveContainer, Tooltip as RechartsTooltip } from "recharts";
import { categorize, deduplicateSelfTransfers, detectEarlyMonthIncome, detectRecurringMandates, projectMandates, taxTags } from "./engine";
import { syntheticDemoTransactions } from "./fixtures/demo";
import { importStatementFile, type FileImportResult } from "./importing/statements";
import { loadTransactions, saveTransactions } from "./storage/transactions";
import type { Bank, NormalizedTransaction } from "./types/transaction";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const colors = ["#0f766e", "#2563eb", "#d97706", "#db2777", "#7c3aed", "#64748b", "#0891b2"];
const Tooltip = RechartsTooltip as ComponentType<{ formatter?: (value: number | string | undefined) => string }>;
const today = () => new Date().toISOString().slice(0, 10);
const dateAgo = (days: number) => { const value = new Date(); value.setDate(value.getDate() - days); return value.toISOString().slice(0, 10); };

export default function App() {
  const [items, setItems] = useState<NormalizedTransaction[]>([]);
  const [statuses, setStatuses] = useState<FileImportResult[]>([]);
  const [bank, setBank] = useState<"ALL" | Bank>("ALL"); const [period, setPeriod] = useState("30");
  const [view, setView] = useState<"categories" | "transactions">("categories"); const [insight, setInsight] = useState<"emi" | "tax">("emi");
  const [search, setSearch] = useState(""); const [drop, setDrop] = useState(false); const [goal, setGoal] = useState("100000"); const [deadline, setDeadline] = useState(""); const [cut, setCut] = useState("10");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { loadTransactions().then(setItems).catch(() => setStatuses([{ fileName: "Storage", transactions: [], message: "Local storage is unavailable in this browser.", tone: "error" }])); }, []);
  const persist = async (next: NormalizedTransaction[]) => { setItems(next); await saveTransactions(next); };
  /** Shared by the picker and drop zone; preserves old records and dedupes each source-row hash. */
  const importFiles = async (files: FileList | File[]) => {
    const results: FileImportResult[] = [];
    let next = items;
    const known = new Set(next.map(item => item.id));
    for (const file of Array.from(files)) {
      const result = await importStatementFile(file);
      const additions = result.transactions.filter(item => !known.has(item.id));
      additions.forEach(item => known.add(item.id));
      next = [...next, ...additions];
      if (result.tone === "success" && additions.length !== result.transactions.length) result.message = `${additions.length} new rows imported (${result.transactions.length - additions.length} duplicate rows skipped)`;
      results.push(result);
    }
    if (results.some(result => result.transactions.length)) await persist(next);
    setStatuses(results);
  };
  const filtered = useMemo(() => items.filter(item => {
    if (bank !== "ALL" && item.bank !== bank) return false;
    if (period === "30") return item.date >= dateAgo(30);
    if (period === "month") return item.date.slice(0, 7) === today().slice(0, 7);
    return true;
  }), [items, bank, period]);
  const transferIds = useMemo(() => deduplicateSelfTransfers(filtered).excludedTransactionIds, [filtered]);
  const visible = filtered.filter(item => !transferIds.has(item.id));
  const kpis = useMemo(() => {
    const inflow = visible.filter(item => item.kind === "credit").reduce((sum, item) => sum + item.amount, 0);
    const outflow = visible.filter(item => item.kind === "debit").reduce((sum, item) => sum + item.amount, 0);
    const investments = visible.filter(item => categorize(item).category === "Investments").reduce((sum, item) => sum + item.amount, 0);
    return { inflow, outflow, investments, cashflow: inflow - outflow };
  }, [visible]);
  const categoryData = useMemo(() => Object.entries(visible.filter(item => item.kind === "debit").reduce<Record<string, number>>((all, item) => { const name = categorize(item).category; all[name] = (all[name] ?? 0) + item.amount; return all; }, {})).map(([name, value]) => ({ name, value })), [visible]);
  const income = detectEarlyMonthIncome(items); const mandates = detectRecurringMandates(items); const balance = Math.max(0, ...items.map(item => item.balance ?? 0)); const projections = projectMandates(mandates, today(), 90, balance);
  const searchable = visible.filter(item => `${item.description} ${item.bank}`.toLowerCase().includes(search.toLowerCase())).sort((a, b) => b.date.localeCompare(a.date));
  const discretionary = visible.filter(item => ["Food & Dining", "Shopping (Online & Offline)", "Fund Transfers & Withdrawals"].includes(categorize(item).category)).reduce((sum, item) => sum + item.amount, 0);
  const months = deadline ? Math.max(1, Math.ceil((new Date(`${deadline}T00:00:00`).valueOf() - Date.now()) / 2.628e9)) : 12;
  const monthlySweep = Math.max(0, Number(goal) / months - discretionary * Number(cut) / 100 / months);
  return <main className="shell">
    <header><div><p className="eyebrow">PRIVATE · ON DEVICE</p><h1>Statement<span>Pulse</span></h1><p className="muted">Multi-bank statement clarity, without uploads.</p></div><button className="demo" onClick={() => { const data = syntheticDemoTransactions(); void persist(data); setStatuses([{ fileName: "Synthetic demo", transactions: data, message: "Demo data loaded locally", tone: "success" }]); }}>Load Synthetic Demo Data</button></header>
    <section className={`importer ${drop ? "dragging" : ""}`} onDragOver={event => { event.preventDefault(); setDrop(true); }} onDragLeave={() => setDrop(false)} onDrop={event => { event.preventDefault(); setDrop(false); void importFiles(event.dataTransfer.files); }}>
      <div><strong>Drop one or more statements here</strong><p>.xls, .xlsx, or .csv — parsed only in your browser.</p></div><button onClick={() => input.current?.click()}>Choose file</button>
      <input ref={input} type="file" accept=".xls,.xlsx,.csv" multiple hidden onChange={event => { if (event.target.files) void importFiles(event.target.files); event.currentTarget.value = ""; }}/>
    </section>
    {statuses.length > 0 && <div className="import-statuses" aria-live="polite">{statuses.map((status, index) => <p className={`status ${status.tone}`} key={`${status.fileName}-${index}`}><b>{status.fileName}</b><span>{status.message}</span></p>)}</div>}
    <section className="controls"><label>Account<select value={bank} onChange={event => setBank(event.target.value as "ALL" | Bank)}><option value="ALL">All Accounts</option><option value="SBI">SBI</option><option value="ICICI">ICICI</option><option value="HDFC">HDFC</option><option value="SARASWAT">Saraswat</option></select></label><label>Timeframe<select value={period} onChange={event => setPeriod(event.target.value)}><option value="30">Last 30 Days</option><option value="month">This Month</option><option value="all">All Time</option></select></label></section>
    <section className="kpis">{[["Inflow", kpis.inflow, "good"], ["Outflow", kpis.outflow, "bad"], ["Cashflow", kpis.cashflow, kpis.cashflow >= 0 ? "good" : "bad"], ["Investments", kpis.investments, "ink"]].map(([label, value, tone]) => <article key={String(label)}><p>{label}</p><strong className={String(tone)}>{money.format(Number(value))}</strong></article>)}</section>
    <section className="panel analysis"><div className="section-head"><div><p className="eyebrow">SPEND ANALYSIS</p><h2>Where your money went</h2></div><div className="segmented"><button className={view === "categories" ? "active" : ""} onClick={() => setView("categories")}>Categories</button><button className={view === "transactions" ? "active" : ""} onClick={() => setView("transactions")}>Transactions</button></div></div>
      {view === "categories" ? <div className="chart-wrap"><ResponsiveContainer width="100%" height={220}><PieChart><Pie data={categoryData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={86} paddingAngle={3}>{categoryData.map((_, index) => <Cell key={index} fill={colors[index % colors.length]}/>)}</Pie><Tooltip formatter={value => money.format(Number(Array.isArray(value) ? value[0] : value ?? 0))}/></PieChart></ResponsiveContainer><div className="breakdown">{categoryData.length ? categoryData.map((row, index) => <div key={row.name}><i style={{ background: colors[index % colors.length] }}/><span>{row.name}</span><b>{money.format(row.value)}</b><small>{kpis.outflow ? Math.round(row.value / kpis.outflow * 100) : 0}%</small></div>) : <p className="muted">Import a statement or load the demo to see your spending mix.</p>}</div></div> : <><input className="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search transactions or banks"/>{searchable.map(item => <div className="transaction" key={item.id}><div><b>{item.description}</b><p>{item.date} · <em>{item.bank}</em> {transferIds.has(item.id) && <mark>Self-transfer</mark>}</p></div><strong className={item.kind}>{item.kind === "credit" ? "+" : "−"}{money.format(item.amount)}</strong></div>)}</>}</section>
    <section className="panel insights"><div className="section-head"><div><p className="eyebrow">INSIGHTS</p><h2>Plan ahead</h2></div><div className="segmented"><button className={insight === "emi" ? "active" : ""} onClick={() => setInsight("emi")}>EMIs & Bills</button><button className={insight === "tax" ? "active" : ""} onClick={() => setInsight("tax")}>Tax & Goals</button></div></div>
      {insight === "emi" ? <><p className="muted">Early-month income detected: <b>{money.format(income.reduce((sum, item) => sum + item.amount, 0))}</b>{period !== "all" && <small className="scope-label">(All imported data)</small>}</p>{projections.dues.length ? projections.dues.map(due => <div className="due" key={`${due.dueDate}-${due.amount}`}><div><b>{due.dueDate}</b><p>{Math.ceil((new Date(`${due.dueDate}T00:00:00`).valueOf() - Date.now()) / 864e5)} days until due</p></div><strong>{money.format(due.amount)}</strong>{projections.alerts.some(alert => alert.dueDate === due.dueDate && alert.amount === due.amount) && <span className="warning">Cash buffer low</span>}</div>) : <p className="muted">Recurring NACH/ACH/CMP payments appear after at least two matching cycles.</p>}</> : <div className="goal"><p>Tax flags</p>{visible.flatMap(item => taxTags(item).map(tag => <div className="flag" key={`${item.id}-${tag.label}`}><b>{tag.label}</b><span>{tag.status}</span></div>))}<hr/><h3>Goal savings planner</h3><label>Target amount<input type="number" value={goal} onChange={event => setGoal(event.target.value)}/></label><label>Deadline<input type="date" value={deadline} onChange={event => setDeadline(event.target.value)}/></label><label>Discretionary cut (%)<input type="number" min="0" max="100" value={cut} onChange={event => setCut(event.target.value)}/></label><p className="sweep">Required monthly sweep <b>{money.format(monthlySweep)}</b></p></div>}</section>
  </main>;
}
