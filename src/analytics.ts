type Kind='session_start'|'screen_view'|'product_view'|'search'|'favorite_add'|'favorite_remove'|'cart_add'|'checkout_start'|'banner_click'|'banner_impression'|'engagement'|'scroll_depth'|'size_select'|'photo_view'|'photo_zoom'|'filter_open'|'filter_select'|'cart_quantity'|'cart_remove'|'login_success'|'register_success'|'password_change'|'logout'|'support_click'|'install_prompt'|'install_close'|'install_accept'|'blog_article_open'|'blog_product_click'|'blog_collection_click';
type Details={screen?:string;productId?:number;results?:number;viewId?:string;activeMs?:number;depth?:number;articleSlug?:string;bannerId?:string};
type Source={type:string;detail:string};
type Event=Details&{id:string;visitor:string;session:string;kind:Kind;device:string;formFactor:string;mode:string;source:Source};
export function acquisition(referrer:string,href:string):Source{
 try{
 const url=new URL(href),medium=(url.searchParams.get('utm_medium')||'').trim().toLowerCase(),raw=(url.searchParams.get('utm_source')||'').trim().toLowerCase();
 const normalize=(h:string)=>h.toLowerCase().replace(/^www\./,'');
 const host=referrer?normalize(new URL(referrer).hostname):'';
 const match=(h:string,d:string)=>h===d||h.endsWith('.'+d);
 const providers:Record<string,string[]>={google:['google','google.com','google.ru','googleads','google_ads'],yandex:['yandex','yandex.ru','ya.ru','direct','yandex_direct'],bing:['bing','bing.com'],duckduckgo:['duckduckgo','duckduckgo.com'],vk:['vk','vkontakte','vk.com','vk.ru','vk_ads'],telegram:['tg','telegram','t.me','telegram.org'],whatsapp:['wa','whatsapp','wa.me','whatsapp.com'],max:['max','max.ru'],viber:['viber','viber.com'],instagram:['instagram','ig','instagram.com'],facebook:['fb','facebook','facebook.com','fb.com'],tiktok:['tiktok','tiktok.com'],youtube:['youtube','youtube.com','youtu.be'],pinterest:['pinterest','pinterest.com'],ok:['ok','ok.ru','odnoklassniki'],reddit:['reddit','reddit.com'],linkedin:['linkedin','linkedin.com'],mailru:['mail.ru','mailru']};
 const provider=(h:string)=>Object.entries(providers).find(([,aliases])=>aliases.some(d=>match(h,d)))?.[0]||(/(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(h)?'google':/(^|\.)yandex\.[a-z]{2,3}$/.test(h)?'yandex':'other');
 const group=(p:string)=>['telegram','whatsapp','max','viber'].includes(p)?'messenger':['google','yandex','bing','duckduckgo'].includes(p)?'search':['vk','instagram','facebook','tiktok','youtube','pinterest','ok','reddit','linkedin'].includes(p)?'social':'unknown';
 const p=provider(raw),hp=provider(host);
 if(['cpc','ppc','paid','paidsearch','paid_search','display','banner','retargeting','cpm','paid_social','cpa','cpl'].includes(medium)||['gclid','yclid','gbraid','wbraid'].some(k=>url.searchParams.has(k)))return{type:'advertising',detail:url.searchParams.has('yclid')?'yandex':['gclid','gbraid','wbraid'].some(k=>url.searchParams.has(k))?'google':p};
 if(['qr','qrcode','qr_code'].includes(medium)||raw==='qr')return{type:'qr',detail:'qr'};
 if(['sms','text'].includes(medium))return{type:'sms',detail:'sms'};
 if(['email','e-mail','newsletter'].includes(medium))return{type:'email',detail:p};
 if(['messenger','chat','im'].includes(medium))return{type:'messenger',detail:p};
 if(['social','social-network','social_media'].includes(medium))return{type:group(p)==='messenger'?'messenger':'social',detail:p};
 if(['organic','search'].includes(medium))return{type:'search',detail:p};
 if(raw&&group(p)!=='unknown')return{type:group(p),detail:p};
 if(host===normalize(url.hostname))return{type:'direct',detail:'same-site'};
 if(host==='sizey.ru'||host.endsWith('.sizey.ru'))return{type:'internal',detail:host};
 if(['mail.google.com','outlook.live.com','mail.yandex.ru','mail.yahoo.com','e.mail.ru'].some(d=>match(host,d)))return{type:'email',detail:'other'};
 if(group(hp)!=='unknown')return{type:group(hp),detail:hp};
 if(!host)return{type:raw||medium?'unknown':'direct',detail:raw||medium?'unknown':'direct'};
 const parts=host.split('.'),count=/\.(co\.uk|com\.au|co\.jp|com\.br|com\.cn)$/.test(host)?3:2,domain=parts.slice(-count).join('.');
 if(!/^(?:[a-z0-9-]+\.)+[a-z]{2,24}$/.test(domain)||domain.length>100)return{type:'unknown',detail:'unknown'};
 return{type:'referral',detail:domain};
 }catch{return{type:'unknown',detail:'unknown'}}
}
let screenContext:Details={},documentSeen=false,source:Source=acquisition(document.referrer||'',typeof location==='undefined'?'https://hub.sizey.ru/':location.href);
function directSource():Source{return{type:'direct',detail:window.matchMedia('(display-mode: standalone)').matches||(navigator as Navigator&{standalone?:boolean}).standalone?'pwa':'browser'}}
export function setScreenContext(screen:string,viewId:string,articleSlug=''){screenContext={screen,viewId,...(articleSlug?{articleSlug}:{})}}
const queue:Event[]=[];let timer:ReturnType<typeof setTimeout>|undefined,visitor='',session='',last=0,sending=false;
const enabled=()=>navigator.doNotTrack!=='1'&&!(navigator as Navigator&{globalPrivacyControl?:boolean}).globalPrivacyControl;
function identities(){const time=Date.now();try{const v=JSON.parse(localStorage.getItem('sizey-analytics-visitor')||'null');if(v?.id&&time-v.created<90*86400000)visitor=v.id;else{visitor=crypto.randomUUID();localStorage.setItem('sizey-analytics-visitor',JSON.stringify({id:visitor,created:time}))}const s=JSON.parse(localStorage.getItem('sizey-analytics-session')||'null');if(s?.id&&time-s.last<1800000){session=s.id;last=s.last;if(s.source)source=s.source}else if(time-last>=1800000||!session){session=crypto.randomUUID();last=0}localStorage.setItem('sizey-analytics-session',JSON.stringify({id:session,last:time,source:time-last>=1800000&&documentSeen?directSource():source}))}catch{visitor||=crypto.randomUUID();if(!session||time-last>=1800000){session=crypto.randomUUID();last=0}}const fresh=!last||time-last>=1800000;last=time;if(fresh&&documentSeen)source=directSource();else if(fresh&&source.type==='direct'&&source.detail==='direct')source=directSource();documentSeen=true;return fresh}
function environment(){const ua=navigator.userAgent,tablet=/iPad/i.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)||(/Android/.test(ua)&&!/Mobile/.test(ua));const device=/iPhone|iPad|iPod/.test(ua)||tablet&&/Macintosh/.test(ua)?'ios':/Android/.test(ua)?'android':/Windows/.test(ua)?'windows':/Macintosh|Mac OS X/.test(ua)?'macos':/Linux/.test(ua)?'linux':'other';return{device,formFactor:tablet?'tablet':/Mobile|iPhone|iPod|Android/.test(ua)?'mobile':'desktop',mode:window.matchMedia('(display-mode: standalone)').matches||(navigator as Navigator&{standalone?:boolean}).standalone?'pwa':'browser'}}
function event(kind:Kind,details:Details={}):Event{return{id:crypto.randomUUID(),visitor,session,kind,...screenContext,...details,...environment(),source}}
async function flush(beacon=false){if(!enabled()){queue.length=0;return}if(!queue.length||sending&&!beacon)return;const batch=queue.splice(0,25),body=JSON.stringify({events:batch});if(beacon&&navigator.sendBeacon?.('/hub-api/events',new Blob([body],{type:'application/json'}))){if(queue.length)void flush(true);return;}if(sending){queue.unshift(...batch);return;}sending=true;try{const r=await fetch('/hub-api/events',{method:'POST',headers:{'Content-Type':'application/json'},body,credentials:'omit',keepalive:true});if(!r.ok&&r.status>=500)queue.unshift(...batch)}catch{queue.unshift(...batch)}finally{sending=false;if(queue.length){queue.splice(100);timer=setTimeout(()=>void flush(),15000)}}}
export function track(kind:Kind,details:Details={}){if(!enabled()||!crypto.randomUUID)return;try{if(identities())queue.push(event('session_start'));queue.push(event(kind,details));if(queue.length>100)queue.splice(0,queue.length-100);clearTimeout(timer);timer=setTimeout(()=>void flush(),800)}catch{/* Analytics must never interrupt shopping. */}}
window.addEventListener('pagehide',()=>{clearTimeout(timer);void flush(true)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){clearTimeout(timer);void flush(true)}});
window.addEventListener('online',()=>void flush());

export function flushAnalytics(){clearTimeout(timer);void flush(true)}
