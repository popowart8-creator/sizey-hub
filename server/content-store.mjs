import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
export class ContentError extends Error{constructor(status,message){super(message);this.status=status}}
const fail=message=>{throw new ContentError(400,message)};
const string=(value,max,required=true)=>{if(typeof value!=='string'||value.length>max||(required&&!value.trim()))fail('Проверьте заполнение полей');return value.trim()};
export function imageUrl(value){const text=string(value,2048);if(/^\/(?:brand\/[\w.-]+|hub-api\/media\/[a-f0-9]{64}\.(?:jpg|png|webp))$/.test(text))return text;let url;try{url=new URL(text)}catch{fail('Укажите ссылку на изображение или загрузите фотографию')}if(url.protocol!=='https:'||url.username||url.password)fail('Изображение должно использовать HTTPS');return url.href}
export function productValue(value,id){
 if(!value||typeof value!=='object')fail('Не заполнена карточка товара');
 const name=string(value.name,200),categories=Array.isArray(value.categories)?value.categories.map(x=>string(x,80)):[];
 if(!categories.length||categories.length>12)fail('Добавьте от 1 до 12 категорий');
 const sizes=Array.isArray(value.sizes)?value.sizes.map(x=>string(x,40)):[];
 if(!sizes.length||sizes.length>30||sizes.includes('Без размера')&&sizes.length!==1)fail('Выберите размеры или «Без размера»');
 if(typeof value.price!=='number'||!Number.isFinite(value.price)||value.price<0||value.price>10000000)fail('Проверьте цену товара');
 const gallery=[...new Set([imageUrl(value.img),...(Array.isArray(value.gallery)?value.gallery:[]).map(imageUrl)])];if(gallery.length>20)fail('Не больше 20 фотографий на товар');
 return{id,name,variantGroup:string(value.variantGroup||'',100,false),variantLabel:string(value.variantLabel||'',80,false),cat:categories[0],categories:[...new Set(categories)],price:Math.round(value.price*100)/100,img:imageUrl(value.img),gallery:[...new Set([imageUrl(value.img),...gallery])],description:string(value.description||'',8000,false),seoTitle:string(value.seoTitle||'',90,false),seoDescription:string(value.seoDescription||'',180,false),seoTags:Array.isArray(value.seoTags)?[...new Set(value.seoTags.slice(0,8).map(t=>string(t,50,false)).filter(Boolean))]:[],sizes:[...new Set(sizes)],sizeKnown:value.sizeKnown!==false,url:typeof value.url==='string'&&/^https:\/\/sizey\.ru(?:\/|$)/.test(value.url)?value.url:'https://sizey.ru',...(value.tag?{tag:string(value.tag,30)}:{})};
}
function bannerValue(value,id){if(!value||typeof value!=='object')fail('Не заполнен баннер');const tone=value.tone;if(!['light','dark'].includes(tone))fail('Выберите цвет логотипа');if(!Number.isInteger(value.position)||value.position<0||value.position>1000)fail('Проверьте порядок баннера');return{id,title:string(value.title,160),image:imageUrl(value.image),tone,category:string(value.category||'Все',80),position:value.position}}
export function contentStore(database,{seedProducts,seedBanners,now=Date.now}={}){
 mkdirSync(dirname(database),{recursive:true});const db=new DatabaseSync(database);db.exec(`PRAGMA journal_mode=WAL;PRAGMA busy_timeout=5000;CREATE TABLE IF NOT EXISTS hub_products(id INTEGER PRIMARY KEY,data TEXT NOT NULL,published INTEGER NOT NULL,version INTEGER NOT NULL DEFAULT 1,updated INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS hub_banners(id TEXT PRIMARY KEY,data TEXT NOT NULL,published INTEGER NOT NULL,version INTEGER NOT NULL DEFAULT 1,updated INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS hub_audit(id INTEGER PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,entity TEXT NOT NULL,created INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS hub_orders(id TEXT PRIMARY KEY,data TEXT NOT NULL,status TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,created INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS hub_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);CREATE TABLE IF NOT EXISTS hub_options(kind TEXT NOT NULL,value_key TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(kind,value_key));`);
 db.exec(`CREATE TABLE IF NOT EXISTS hub_assistant_answers(
  actor TEXT NOT NULL, question_key TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL,
  section TEXT, updated INTEGER NOT NULL, PRIMARY KEY(actor, question_key)
 );`);
 if(!db.prepare("SELECT 1 FROM hub_meta WHERE key='seeded'").get()){
  const products=seedProducts||JSON.parse(readFileSync(new URL('./catalog-seed.json',import.meta.url),'utf8'));
  const banners=seedBanners||[{id:'winter',title:'Тепло. И красиво.',image:'/brand/857220148072.webp',tone:'dark',category:'Все',position:0},{id:'daily',title:'В твоём ритме.',image:'/brand/943151810212.webp',tone:'light',category:'Все',position:1},{id:'season',title:'Новый сезон.',image:'/brand/673427758392.webp',tone:'light',category:'Все',position:2}];
  db.exec('BEGIN');try{for(const p of products)db.prepare('INSERT INTO hub_products VALUES(?,?,1,1,?)').run(p.id,JSON.stringify(productValue(p,p.id)),now());for(const b of banners)db.prepare('INSERT INTO hub_banners VALUES(?,?,1,1,?)').run(b.id,JSON.stringify(bannerValue(b,b.id)),now());db.prepare("INSERT INTO hub_meta VALUES('seeded',?)").run(String(now()));db.prepare("INSERT INTO hub_meta VALUES('catalog-order',?)").run(JSON.stringify(products.map(p=>p.id)));db.prepare("INSERT INTO hub_meta VALUES('categories-order',?)").run(JSON.stringify(seedProducts?['Все',...new Set(products.flatMap(p=>p.categories))]:JSON.parse(readFileSync(new URL('./categories-seed.json',import.meta.url),'utf8'))));db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
 }
 const decode=row=>({...JSON.parse(row.data),published:!!row.published,version:row.version,updated:row.updated});
 const rawList=kind=>db.prepare(`SELECT * FROM hub_${kind} ORDER BY updated DESC,id`).all().map(decode);
 const orderIds=()=>{const existing=rawList('products'),ids=new Set(existing.map(p=>p.id)),saved=JSON.parse(db.prepare("SELECT value FROM hub_meta WHERE key='catalog-order'").get()?.value||'[]').filter(id=>ids.has(id)),known=new Set(saved),created=new Map(db.prepare("SELECT entity,MIN(created) created FROM hub_audit WHERE action='create-products' GROUP BY entity").all().map(r=>[Number(r.entity),r.created]));const missing=existing.filter(p=>!known.has(p.id)).sort((a,b)=>(created.get(b.id)||0)-(created.get(a.id)||0)||b.id-a.id).map(p=>p.id);return[...missing,...saved]};
 const orderRevision=()=>Number(db.prepare("SELECT value FROM hub_meta WHERE key='catalog-order-revision'").get()?.value||0);
 const writeOrder=ids=>{db.prepare("INSERT INTO hub_meta(key,value) VALUES('catalog-order',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(ids));db.prepare("INSERT INTO hub_meta(key,value) VALUES('catalog-order-revision',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(orderRevision()+1))};
 const list=kind=>{const items=rawList(kind);if(kind!=='products')return items;const positions=new Map(orderIds().map((id,i)=>[id,i]));return items.sort((a,b)=>positions.get(a.id)-positions.get(b.id))};
 const normalizedOrder=orderIds();if(!orderRevision()||JSON.stringify(normalizedOrder)!==db.prepare("SELECT value FROM hub_meta WHERE key='catalog-order'").get()?.value)writeOrder(normalizedOrder);
 const audit=(actor,action,entity)=>db.prepare('INSERT INTO hub_audit(actor,action,entity,created) VALUES(?,?,?,?)').run(actor,action,String(entity),now());
 const optionKey=value=>value.normalize('NFKC').replace(/\s+/g,' ').trim().toLocaleLowerCase('ru');
 const optionValue=(kind,value)=>{if(!['categories','sizes'].includes(kind))fail('Неизвестный список');const text=string(value,kind==='categories'?80:40).normalize('NFKC').replace(/\s+/g,' ').trim();if(!text||/[\u0000-\u001f\u007f]/.test(text)||kind==='categories'&&['все','всё'].includes(optionKey(text)))fail('Укажите отдельную категорию товара');return text};
 const revision=()=>Number(db.prepare("SELECT value FROM hub_meta WHERE key='options-revision'").get()?.value||0);
 const bump=()=>db.prepare("INSERT INTO hub_meta(key,value) VALUES('options-revision',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(revision()+1));
 function ensureOption(kind,raw){const value=optionValue(kind,raw),key=optionKey(value),found=db.prepare('SELECT value FROM hub_options WHERE kind=? AND value_key=?').get(kind,key);if(found)return found.value;if(db.prepare('SELECT COUNT(*) n FROM hub_options WHERE kind=?').get(kind).n>=200)fail('В списке может быть не больше 200 значений');db.prepare('INSERT INTO hub_options VALUES(?,?,?)').run(kind,key,value);bump();return value}
 function existingOption(kind,raw){const value=optionValue(kind,raw),found=db.prepare('SELECT value FROM hub_options WHERE kind=? AND value_key=?').get(kind,optionKey(value));if(!found)fail(kind==='categories'?'Сначала создайте категорию в разделе «Категории и размеры»':'Сначала создайте размер в разделе «Категории и размеры»');return found.value}
 // Additive startup migration: preserve all existing products, options and versions.
 db.exec('BEGIN');try{for(const p of list('products')){for(const kind of ['categories','sizes'])for(const value of p[kind])ensureOption(kind,value)}db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
 function options(){const products=list('products'),banners=list('banners'),result={revision:revision(),categories:[],sizes:[]};for(const kind of ['categories','sizes'])result[kind]=db.prepare('SELECT value FROM hub_options WHERE kind=? ORDER BY rowid').all(kind).map(({value})=>({value,used:products.filter(p=>p[kind].some(v=>optionKey(v)===optionKey(value))).length,banners:kind==='categories'?banners.filter(b=>optionKey(b.category)===optionKey(value)).length:0}));return result}
 function mutateOptions(input,actor){if(!input||typeof input!=='object'||!['create','remove'].includes(input.action))fail('Проверьте действие');const kind=input.kind,value=optionValue(kind,input.value),key=optionKey(value);db.exec('BEGIN');let affectedProducts=0,affectedBanners=0,selected;
  try{if(input.action==='create'){const existed=db.prepare('SELECT 1 FROM hub_options WHERE kind=? AND value_key=?').get(kind,key);selected=ensureOption(kind,value);if(!existed)audit(actor,'create-options-'+kind,selected)}else{
   if(input.revision!==revision())throw new ContentError(409,'Список уже изменился. Обновите его и повторите.');
   if(!db.prepare('SELECT 1 FROM hub_options WHERE kind=? AND value_key=?').get(kind,key))throw new ContentError(404,'Значение не найдено');
   let replacement=null;if(input.replacement){const raw=optionValue(kind,input.replacement),found=db.prepare('SELECT value FROM hub_options WHERE kind=? AND value_key=?').get(kind,optionKey(raw));if(!found||optionKey(raw)===key)fail('Выберите другое значение для замены');replacement=found.value}
   const affected=list('products').filter(p=>p[kind].some(v=>optionKey(v)===key));if(affected.length&&!replacement)throw new ContentError(409,'Выберите замену для товаров, где используется это значение');
   for(const p of affected){const values=[...new Set(p[kind].map(v=>optionKey(v)===key?replacement:v))],data=productValue({...p,[kind]:values,...(kind==='sizes'?{sizeKnown:!values.includes('Уточнить размер')}:{})},p.id);db.prepare('UPDATE hub_products SET data=?,version=version+1,updated=? WHERE id=?').run(JSON.stringify(data),now(),p.id);affectedProducts++}
   if(kind==='categories')for(const b of list('banners').filter(b=>optionKey(b.category)===key)){db.prepare('UPDATE hub_banners SET data=?,version=version+1,updated=? WHERE id=?').run(JSON.stringify(bannerValue({...b,category:replacement||'Все'},b.id)),now(),b.id);affectedBanners++}
   db.prepare('DELETE FROM hub_options WHERE kind=? AND value_key=?').run(kind,key);bump();audit(actor,'remove-options-'+kind,value);
  }db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}return{options:options(),selected,affectedProducts,affectedBanners}
 }
 function moveProduct(input,actor){if(!input||!Number.isSafeInteger(input.id)||input.id<=0||input.beforeId!==null&&(!Number.isSafeInteger(input.beforeId)||input.beforeId<=0))fail('Проверьте порядок товаров');db.exec('BEGIN');try{if(input.revision!==orderRevision())throw new ContentError(409,'Порядок уже изменился. Обновите список и повторите.');const ids=orderIds();if(!ids.includes(input.id)||input.beforeId!==null&&!ids.includes(input.beforeId))throw new ContentError(409,'Состав каталога изменился. Обновите список.');if(input.id!==input.beforeId){const next=ids.filter(id=>id!==input.id),position=input.beforeId===null?next.length:next.indexOf(input.beforeId);next.splice(position,0,input.id);if(JSON.stringify(next)!==JSON.stringify(ids)){writeOrder(next);audit(actor,'reorder-products',input.id)}}db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}return{products:list('products'),orderRevision:orderRevision()}}
 function deleteProduct(input,actor){
  if(!input||!Number.isSafeInteger(input.id)||input.id<=0||!Number.isSafeInteger(input.version)||input.version<=0)fail('Проверьте товар и его версию');
  db.exec('BEGIN IMMEDIATE');
  try{
   const product=db.prepare('SELECT version FROM hub_products WHERE id=?').get(input.id);
   if(!product)throw new ContentError(404,'Товар уже удалён');
   if(product.version!==input.version)throw new ContentError(409,'Товар изменился. Проверьте актуальную версию перед удалением.');
   const nextOrder=orderIds().filter(id=>id!==input.id);
   db.prepare('DELETE FROM hub_products WHERE id=?').run(input.id);
   writeOrder(nextOrder);
   audit(actor,'delete-products',input.id);
   const result={products:list('products'),orderRevision:orderRevision()};
   db.exec('COMMIT');
   return result;
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function save(kind,input,actor,id){const existing=id?db.prepare(`SELECT * FROM hub_${kind} WHERE id=?`).get(id):null;if(id&&!existing)throw new ContentError(404,'Запись не найдена');if(existing&&input.version!==existing.version)throw new ContentError(409,'Запись уже изменилась. Обновите список и повторите.');if(typeof input.published!=='boolean')fail('Укажите статус публикации');const newId=id||(kind==='products'?now()*100+randomBytes(1)[0]%100:randomBytes(12).toString('hex'));const data=kind==='products'?productValue(input,newId):bannerValue(input,newId);db.exec('BEGIN');try{if(kind==='products'){data.categories=[...new Set(data.categories.map(v=>existingOption('categories',v)))];data.cat=data.categories[0];data.sizes=[...new Set(data.sizes.map(v=>v==='Без размера'?v:existingOption('sizes',v)))]}if(existing){const result=db.prepare(`UPDATE hub_${kind} SET data=?,published=?,version=version+1,updated=? WHERE id=? AND version=?`).run(JSON.stringify(data),+input.published,now(),id,input.version);if(!result.changes)throw new ContentError(409,'Запись уже изменилась')}else db.prepare(`INSERT INTO hub_${kind} VALUES(?,?,?,1,?)`).run(newId,JSON.stringify(data),+input.published,now());if(kind==='products'&&!existing){const ids=orderIds().filter(id=>id!==newId);writeOrder([newId,...ids])}audit(actor,existing?'update-'+kind:'create-'+kind,newId);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}return decode(db.prepare(`SELECT * FROM hub_${kind} WHERE id=?`).get(newId))}
 function createOrder(input,customer){
  if(!input||!Array.isArray(input.items)||input.items.length<1||input.items.length>40)fail('Корзина пуста или слишком велика');
  const email=String(input.email||'').trim(),address=String(input.address||'').trim(),name=customer?'':String(input.name||'').trim(),phone=customer?customer.phone:String(input.phone||'').trim();
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('Укажите корректную электронную почту');
  if(address.length<5||address.length>500)fail('Укажите полный адрес доставки');
  if(!customer&&(name.length<2||name.length>160))fail('Укажите имя (не менее двух символов)');
  if(!customer&&!/^\+?[0-9 ()-]{10,22}$/.test(phone))fail('Укажите корректный номер телефона');
  const catalog=new Map(list('products').filter(p=>p.published).map(p=>[p.id,p]));
  const items=input.items.map(item=>{
   const product=catalog.get(item.id);
   if(!product||!Number.isInteger(item.qty)||item.qty<1||item.qty>20||typeof item.size!=='string'||!(product.sizes.includes(item.size)||(!product.sizes.length&&item.size==='Без размера')))throw new ContentError(409,'Состав корзины изменился. Обновите корзину');
   return{id:product.id,name:product.name,size:item.size,qty:item.qty,price:product.price,img:product.img};
  });
  const total=items.reduce((sum,item)=>sum+item.price*item.qty,0);
  const id=randomBytes(16).toString('hex'),created=now();
  const data={items,total,email,address,name:customer?'':name,phone,customerId:customer?.id||null};
  db.prepare('INSERT INTO hub_orders(id,data,status,created) VALUES(?,?,?,?)').run(id,JSON.stringify(data),'new',created);
  return{id,created,status:'new',total};
 }
 function deleteOrder(input,actor){const id=input?.id;if(typeof id!=="string"||!/^[a-f0-9]{32}$/.test(id))fail("Некорректный номер заказа");db.exec("BEGIN IMMEDIATE");try{if(!db.prepare("DELETE FROM hub_orders WHERE id=?").run(id).changes)throw new ContentError(404,"Заказ не найден");audit(actor,"delete-order",id);db.exec("COMMIT");return {ok:true}}catch(e){db.exec("ROLLBACK");throw e}}
 return{db,list,save,createOrder,deleteOrder,options,mutateOptions,moveProduct,deleteProduct,orderRevision,publicContent(){const products=list('products').filter(p=>p.published).map(({published,version,updated,...p})=>p),banners=list('banners').filter(b=>b.published).sort((a,b)=>a.position-b.position).map(({published,version,updated,...b})=>b);const available=new Set(products.flatMap(p=>p.categories));const original=JSON.parse(db.prepare("SELECT value FROM hub_meta WHERE key='categories-order'").get()?.value||'[]');return{products,banners,categories:['Все',...new Set([...original.filter(c=>c!=='Все'&&available.has(c)),...available])]};},summary(){const products=list('products'),banners=list('banners');return{products:products.length,publishedProducts:products.filter(p=>p.published).length,banners:banners.filter(b=>b.published).length,categories:options().categories.length,orders:db.prepare('SELECT COUNT(*) n FROM hub_orders').get().n,recent:db.prepare('SELECT action,entity,created FROM hub_audit ORDER BY id DESC LIMIT 12').all()}},orders:()=>db.prepare('SELECT * FROM hub_orders ORDER BY created DESC LIMIT 100').all().map(r=>({...JSON.parse(r.data),id:r.id,status:r.status,version:r.version,created:r.created})),audit,close:()=>db.close()};
}
export function storeImage(mediaDirectory,value){if(!value||typeof value.base64!=='string'||value.base64.length>4200000)fail('Фотография должна быть меньше 3 МБ');const data=Buffer.from(value.base64,'base64');if(data.length>3*1024*1024||data.length<12)fail('Проверьте размер фотографии');let ext;if(data[0]===0xff&&data[1]===0xd8&&data[2]===0xff)ext='jpg';else if(data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))ext='png';else if(data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP')ext='webp';else fail('Поддерживаются JPG, PNG и WebP');const name=createHash('sha256').update(data).digest('hex')+'.'+ext;mkdirSync(mediaDirectory,{recursive:true});writeFileSync(join(mediaDirectory,name),data,{mode:0o644});return'/hub-api/media/'+name}
