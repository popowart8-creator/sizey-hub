type ShareableProduct = {id:number;name:string};

export function productLink(id:number):string {
 const url=new URL('https://sizey.ru/');
 url.searchParams.set('product',String(id));
 return url.href;
}

async function copyLink(url:string):Promise<void> {
 if(navigator.clipboard?.writeText){
  try{await navigator.clipboard.writeText(url);return}catch{/* Try legacy copy when permission is denied. */}
 }
 const focused=document.activeElement as HTMLElement|null;
 const input=document.createElement('textarea');
 input.value=url;
 input.readOnly=true;
 input.style.cssText='position:fixed;left:0;top:0;opacity:0;pointer-events:none;font-size:16px';
 document.body.append(input);
 try{
  input.focus({preventScroll:true});
  input.select();
  input.setSelectionRange(0,url.length);
  if(!document.execCommand('copy'))throw Error('Clipboard unavailable');
 }finally{
  input.remove();
  focused?.focus({preventScroll:true});
 }
}

export async function shareProductLink(product:ShareableProduct,desktop:boolean):Promise<'shared'|'copied'|'cancelled'> {
 const url=productLink(product.id);
 const data={title:product.name,url};
 if(!desktop&&typeof navigator.share==='function'){
  try{
   if(!navigator.canShare||navigator.canShare(data)){
    await navigator.share(data);
    return 'shared';
   }
  }catch(error){
   if(error instanceof Error&&error.name==='AbortError')return 'cancelled';
   // Unsupported or blocked sharing still allows copying the product URL.
  }
 }
 await copyLink(url);
 return 'copied';
}
