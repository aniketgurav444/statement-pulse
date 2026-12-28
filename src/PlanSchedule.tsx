import type { CashBufferAlert, DueProjection } from "./engine/analysis";

interface PlanScheduleProps {
  dues: DueProjection[];
  alerts?: CashBufferAlert[];
  formatAmount: (amount: number) => string;
  showDaysUntilDue?: boolean;
  now?: Date;
}

/** Each instance owns its native details elements; changing tabs unmounts them. */
export default function PlanSchedule({ dues, alerts = [], formatAmount, showDaysUntilDue = false, now = new Date() }: PlanScheduleProps) {
  return <>{dues.map((due, index) => {
    const label = due.description?.trim() || due.aliases?.find(alias => alias.trim())?.trim() || "Recurring payment";
    return <div className="due" key={`${due.dueDate}-${due.sourceIds.join("-")}-${index}`}>
      <div className="due-description"><b>{label}</b>
        {due.aliases && due.aliases.length > 1 && <details><summary>{due.aliases.length} narration variants</summary>{due.aliases.map((alias, aliasIndex) => <p key={`${aliasIndex}-${alias}`}>{alias}</p>)}</details>}
        <p>{due.dueDate}{showDaysUntilDue && ` · ${Math.ceil((new Date(`${due.dueDate}T00:00:00`).valueOf() - now.valueOf()) / 864e5)} days until due`}</p>
      </div>
      <strong>{formatAmount(due.amount)}</strong>
      {alerts.some(alert => alert.dueDate === due.dueDate && alert.amount === due.amount) && <span className="warning">Cash buffer low</span>}
    </div>;
  })}</>;
}
