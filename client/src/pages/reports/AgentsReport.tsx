import { useEffect, useRef, useState } from 'react';
import { Bookmark, ChartColumn, Copy, Download, Ellipsis, Expand, MessageSquareText, Search, Timer, Users, X } from 'lucide-react';
import type { ApiSchemas } from '../../api/client';
import css from './AgentsReport.module.css';

type Row = ApiSchemas['AgentReportRowDto'];
const fields = { sprint: 'Sprint', kind: 'Work type', assignee: 'Work item assignee', team: 'Team' };
type Field = keyof typeof fields;
type Filters = Partial<Record<Field, { exclude: boolean; values: string[] }>>;
const keys = Object.keys(fields) as Field[];
const unique = (values: string[]) => [...new Set(values)];
const mean = (values: number[]) => values.length ? values.reduce((a,b) => a+b,0) / values.length : null;
const number = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 3 });
type Point = [string, number];
function series(rows: Row[], field: Field, value: (r: Row) => number | null, count = false) {
  const groups = new Map<string, number[]>();
  for (const r of rows) {
    const v = value(r);
    if (v === null) continue;
    if (!groups.has(r[field])) groups.set(r[field], []);
    groups.get(r[field])!.push(v);
  }
  return Array.from(groups, ([k,v]): Point => [k, count ? v.length : mean(v)!]);
}

function Mark() {
  return <span aria-hidden className={css.mark}><svg viewBox="0 0 20 20" fill="white">
    <path d="M4 3h13v12l-4-3V7H8zM2 8h9v9l-4-3v-3H5z"/>
  </svg></span>;
}

function Plot({ points, mode, unit, axis }: { axis: string; points: Point[]; mode: string; unit: string }) {
  const max = Math.max(1, ...points.map(p => Math.ceil(p[1])));
  if (!points.length) return <div className={css.empty}><div><ChartColumn size={18}/><strong>No data available</strong>Try adjusting the dashboard or the widget filters.</div></div>;
  if (mode === 'horizontal') return <div className={css.horizontal}>
    {points.map(([label,v]) => <div key={label}><span title={label}>{label}</span><i style={{width: 100*v/max+'%'}}/><small>{number(v)}</small></div>)}
    <center>{unit}</center>
  </div>;
  const line = mode === 'line';
  const x = (i: number) => line && points.length > 1 ? i*100/(points.length-1) : (i+.5)*100/points.length;
  const y = (n: number) => 96 - 90*n/max;
  return <div className={css.plot}>
    <b>{unit}</b>
    <div className={css.graph}>
      {[0, .5, 1].map(t => <div className={css.tick} key={t} style={{top:y(t*max)+'%'}}><span>{number(t*max)}</span></div>)}
      <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {line && <polyline fill="none" stroke="currentColor" strokeWidth="1.7" vectorEffect="non-scaling-stroke" points={points.map(([,v],i)=>x(i)+','+y(v)).join(' ')}/>}
      </svg>
      {points.map(([label,v],i) => <div key={label}>
        <span className={css.value} style={{left:x(i)+'%',top:y(v)+'%'}} title={String(v)}>{number(v)}</span>
        <i title={label+' · '+number(v)} className={line ? css.dot : css.bar} style={{left:x(i)+'%',top:y(v)+'%',...(!line && {width:75/points.length+'%',height:96-y(v)+'%'})}}/>
        <span className={css.caption} title={label+' · '+number(v)} style={{left:x(i)+'%',width:95/points.length+'%'}}>{label}</span>
      </div>)}
    </div>
    <strong>{axis}</strong>
  </div>;
}

function Widget({ axis, title, description, points, mode = 'line', unit = 'Count of work items', wide = false }: {
  axis: string; title: string; description: string; points: Point[]; mode?: string; unit?: string; wide?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [table,setTable] = useState(false);
  const body = table && points.length ? <div className={css.horizontal}><table><thead><tr><th>{axis}</th><th>{unit}</th></tr></thead>
    <tbody>{points.map(([k,v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table></div> :
    <Plot points={points} mode={mode} unit={unit} axis={axis}/>;
  return <article className={wide ? css.wide : css.card}>
    <h3><Mark/>{title}</h3><p>{description}</p>
    <div className={css.tools}>
      <button title="Expand chart" onClick={()=>dialog.current?.showModal()}><Expand size={16}/></button>
      <a title="Download data" href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify({title,axis,unit,points},null,2))} download={title+'.json'}><Download size={16}/></a>
      <button title={table?'Show chart':'Show data table'} onClick={()=>setTable(!table)}><Ellipsis size={16}/></button>
    </div>
    {body}
    <dialog ref={dialog} aria-label={title}><button title="Close" onClick={()=>dialog.current?.close()}><X size={18}/></button><h3>{title}</h3>{body}</dialog>
  </article>;
}

export function AgentsReport({rows, scrum = true}: {rows: Row[]; scrum?: boolean}) {
  const [filters,setFilters] = useState<Filters>({});
  const [open,setOpen] = useState<Field>();
  const [search,setSearch] = useState('');
  const [edit,setEdit] = useState(false);
  const [hidden,setHidden] = useState<number[]>([]);
  const [copied,setCopied] = useState(false);
  const toolbar = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const close = (e: PointerEvent) => { if (!toolbar.current?.contains(e.target as Node)) setOpen(undefined); };
    document.addEventListener('pointerdown',close);
    return ()=>document.removeEventListener('pointerdown',close);
  },[]);
  const selected = rows.filter(r=>keys.every(k=>{
    const f = filters[k];
    return !f?.values.length || f.values.includes(r[k]) !== f.exclude;
  }));
  const done = selected.filter(r=>r.completed);
  const cycle = mean(done.flatMap(r=>r.cycle === null ? [] : [r.cycle]));
  const statuses = unique(selected.flatMap(r=>Object.keys(r.days))).map((s): Point =>
    [s,mean(selected.flatMap(r=>Object.hasOwn(r.days,s) ? [r.days[s]] : []))!]);
  const group = scrum ? 'sprint' : 'kind';
  const axis = fields[group];
  const widgets = [
    {title:'Cycle time', description:'First in progress to resolution, excluding items without valid timestamps.', points:series(done,group,r=>r.cycle), unit:'Average cycle time (days)', wide:true, axis},
    {title:'Completed work', description:'Items currently in a final status by '+axis.toLowerCase()+'.', points:series(done,group,()=>1,true),mode:'bar',wide:true, axis},
    {title:'Bug resolution',description:'Creation to resolution for completed bugs.',points:series(done.filter(r=>/bug/i.test(r.kind)),group,r=>r.lead),unit:'Average lead time (days)', axis},
    {title:'Time in status',description:'Average total time per item that entered each status.',points:statuses,mode:'horizontal',unit:'Average time in status (days)',axis:'Status'},
    {title:'Work types',description:'All matching items by work type.',points:series(selected,'kind',()=>1,true),mode:'horizontal',axis:'Work type'},
  ];
  return <section className={css.root} aria-label="Board activity">
    <div className={css.heading}><h2>Board activity</h2>
      <button title="Copy report link" onClick={async()=>{try {await navigator.clipboard.writeText(location.href);setCopied(true);} catch {window.prompt('Report link',location.href);}}}>{copied?'Copied':<Copy size={16}/>}</button>
      <button onClick={()=>setEdit(!edit)}>{edit?'Done':'Edit'}</button>
      <button title="Print report" onClick={()=>window.print()}><Ellipsis size={18}/></button>
    </div>
    {edit && <div className={css.edit}>{widgets.map((w,i)=><label key={i}><input type="checkbox" checked={!hidden.includes(i)} onChange={()=>setHidden(hidden.includes(i)?hidden.filter(n=>n!==i):[...hidden,i])}/>{w.title}</label>)}</div>}
    <div className={css.toolbar} ref={toolbar} onKeyDown={e=>{if(e.key==='Escape') setOpen(undefined);}}>
      <div className={css.group}><Mark/>
      {keys.filter(k=>scrum || k!=='sprint').map(k=>{
        const f = filters[k] ?? {values:[],exclude:false};
        const update = (values:string[],exclude=f.exclude)=>setFilters({...filters,[k]:{values,exclude}});
        const options = unique(rows.map(r=>r[k])).filter(v=>v.toLowerCase().includes(search.toLowerCase()));
        return <div key={k} className={css.filter}>
          <button aria-expanded={open===k} data-on={open===k || !!f.values.length} onClick={()=>{setSearch('');setOpen(open===k?undefined:k);}}>{fields[k]}{f.values.length ? ' ('+f.values.length+')':''}</button>
          {open===k && <div className={css.menu}>
            <strong>Filtered on</strong><span>{fields[k]}</span>
            <div><select aria-label="Operator" value={f.exclude?'!=':'='} onChange={e=>update(f.values,e.target.value==='!=')}><option>=</option><option value="!=">≠</option></select>
              <label><Search size={17}/><input autoFocus placeholder="Search" aria-label="Search" value={search} onChange={e=>setSearch(e.target.value)}/></label></div>
            {options.map(v=><label key={v}><input type="checkbox" checked={f.values.includes(v)} onChange={()=>update(f.values.includes(v)?f.values.filter(a=>a!==v):[...f.values,v])}/>{v}</label>)}
            {!options.length && <p>No matches</p>}
          </div>}
        </div>;
      })}</div>
      <button onClick={()=>{setFilters({});setOpen(undefined);setHidden([]);}}>Reset to default</button>
    </div>
    <div className={css.stats}>
      {([[Users,new Set(selected.map(r=>r.assignee).filter(a=>a!=='Unassigned')).size,'Assignees','#efffd6'],[MessageSquareText,selected.length,'Matching items','#eaf2ff'],[Timer,cycle===null?'—':number(cycle)+(cycle===1?' day':' days'),'Average cycle time','#fff5d8'],[Bookmark,done.length.toLocaleString()+(done.length===1?' work item':' work items'),'Currently completed','#f8edff']] as const).map(([Icon,value,label,color])=>
        <div key={String(label)} title={String(label)}><span style={{background:String(color)}}><Icon size={18}/></span><div><strong>{String(value)}</strong><p>{String(label)}</p></div></div>)}
    </div>
    <div className={css.grid}>{widgets.map((w,i)=>hidden.includes(i)?null:<Widget key={w.title} {...w}/>)}</div>
  </section>;
}
