import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
export function LegalLink({children,className,href='/privacy/'}:{children:React.ReactNode;className?:string;href?:string}){
 const [open,setOpen]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(!open)return;const d=dialog.current;if(!d)return;d.showModal();const close=()=>setOpen(false);const message=(e:MessageEvent)=>{if(e.origin===location.origin&&e.source===d.querySelector('iframe')?.contentWindow&&e.data==='sizey:legal-back')close()};window.addEventListener('message',message);d.addEventListener('close',close);return()=>{window.removeEventListener('message',message);d.removeEventListener('close',close);if(d.open)d.close()}},[open]);
 return <><a href={href} className={className} onClick={e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();e.stopPropagation();setOpen(true)}}>{children}</a>{open&&createPortal(<dialog ref={dialog} aria-label="Правовые документы SIZEY" style={{position:'fixed',inset:0,width:'100%',height:'100%',maxWidth:'none',maxHeight:'none',margin:0,padding:0,border:0,background:'#fff',color:'#181818'}}><div style={{display:'flex',flexDirection:'column',height:'100%'}}><button type="button" onClick={()=>setOpen(false)} style={{padding:'max(16px, env(safe-area-inset-top)) 20px 16px',textAlign:'left',background:'#fff',color:'#181818',border:0,fontSize:16}}>← Назад</button><iframe title="Правовой документ" src={href} style={{width:'100%',flex:1,border:0}}/></div></dialog>,document.body)}</>;
}
