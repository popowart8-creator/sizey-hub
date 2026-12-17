import {useEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import PageHeader from './PageHeader';
import useDesktopStorefront from './useDesktopStorefront';

export default function ProfileScreen({title,onBack,children,covered=false,action}:{title:string;onBack?:()=>void;children:ReactNode;covered?:boolean;action?:ReactNode}){
 const desktop=useDesktopStorefront();
 const ref=useRef<HTMLDivElement>(null);
 const back=useRef(onBack);
 back.current=onBack;
 const [leaving,setLeaving]=useState(false);
 const timer=useRef<number|null>(null);
 const dismiss=()=>{
  if(!back.current||timer.current!==null)return;
  if(desktop||window.matchMedia('(prefers-reduced-motion: reduce)').matches){back.current();return}
  setLeaving(true);
  timer.current=window.setTimeout(()=>back.current?.(),180);
 };
 useEffect(()=>{
  if(!ref.current?.contains(document.activeElement))ref.current?.focus({preventScroll:true});
  // Inline pages may be opened from a profile menu below the fold.
  if(desktop)window.scrollTo({top:0,behavior:'instant'});
 },[desktop]);
 useEffect(()=>()=>{if(timer.current!==null)window.clearTimeout(timer.current)},[]);
 const screen=<div ref={ref} tabIndex={-1} role={desktop?undefined:'dialog'} aria-modal={desktop?undefined:true} aria-label={desktop?undefined:title}
  className={desktop?'profile-screen--page':'password-screen'+(leaving?' password-screen--leaving':'')+(covered?' profile-screen--covered':'')}
  onKeyDown={event=>{if(event.key==='Escape'&&back.current){event.stopPropagation();dismiss()}}}>
  <PageHeader title={title} onBack={onBack?dismiss:undefined} action={action}/>
  <main className="authcard authcard--native password-card">{children}</main>
 </div>;
 return desktop?screen:createPortal(screen,document.body);
}
