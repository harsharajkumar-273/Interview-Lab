import {useEffect} from 'react';
import {Workspace, Metrics, useResource} from './Workspace.jsx';
import {Roster} from './Roster.jsx';

export function App(){
  const state=useResource();
  const session=state.record;
  useEffect(()=>{state.load('workshops/print')},[]);
  const filter=<select aria-label="Workshop" data-testid="workshop" value={session?.code||'print'}
     disabled={state.busy} onChange={e=>state.load('workshops/'+e.target.value)}>
    <option value="print">Printmaking</option>
    <option value="clay">Wheel throwing</option>
    <option value="glass">Glasswork</option>
  </select>;
  return <Workspace state={state} tools={filter} subtitle="Studio classes · October session">
    {session && <>
      <Metrics items={[
        ['Confirmed',session.occupied+' / '+session.capacity,'occupancy'],
        ['On waitlist',session.waiting,'waiting'],
        ['Roster changes',session.changes,'changes']
      ]}/>
      <div className="grid">
        <Roster session={session} cancel={bookingId=>state.load('workshops/'+session.code,{bookingId})}/>
        <article>
          <span className="badge">WAITLIST POLICY</span>
          <h2 className="line">{session.title}</h2>
          <p className="line">When a confirmed seat opens, offer it to the highest priority member in the queue.</p>
          <p className="line">Earlier requests win a tie. A waitlist withdrawal leaves confirmed bookings untouched.</p>
        </article>
      </div>
    </>}
  </Workspace>;
}
