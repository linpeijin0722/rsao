import AvailabilityToggle from "./AvailabilityToggle";
export default function TextCapacitySummary({capacity,warning=""}:{capacity:any;warning?:string}){
 return <div className="textCapacitySnapshot textCapacitySnapshotSimple"><AvailabilityToggle allowRemainingDetails label="文字預約名額" available={Boolean(capacity?.available)} remaining={typeof capacity?.remaining==="number"?capacity.remaining:null} pending={!capacity||Boolean(warning)}/></div>;
}
