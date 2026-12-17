export function productIdFromUrl(href:string):number|null {
 const id=Number(new URL(href).searchParams.get('product'));
 return Number.isSafeInteger(id)&&id>0?id:null;
}

export function productRoute(id:number,href:string):{url:string;baseUrl:string} {
 const previous=new URL(href);
 previous.searchParams.delete('product');
 return {
  url:'/?product='+encodeURIComponent(String(id)),
  baseUrl:previous.pathname+previous.search+previous.hash
 };
}
