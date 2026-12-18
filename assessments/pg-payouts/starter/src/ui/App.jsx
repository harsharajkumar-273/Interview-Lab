import {useEffect} from 'react';
import {Workspace, Metrics, useResource} from './Workspace.jsx';
import {ReleasePanel, money} from './ReleasePanel.jsx';

const merchants={north:'Northstar', june:'Juniper', oak:'Oak & Ink', pine:'Pine Market'};
export function App() {
  const state=useResource();
  const statement=state.record;
  useEffect(()=>{state.load('settlements/north')},[]);
  const picker=<select data-testid="seller" aria-label="Merchant" disabled={state.busy}
      value={statement?.merchant || 'north'} onChange={event=>state.load('settlements/'+event.target.value)}>
    {Object.entries(merchants).map(([id,name])=><option key={id} value={id}>{name}</option>)}
  </select>;
  return <Workspace state={state} tools={picker} subtitle="Reconcile captured sales before releasing a transfer.">
    {statement && <>
      <Metrics items={[
        ['Available',money(statement.availableCents),'available'],
        ['Transferred',money(statement.transferredCents),'sent'],
        ['Sale lines',statement.lines.length,'count']
      ]}/>
      <div className="grid"><article className="list">
        <h2>Statement · {merchants[statement.merchant]}</h2>
        <table><thead><tr><th>Sale</th><th>State</th><th>Gross</th><th>Refunds</th><th>Net</th></tr></thead>
          <tbody>{statement.lines.map(row=><tr key={row.id}>
            <td>#{row.id}</td><td><span className="badge" data-testid={'state-'+row.id}>{row.state}</span></td>
            <td>{money(row.gross)}</td><td>{money(row.refunded)}</td><td>{money(row.gross-row.refunded)}</td>
          </tr>)}</tbody>
        </table></article>
        <ReleasePanel statement={statement} release={()=>state.load('settlements/'+statement.merchant,{reference:crypto.randomUUID()})}/>
      </div>
    </>}
  </Workspace>;
}
