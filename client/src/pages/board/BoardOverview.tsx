import { useQuery } from '@tanstack/react-query';
import { Calendar, CheckSquare, CircleCheck, Info, ListFilter, Mail, Pencil, Send, User, X, Zap } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, unwrap, type ApiSchemas } from '../../api/client';
import { useMe } from '../../app/session';
import { todayDateOnly } from '../../lib/format';
import { boardUrl, type Board } from './data';
import css from './overview.module.css';

type Row = ApiSchemas['SearchRowDto'];
const day = 86400000;
const palette = ['#82b536','#ef8910','#367ee8','#bb63ed','#40acc7','#bc5800','#c54c79'];
const templates = [
  ['Delivery health check','Surface delivery risks and health signals.'],
  ['Stakeholder status update','Share progress and completed work.'],
  ['Daily standup','Summarize progress and blockers for your team.'],
];

async function boardRows(query: string, signal: AbortSignal) {
  const rows: Row[] = [];
  for (;;) {
    signal.throwIfAborted();
    const page = await unwrap(api.POST('/api/v1/work-items/search', {body:{query, offset:rows.length, limit:100}}));
    rows.push(...page.items);
    if (rows.length >= page.total) return rows;
    if (!page.items.length) throw new Error('Incomplete work item results');
  }
}

export function BoardOverview({board}: {board: Board}) {
  const me = useMe().data;
  return me ? <Overview key={me.id} board={board} viewer={me.id} zone={me.timeZone ?? undefined}/> : null;
}

function Overview({board, viewer, zone}: {board: Board; viewer:number; zone?:string}) {
  const pref = 'summary-banner-' + viewer + '-' + board.id;
  const [banner,setBanner] = useState(() => localStorage.getItem(pref) !== 'hidden');
  const [person,setPerson] = useState('all');
  const [status,setStatus] = useState('all');
  const [filters,setFilters] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft,setDraft] = useState('');
  const [heading,setHeading] = useState('');
  const [copied,setCopied] = useState(false);
  const condition = board.filterQuery.replace(/\s*\border\s+by\s+[^"']*$/i,'').trim();
  const query = 'space = ' + board.spaceKey + (condition ? ' AND (' + condition + ')' : '');
  const data = useQuery({
    queryKey:['space',board.spaceKey,'summary-tab',board.id,viewer,query],
    queryFn:({signal})=>boardRows(query,signal), retry:false, refetchInterval:60000,
  });
  const all = data.data ?? [];
  const people = new Map(all.flatMap(r=>r.assignee ? [[String(r.assignee.id),r.assignee] as const] : []));
  const statuses = new Map(all.map(r=>[String(r.status.id),r.status.name]));
  const rows = all.filter(r=>(person==='all'||String(r.assignee?.id ?? 'none')===person) && (status==='all'||String(r.status.id)===status));
  const now = Date.now();
  const today = todayDateOnly(new Date(now),zone);
  const until = new Date(Date.parse(today)+7*day).toISOString().slice(0,10);
  const recent = (date:string|null)=>!!date && Date.parse(date)>=now-7*day && Date.parse(date)<=now;
  const done = rows.filter(r=>r.status.isFinal && recent(r.resolvedAt));
  const updated = rows.filter(r=>recent(r.updatedAt));
  const created = rows.filter(r=>recent(r.createdAt));
  const due = rows.filter(r=>!r.status.isFinal && r.dueDate && r.dueDate>=today && r.dueDate<until);
  const cards = [[CircleCheck,done.length,'completed'],[Pencil,updated.length,'updated'],[CheckSquare,created.length,'created'],[Calendar,due.length,'due soon']] as const;
  const groups = new Map<number,number>();
  for(const r of rows) groups.set(r.status.id,(groups.get(r.status.id)??0)+1);
  let pos = 0;
  const statusIds = [...statuses.keys()].map(Number).sort((a,b)=>a-b);
  const slices = [...groups].map(([id,n])=>{
    const start = pos;
    pos += n*100/rows.length;
    const color = palette[statusIds.indexOf(id)%palette.length];
    return {name:statuses.get(String(id)),color,n,stop:color+' '+start+'% '+pos+'%'};
  });
  const setup = (i:number) => {
    const list = i===0 ? rows.filter(r=>!r.status.isFinal && (r.flagged || (r.dueDate && r.dueDate<until))) :
      i===1 ? done : rows.filter(r=>Date.parse(r.updatedAt)>=now-day || r.flagged);
    setHeading(templates[i][0]);
    setDraft([board.name+' — '+templates[i][0],today,'',rows.length+' matching items · '+done.length+' completed this week · '+due.length+' due soon','',
      ['Flagged, overdue or due soon','Completed in the last 7 days','Updated in the last 24 hours or flagged'][i],
      ...(list.length ? list.map(r=>r.key+' · '+r.summary+' — '+r.status.name+' · '+(r.assignee?.displayName??'Unassigned')) : ['No matching items.'])].join('\n'));
    setCopied(false);
    dialog.current?.showModal();
  };
  return <section aria-label="Board summary" className={css.root}>
    {banner && <div className={css.banner}><Info size={18}/><div><strong>Customize your Reports view to suit your space.</strong>
      <p>Head to the Reports tab to customize charts and widgets for your space.</p>
      <Link to={boardUrl(board.spaceKey,board.id)+'/reports'}>Take me to Reports</Link> · <button onClick={()=>{setBanner(false);localStorage.setItem(pref,'hidden')}}>Dismiss</button></div>
      <div className={css.art} aria-hidden><i/><i/><i/></div></div>}
    {data.isError ? <p role="alert">Couldn’t load board activity. <button onClick={()=>void data.refetch()}>Retry</button></p> : data.isPending ? <p>Loading board activity…</p> : <>
    <div className={css.toolbar}>
      <button className={css.face} title="Unassigned" aria-label="Unassigned" aria-pressed={person==='none'} onClick={()=>setPerson(person==='none'?'all':'none')}><User size={16}/></button>
      {[...people].slice(0,5).map(([id,u],i)=><button key={id} className={css.face} style={{background:['#bd410a','#ffab35','#0ab3c1','#087f8c','#6554b5'][i],color:i===1||i===2?'#172b4d':'white'}} title={u.displayName} aria-label={u.displayName} aria-pressed={person===id} onClick={()=>setPerson(person===id?'all':id)}>{u.initials}</button>)}
      {people.size>5 && <button className={css.face} onClick={()=>setFilters(true)}>+{people.size-5}</button>}
      <button className={css.button} aria-expanded={filters} onClick={()=>setFilters(!filters)}><ListFilter size={17}/> Filter</button>
      {filters && <><select aria-label="Assignee" value={person} onChange={e=>setPerson(e.target.value)}><option value="all">All assignees</option><option value="none">Unassigned</option>{[...people].map(([id,u])=><option key={id} value={id}>{u.displayName}</option>)}</select>
        <select aria-label="Status" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option>{[...statuses].map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></>}
      {(person!=='all'||status!=='all') && <button className={css.button} onClick={()=>{setPerson('all');setStatus('all')}}>Clear filters</button>}
    </div>
    <div className={css.tiles}>{cards.map(([Icon,n,label],i)=><div key={label}><span><Icon size={21}/></span><div><strong>{n} {label}</strong><small>in the {i===3?'next':'last'} 7 days</small></div></div>)}</div>
    <div className={css.grid}>
      <div className={css.card}><h2>Status overview</h2>Get a snapshot of the status of your work items. <Link to={'/search?query='+encodeURIComponent(query)}>View all work items</Link>
        <div className={css.chart}><div className={css.ring} style={{background:rows.length?'conic-gradient('+slices.map(s=>s.stop).join(',')+')':'#dde1e6'}}><div><strong>{rows.length}</strong>Total work items</div></div>
          <ul>{slices.map((s,i)=><li key={i}><i style={{background:s.color}}/>{s.name}: {s.n}</li>)}</ul></div>
      </div>
      <div className={css.card}><div className={css.badges}><Zap fill="white"/><Send/></div>
        <h2>Get started with agentic automations</h2><p>Prepare a draft from your current board filters.</p>
        {templates.map(([title,sub],i)=><div key={title} className={css.action}><Zap size={16}/><div>{title}<small>{sub}</small></div><Mail size={16}/><button className={css.button} aria-label={'Set up '+title} onClick={()=>setup(i)}>Set up</button></div>)}
      </div>
    </div></>}
    <dialog ref={dialog} aria-label={heading}><button className={css.close} aria-label="Close" onClick={()=>dialog.current?.close()}><X size={18}/></button><h2>{heading}</h2>
      <p>Review and copy this draft. Automatic delivery is not connected.</p>
      <textarea aria-label="Draft" value={draft} onChange={e=>{setDraft(e.target.value);setCopied(false)}}/>
      <button className={css.button} onClick={async()=>{try{await navigator.clipboard.writeText(draft);setCopied(true)}catch{dialog.current?.querySelector('textarea')?.select()}}}>{copied?'Copied':'Copy draft'}</button>
    </dialog>
  </section>;
}
