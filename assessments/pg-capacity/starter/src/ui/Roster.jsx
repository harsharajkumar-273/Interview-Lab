import {useMemo,useState} from 'react';

export function Roster({session,cancel}){
  const [query,setQuery]=useState('');
  const rows=useMemo(()=>session.bookings.filter(b=>
    b.name.toLowerCase().includes(query.toLowerCase())
  ),[session.code,query]);

  return <article className="list">
    <div className="row">
      <h2>Participants</h2>
      <input type="search" aria-label="Find participant" placeholder="Find participant" value={query}
        onChange={e=>setQuery(e.target.value)}/>
    </div>
    {rows.map(row=><div key={row.id} className="line row">
      <div><b>{row.name}</b><p>Priority {row.priority}</p></div>
      <span className="badge" data-testid={'state-'+row.id}>{row.status}</span>
      <button data-testid={'cancel-'+row.id} disabled={row.status==='CANCELLED'}
        onClick={()=>cancel(row.id)}>Cancel</button>
    </div>)}
  </article>;
}
