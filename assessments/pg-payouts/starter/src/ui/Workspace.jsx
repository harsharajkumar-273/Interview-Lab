import {useEffect, useState} from 'react';
import {request} from './api.js';

export function useResource() {
  const [record,setRecord]=useState(null);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  const [log,setLog]=useState([]);

  async function load(path,body) {
    setBusy(true);
    setError('');
    try {
      const data=await request(path,body);
      setRecord(data);
      setLog(history=>[{path,body,response:data},...history].slice(0,12));
    } catch(e) {
      setError(e.message);
      setLog(history=>[{path,body,error:e.message},...history].slice(0,12));
    } finally {
      setBusy(false);
    }
  }
  return {record,busy,load,error,log};
}

export function Workspace({state,subtitle,children,tools}) {
  const {record,busy,error,log}=state;
  return <>
    <header><b><i>◫</i> Ledgerline</b><span>Operations</span><small>● &nbsp; {busy?'Syncing':'Connected'}</small></header>
    <main data-ready={!busy}>
      <section className="head"><div><h1>Merchant settlements</h1><p>{subtitle}</p></div>{tools}</section>
      {error && <div className="error" data-testid="error">{error}</div>}
      <fieldset disabled={busy}>{record && children}</fieldset>
      <details><summary>Request log · {log.length}</summary>
        {log.map((entry,i)=><details key={i}><summary>{entry.body?'POST':'GET'} /api/{entry.path}</summary>
          <pre>{JSON.stringify(entry,null,2)}</pre></details>)}
      </details>
    </main>
  </>;
}

export function Metrics({items}) {
  return <section className="metrics">{items.map(([title,value,key])=>
    <article key={key}><p>{title}</p><strong data-testid={key}>{value}</strong></article>
  )}</section>;
}
