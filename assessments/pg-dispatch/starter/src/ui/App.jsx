import {useState,useEffect} from 'react';
import {useResource,Workspace,Metrics} from './Workspace.jsx';
import {ScanPanel} from './ScanPanel.jsx';

export function App(){
  const state=useResource();
  const [depot,setDepot]=useState('ALL');
  const [selected,setSelected]=useState('LX10');
  const [parcels,setParcels]=useState([]);
  useEffect(()=>{state.load('parcels')},[]);
  useEffect(()=>{
    const data=state.record;
    if(!data)return;
    if(Array.isArray(data))setParcels(data);
    else setParcels(previous=>previous.map(p=>p.code===data.code?data:p));
  },[state.record]);

  const visible=parcels.filter(p=>depot==='ALL'||p.depot===depot);
  const parcel=parcels.find(p=>p.code===selected);
  const filter=<select aria-label="Depot" data-testid="depot" value={depot}
    onChange={e=>setDepot(e.target.value)}>
    <option value="ALL">All stations</option><option>PDX</option><option>SEA</option>
  </select>;
  return <Workspace state={state} tools={filter} subtitle="Last-mile handoffs · Pacific Northwest">
    <Metrics items={[
      ['On board',visible.length,'count'],
      ['Out for delivery',visible.filter(p=>p.status==='OUT_FOR_DELIVERY').length,'out'],
      ['Delivered',visible.filter(p=>p.status==='DELIVERED').length,'delivered']
    ]}/>
    <div className="grid"><article className="list">
      <h2>Station manifest</h2>
      {visible.map((row,index)=><div className="row line" key={row.code}>
        <div><strong>{row.code} · {row.destination}</strong>
          <p>{row.depot} · Revision {row.version}</p></div>
        <span className="badge" data-testid={'status-'+row.code}>{row.status}</span>
        <button data-testid={'pick-'+row.code} className={selected===row.code?'selected':''}
          onClick={()=>setSelected(parcels[index].code)}>Select</button>
      </div>)}
    </article>
    {parcel && <ScanPanel key={parcel.code} parcel={parcel} save={body=>state.load('parcels/'+parcel.code,body)}/>}
    </div>
  </Workspace>;
}
