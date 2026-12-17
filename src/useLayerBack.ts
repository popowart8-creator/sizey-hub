import {useEffect,useRef} from 'react';
type LayerRoute={url:string;baseUrl:string};

export default function useLayerBack(active:boolean,key:string,onClose:()=>void,handleEscape=true,route?:LayerRoute,onPop?:()=>void){
 const close=useRef(onClose);close.current=onClose;
 const pop=useRef(onPop);pop.current=onPop;
 const escapeEnabled=useRef(handleEscape);escapeEnabled.current=handleEscape;
 const routeRef=useRef(route);routeRef.current=route;
 const layerId=useRef<string|null>(null);
 useEffect(()=>{
  if(!active)return;
  const currentRoute=routeRef.current;
  const currentState=history.state||{};
  // Forward navigation to a previously opened product reuses its history entry.
  const reuse=!!currentRoute&&location.pathname+location.search+location.hash===currentRoute.url&&typeof currentState.sizeyLayer==='string'&&currentState.sizeyLayer.startsWith(key+'-');
  const id=reuse?currentState.sizeyLayer:key+'-'+Date.now();
  layerId.current=id;
  if(!reuse){
   // A pasted product URL gets an underlying storefront entry so Close/Back work.
   if(currentRoute&&new URL(location.href).searchParams.has('product'))history.replaceState(currentState,'',currentRoute.baseUrl);
   const parentLayers=[...(Array.isArray(currentState.sizeyLayerParents)?currentState.sizeyLayerParents:[]),...(currentState.sizeyLayer?[currentState.sizeyLayer]:[])];
   history.pushState({...currentState,sizeyLayer:id,sizeyLayerParents:parentLayers},'',currentRoute?.url);
  }
  const back=()=>{
   if(history.state?.sizeyLayer===id||history.state?.sizeyLayerParents?.includes(id))return;
   (pop.current||close.current)();
  };
  const escape=(event:KeyboardEvent)=>{if(escapeEnabled.current&&event.key==='Escape'&&history.state?.sizeyLayer===id){event.preventDefault();close.current()}};
  window.addEventListener('popstate',back);
  window.addEventListener('keydown',escape);
  return()=>{
   window.removeEventListener('popstate',back);
   window.removeEventListener('keydown',escape);
   layerId.current=null;
   if(history.state?.sizeyLayer===id)history.back();
  }
 },[active,key]);
 // Switching a product variant updates the current URL without adding history entries.
 useEffect(()=>{
  if(active&&route?.url&&layerId.current&&history.state?.sizeyLayer===layerId.current&&location.pathname+location.search+location.hash!==route.url)history.replaceState(history.state,'',route.url);
 },[active,route?.url]);
}
