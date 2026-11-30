export function maskPhone(value:string){
 const digits=value.replace(/\D/g,'');
 const hasCountry=value.trimStart().startsWith('+7')||(/^([78])\d{10,}$/.test(digits));
 const national=hasCountry?digits.slice(1):digits;
 const local=(/^[78]\d{10}$/.test(national)?national.slice(1):national).slice(0,10);
 return '+7'+(local?' '+local.slice(0,3):'')+(local.length>3?' '+local.slice(3,6):'')+(local.length>6?'-'+local.slice(6,8):'')+(local.length>8?'-'+local.slice(8):'');
}
