import {ChevronLeft,ChevronRight} from 'lucide-react';
import {isStandalone} from './displayMode';
import {useEffect,useRef,useState} from 'react';

import {track as trackEvent} from './analytics';
type HeroSlide={id?:string;image:string;title:string;tone:string;category?:string;description?:string;buttonText?:string};
const HERO_DURATION=11000;
const defaultSlides:HeroSlide[]=[
 {image:'/brand/857220148072.webp',title:'Тепло. И красиво.',tone:'dark',category:'Все'},
 {image:'/brand/943151810212.webp',title:'В твоём ритме.',tone:'light',category:'Все'},
 {image:'/brand/673427758392.webp',title:'Новый сезон.',tone:'light',category:'Все'},
];
export default function HeroCarousel({onExplore,onSearch,suspended=false,banners,bannerAnalytics=false}:{bannerAnalytics?:boolean;onExplore:(category?:string)=>void;onSearch:()=>void;suspended?:boolean;banners?:HeroSlide[]}){
 const slides=banners??defaultSlides;
 const hero=useRef<HTMLElement>(null);
 const [active,setActive]=useState(0),[paused]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches);const track=useRef<HTMLDivElement>(null);const touching=useRef(false);
 const shown=useRef(new Set<string>());
 const clicked=useRef(new Set<string>());
 const bannerId=bannerAnalytics?slides[active]?.id:undefined;
 useEffect(()=>{
  const node=track.current?.children[active];
  if(!bannerId||!node||shown.current.has(bannerId)||suspended||!('IntersectionObserver' in window))return;
  let visible=false,timer:number|undefined;
  const sync=()=>{
   window.clearTimeout(timer);
   if(visible&&!document.hidden)timer=window.setTimeout(()=>{
    if(document.hidden||shown.current.has(bannerId))return;
    // A native dialog (such as the install prompt) can cover an intersecting slide.
    if(document.querySelector('dialog[open]')){sync();return}
    shown.current.add(bannerId);
    trackEvent('banner_impression',{bannerId,screen:'shop'});
   },1000);
  };
  const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting&&entry.intersectionRatio>=.5;sync()},{threshold:.5});
  observer.observe(node);
  document.addEventListener('visibilitychange',sync);
  return()=>{observer.disconnect();window.clearTimeout(timer);document.removeEventListener('visibilitychange',sync)};
 },[active,bannerId,slides,suspended]);
 const explore=(slide:HeroSlide)=>{
  const id=bannerAnalytics?slide.id:undefined;
  if(id){
   if(!shown.current.has(id)){
    shown.current.add(id);
    trackEvent('banner_impression',{bannerId:id,screen:'shop'});
   }
   if(!clicked.current.has(id)){
    clicked.current.add(id);
    trackEvent('banner_click',{bannerId:id,screen:'shop'});
   }
  }else trackEvent('banner_click',{screen:'shop'});
  onExplore(slide.category);
 };
 const move=(index:number)=>track.current?.scrollTo({left:index*track.current.clientWidth,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 useEffect(()=>{if(paused||suspended||slides.length<2)return;const timer=setInterval(()=>{if(!document.hidden&&!touching.current&&!hero.current?.closest('[data-pulling]'))move((active+1)%slides.length)},HERO_DURATION);return()=>clearInterval(timer)},[active,paused,suspended,slides.length]);
 useEffect(()=>{if(!slides.length)return;document.documentElement.dataset.heroTone=slides[Math.min(active,slides.length-1)].tone;(!isStandalone()||!/iPhone|iPad|iPod/.test(navigator.userAgent))&&document.querySelector('meta[name=theme-color]')?.setAttribute('content',slides[Math.min(active,slides.length-1)].tone==='dark'?'#292c30':'#d5d4d1');return()=>{delete document.documentElement.dataset.heroTone}},[active,slides]);
 useEffect(()=>{if(active>=slides.length)setActive(0)},[slides.length,active]);
 useEffect(()=>{
  const screen=hero.current?.closest<HTMLElement>('.tab-screen');
  const image=track.current?.querySelector('img');
  if(!screen||!image||suspended||paused)return;
  const baseImage=image;
  const element=screen;
  let gesture:{id:number;x:number;y:number;dragging:boolean}|undefined;

  function start(event:TouchEvent){
   const touch=event.touches[0];
   if(event.touches.length!==1||window.scrollY>0||element.scrollTop>0){
    reset();
    return;
   }
   gesture={id:touch.identifier,x:touch.clientX,y:touch.clientY,dragging:false};
  }

  function drag(event:TouchEvent){
   if(!gesture||event.touches.length!==1||!event.cancelable)return;
   const touch=event.touches[0];
   if(touch.identifier!==gesture.id)return;
   const distance=touch.clientY-gesture.y;
   if(!gesture.dragging){
    const sideways=Math.abs(touch.clientX-gesture.x);
    if(Math.max(Math.abs(distance),sideways)<6)return;
    if(distance<=sideways){
     gesture=undefined;
     return;
    }
    gesture.dragging=true;
    element.setAttribute('data-pulling','');
   }
   event.preventDefault();
   const distancePastTop=Math.max(0,distance);
   const pull=140*distancePastTop/(distancePastTop+240);
   const imageHeight=baseImage.offsetHeight;
   element.style.setProperty('--hero-pull',`${pull}px`);
   element.style.setProperty('--hero-scale',String(imageHeight ? 1+pull/imageHeight : 1));
  }

  function reset(){
   gesture=undefined;
   element.removeAttribute('data-pulling');
   element.style.removeProperty('--hero-pull');
   element.style.removeProperty('--hero-scale');
  }

  element.addEventListener('touchstart',start,{passive:true});
  element.addEventListener('touchmove',drag,{passive:false});
  element.addEventListener('touchend',reset);
  element.addEventListener('touchcancel',reset);
  return ()=>{
   reset();
   element.removeEventListener('touchstart',start);
   element.removeEventListener('touchmove',drag);
   element.removeEventListener('touchend',reset);
   element.removeEventListener('touchcancel',reset);
  };
 },[paused,suspended,slides.length>0]);
 if(!slides.length)return null;
 return <section ref={hero} className="home-intro" aria-label="Коллекции SIZEY"><div className={'editorial-hero tone-'+slides[Math.min(active,slides.length-1)].tone}>
 <div className="carousel-art"><div className="carousel-track" ref={track} onPointerDown={()=>{touching.current=true}} onPointerUp={()=>{touching.current=false}} onPointerCancel={()=>{touching.current=false}} onTouchEnd={()=>{touching.current=false}} onScroll={e=>{const el=e.currentTarget;setActive(Math.max(0,Math.min(slides.length-1,Math.round(el.scrollLeft/el.clientWidth))))}} onKeyDown={e=>{if(e.key==='ArrowRight'){e.preventDefault();move(Math.min(active+1,slides.length-1))}if(e.key==='ArrowLeft'){e.preventDefault();move(Math.max(active-1,0))}}} tabIndex={0} role="region" aria-roledescription="карусель" aria-label="Подборки одежды">{slides.map((slide,i)=><article className={'carousel-slide tone-'+slide.tone} key={slide.id||slide.image} aria-roledescription="слайд" aria-label={`${i+1} из ${slides.length}: ${slide.title}`}><img src={slide.image} alt={slide.title} fetchPriority={i===0?'high':'low'} loading={i===0?'eager':'lazy'} decoding="async" draggable={false}/><div className="hero-promo"><h2>{slide.title}</h2>{slide.description?.trim()&&<p>{slide.description}</p>}<button type="button" className="hero-promo-cta" onClick={()=>explore(slide)}>{slide.buttonText?.trim()||"Выбрать образ"}</button></div></article>)}</div></div>
 
 {slides.length>1&&<div className="hero-arrows">
  <button type="button" aria-label="Предыдущий баннер" onClick={()=>move((active+slides.length-1)%slides.length)}><ChevronLeft size={16} aria-hidden="true"/></button>
  <button type="button" aria-label="Следующий баннер" onClick={()=>move((active+1)%slides.length)}><ChevronRight size={16} aria-hidden="true"/></button>
 </div>}
 <div className="hero-bottom-content"><div className="carousel-controls"><div className="carousel-dots" aria-label="Переключить подборку">{slides.map((slide,i)=><button key={slide.id||slide.image} aria-label={`Подборка ${i+1}`} aria-current={active===i?'true':undefined} onClick={()=>move(i)}><span key={`${i}-${active}-${paused}-${suspended}`} className={active===i&&!paused&&!suspended?"hero-dot-progress":undefined} style={{animationDuration:`${HERO_DURATION}ms`}}/></button>)}</div></div></div>
 </div></section>
}
