// Narrow, server-side adapter to the existing SIZEY loyalty backend.
// Never forward browser Authorization headers or expose employee tokens.
const routes = [
  {pattern:/^\/clients$/, methods:['GET','POST'], upstream:'/api/clients'},
  {pattern:/^\/clients\/search$/, methods:['GET'], upstream:'/api/clients/search'},
  {pattern:/^\/clients\/([a-f0-9-]{36})$/i, methods:['GET','PATCH','DELETE'], upstream:'/api/clients/:id'},
  {pattern:/^\/clients\/([a-f0-9-]{36})\/transactions$/i, methods:['GET'], upstream:'/api/clients/:id/transactions'},
  {pattern:/^\/sales\/preview$/, methods:['POST'], upstream:'/api/sales/preview'},
  {pattern:/^\/sales$/, methods:['POST'], upstream:'/api/sales'},
  {pattern:/^\/sales\/manual-accrual$/, methods:['POST'], upstream:'/api/sales/manual-accrual'},
  {pattern:/^\/sales\/manual-debit$/, methods:['POST'], upstream:'/api/sales/manual-debit'},
  {pattern:/^\/sales\/refund$/, methods:['POST'], upstream:'/api/sales/refund'},
  {pattern:/^\/sales\/([a-f0-9-]{36})\/cancel$/i, methods:['POST'], upstream:'/api/sales/:id/cancel'},
  {pattern:/^\/users$/, methods:['GET','POST'], upstream:'/api/users'},
  {pattern:/^\/users\/([a-f0-9-]{36})$/i, methods:['GET','PATCH','DELETE'], upstream:'/api/users/:id'},
  {pattern:/^\/settings$/, methods:['GET','PATCH'], upstream:'/api/settings'}
];
// DTOs verified against production NestJS source; upstream enforces roles and idempotency.
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const financialWrites=new Set(['/sales','/sales/manual-accrual','/sales/manual-debit','/sales/refund']);
function validateFinancial(path,body){
 if(!body||typeof body!=='object'||Array.isArray(body))return false;
 const manual=path==='/sales/manual-accrual'||path==='/sales/manual-debit';
 const sale=path==='/sales';
 const allowed=sale?['clientId','purchaseAmount','bonusSpent','idempotencyKey']:manual?['clientId','amount','note','idempotencyKey']:['transactionId','note','idempotencyKey'];
 if(Object.keys(body).some(k=>!allowed.includes(k)))return false;
 if(typeof body.idempotencyKey!=='string'||body.idempotencyKey.length<8||body.idempotencyKey.length>128)return false;
 if(body.note!==undefined&&(typeof body.note!=='string'||body.note.length>500))return false;
 if(sale)return uuid.test(body.clientId)&&typeof body.purchaseAmount==='number'&&Number.isFinite(body.purchaseAmount)&&body.purchaseAmount>0&&Math.abs(Math.round(body.purchaseAmount*100)-body.purchaseAmount*100)<1e-7&&Number.isSafeInteger(body.bonusSpent)&&body.bonusSpent>=0;
 if(manual)return uuid.test(body.clientId)&&Number.isSafeInteger(body.amount)&&body.amount>0;
 return uuid.test(body.transactionId);
}
const settingKeys=new Set(['companyName','timezone','currency','currencySymbol','maxBonusSpendPercent','birthdayMultiplier']);
function validateSettings(body){
 if(!body||typeof body!=='object'||Array.isArray(body))return false;
 const entries=Object.entries(body);
 if(!entries.length||entries.some(([key])=>!settingKeys.has(key)))return false;
 return entries.every(([key,value])=>{
  if(key==='maxBonusSpendPercent')return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100;
  if(key==='birthdayMultiplier')return typeof value==='number'&&Number.isFinite(value)&&value>=1&&value<=100;
  return typeof value==='string'&&value.trim().length>0&&value.length<=128;
 });
}
function validateEmployee(body,creating){
 if(!body||typeof body!=='object'||Array.isArray(body))return false;
 const entries=Object.entries(body);
 const allowed=new Set(['name','phone','login','password','role','status']);
 if(!entries.length||entries.some(([key])=>!allowed.has(key)))return false;
 if(creating&&(!body.name||!body.login||!body.password||!body.role))return false;
 return entries.every(([key,value])=>{
  if(typeof value!=='string'||!value.trim()||value.length>160)return false;
  if(key==='role')return ['ADMIN','CASHIER'].includes(value);
  if(key==='status')return ['ACTIVE','BLOCKED'].includes(value);
  if(key==='password')return value.length>=10&&value.length<=128;
  if(key==='phone')return /^\\+?\\d[\\d\\s()-]{8,19}$/.test(value);
  return true;
 });
}
function validateClientCreate(body){
 if(!body||typeof body!=='object'||Array.isArray(body))return false;
 if(Object.keys(body).sort().join(',')!=='birthDate,name,phone')return false;
 return typeof body.name==='string'&&body.name.trim().length>0&&body.name.length<=160&&typeof body.phone==='string'&&/^\+?[0-9 ()-]{10,22}$/.test(body.phone)&&typeof body.birthDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(body.birthDate)&&!Number.isNaN(Date.parse(body.birthDate))&&body.birthDate<=new Date().toISOString().slice(0,10);
}
function validateClientPatch(body){
 if(!body||typeof body!=='object'||Array.isArray(body))return false;
 const entries=Object.entries(body);
 if(!entries.length||entries.some(([key])=>!['name','phone','birthDate'].includes(key)))return false;
 return entries.every(([key,value])=>typeof value==='string'&&value.trim().length>0&&value.length<=160&&(key!=='birthDate'||(/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value)))));
}
export async function loyaltyAdminRequest({path,method,query='',accessToken,body,fetcher=fetch,base='http://sizey-prod-backend:4000'}){
  const route=routes.find(r=>r.pattern.test(path)&&r.methods.includes(method));
  if(!route)return {status:404,data:{message:'Операция бонусной системы не поддерживается'}};
  const financialWrite=financialWrites.has(path)&&method==='POST';
  if(financialWrite&&!validateFinancial(path,body))return {status:400,data:{message:'Некорректные данные финансовой операции'}};
  const cancelSale=route.upstream==='/api/sales/:id/cancel'&&method==='POST';
  if(cancelSale&&body!==undefined)return {status:400,data:{message:'Отмена продажи не принимает тело запроса'}};
  // Production ClientsController and UpdateClientDto were verified by the read-only contract inspection.
  const clientCreate=path==='/clients'&&method==='POST';
  if(clientCreate&&!validateClientCreate(body))return {status:400,data:{message:'Некорректные данные нового участника программы'}};
  const clientDelete=method==='DELETE'&&route.upstream==='/api/clients/:id';
  if(clientDelete&&(!uuid.test(path.split('/').pop())||body!==undefined))return {status:400,data:{message:'Некорректный запрос удаления клиента'}};
  const clientPatch=method==='PATCH'&&/^\/clients\/[a-f0-9-]{36}$/i.test(path);
  if(clientPatch&&!validateClientPatch(body))return {status:400,data:{message:'Некорректные данные клиента'}};
  const employeeWrite=(path==='/users'&&method==='POST')||(path.startsWith('/users/')&&route.upstream==='/api/users/:id'&&method==='PATCH');
  if(employeeWrite&&!validateEmployee(body,method==='POST'))return {status:400,data:{message:'Некорректные данные сотрудника'}};
  // Other write DTOs have not been verified against the production NestJS source.
  if(['POST','PATCH','PUT','DELETE'].includes(method)&&!(path==='/settings'&&method==='PATCH')&&!clientDelete&&!clientPatch&&!clientCreate&&!employeeWrite&&!financialWrite&&!cancelSale&&!(path==='/sales/preview'&&method==='POST'))
    return {status:501,data:{message:'Изменение данных ожидает проверки контракта действующей системы'}};
  if(path==='/settings'&&method==='PATCH'&&!validateSettings(body))
    return {status:400,data:{message:'Некорректные настройки программы лояльности'}};
  const match=route.pattern.exec(path);
  const endpoint=route.upstream.replace(':id',match?.[1]||'');
  // Only documented query parameters are accepted; never forward arbitrary upstream controls.
  if(query.length>2048)return {status:400,data:{message:'Слишком длинный запрос'}};
  const allowed=path==='/clients'?['all']:path==='/clients/search'?['q']:[];
  const params=new URLSearchParams(query);
  if(method!=='GET'&&query)return {status:400,data:{message:'Параметры запроса не поддерживаются'}};
  for(const [key,value] of params){
    if(!allowed.includes(key)||value.length>256)return {status:400,data:{message:'Недопустимый параметр запроса'}};
  }
  const target=base+endpoint+(method==='GET'&&params.size?'?'+params.toString():'');
  try{
    const response=await fetcher(target,{method,headers:{Authorization:'Bearer '+accessToken,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(12000),redirect:'error',cache:'no-store'});
    if(clientDelete&&response.status===204)return {status:200,data:{ok:true}};
    const type=response.headers.get('content-type')||'';
    if(!type.includes('application/json'))return {status:502,data:{message:'Некорректный ответ бонусной системы'}};
    const data=await response.json();
    return {status:response.status,data};
  }catch{
    return {status:503,data:{message:'Бонусная система временно недоступна. Повторите запрос после проверки результата предыдущей операции.'}};
  }
}
