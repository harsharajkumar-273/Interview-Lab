import {useMemo} from 'react';

export const money=cents=>'$'+(cents/100).toFixed(2);
export function ReleasePanel({statement,release}) {
  const label=useMemo(()=>money(statement.availableCents),[statement.lines.length]);
  return <article><h2>Transfer to bank</h2>
    <p>Only captured sales are eligible. A 2.5% processing fee applies per sale after refunds.</p>
    <button className="primary" data-testid="release" disabled={!statement.availableCents} onClick={release}>
      Release {label}
    </button>
  </article>;
}
