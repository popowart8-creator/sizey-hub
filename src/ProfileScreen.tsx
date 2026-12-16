import {useEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import PageHeader from './PageHeader';

export default function ProfileScreen({title,onBack,children,covered=false}:{title:string;onBack?:()=>void;children:ReactNode;covered?:boolean}){
 const ref=useRef<HTMLDivElement>(null);
 const back=useRef(onBack);
 back.current=onBack;
 const [leaving,setLeaving]=useState(false);
 const timer=useRef<number|null>(null);
 const dismiss=()=>{
  if(!back.current||timer.current!==null)return;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){back.current();return}
  setLeaving(true);
  timer.current=window.setTimeout(()=>back.current?.(),280);
 };
 useEffect(()=>{
  if(!ref.current?.contains(document.activeElement))ref.current?.focus({preventScroll:true});
  return()=>{if(timer.current!==null)window.clearTimeout(timer.current)};
 },[]);
 return createPortal(<div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={'password-screen'+(leaving?' password-screen--leaving':'')+(covered?' profile-screen--covered':'')} onKeyDown={event=>{if(event.key==='Escape'&&back.current){event.stopPropagation();dismiss()}}}>
  <PageHeader title={title} onBack={onBack?dismiss:undefined}/>
  <section className="authcard authcard--native password-card">{children}</section>
 </div>,document.body);
}
