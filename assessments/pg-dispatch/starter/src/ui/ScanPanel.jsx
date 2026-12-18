import {useState} from 'react';

export function ScanPanel({parcel,save}){
  const [minute,setMinute]=useState(600);
  const next=parcel.status==='IN_TRANSIT'?'OUT_FOR_DELIVERY':'DELIVERED';
  const done=parcel.status==='DELIVERED';
  return <article>
    <p>Scan destination</p>
    <h2 data-testid="selected">{parcel.code}</h2>
    <span className="badge">{parcel.status}</span>
    <p className="line">Last scan · minute {parcel.minute}</p>
    <label>Minute since midnight
      <input type="number" data-testid="minute" value={minute} onChange={e=>setMinute(e.target.value)}/>
    </label>
    <button className="primary" disabled={done} data-testid="advance"
      onClick={()=>save({status:next,minute:Number(minute),version:parcel.version ? parcel.version + 1 : 0})}>
      {done?'Completed':next==='DELIVERED'?'Confirm delivery':'Send for delivery'}
    </button>
  </article>;
}
