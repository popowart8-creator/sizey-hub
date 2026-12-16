import {createAdmin} from './admin.mjs';
import{test}from'node:test';import assert from'node:assert/strict';import{mkdtempSync,rmSync}from'node:fs';import{tmpdir}from'node:os';import{join}from'node:path';
import{createAuth,initializeDatabase,normalizePhone,credentialEnvelope}from'./auth.mjs';import{hashPassword,verifyPassword}from'./passwords.mjs';
const phone='+79991234567',temporary='Individual-temporary-2026',changed='Customer-new-password-2026',secret='x'.repeat(40);
async function fixture(role='CASHIER'){
 const dir=mkdtempSync(join(tmpdir(),'sizey-auth-')),database=join(dir,'auth.sqlite'),db=initializeDatabase(database);
 db.prepare('INSERT INTO customers VALUES(?,?,?)').run('client-1',phone,1);db.prepare('INSERT INTO credentials(customer,password_hash,must_change,phone_verified,temporary_encrypted) VALUES(?,?,1,1,?)').run('client-1',await hashPassword(temporary),credentialEnvelope(secret).seal(temporary));db.close();
 let staffActive=true,clock=1000000;const calls=[];
 const adminHandler=createAdmin({staffAuth:{login:async()=>({accessToken:'admin-token',user:{id:'admin-1',role}}),me:async()=>({id:'admin-1',role})}});
 const app=createAuth({database,adminHandler,secret,origin:'https://hub.sizey.ru',now:()=>clock,loyalty:async p=>{calls.push(p);return p===phone?{linked:true,balance:321,history:[]}:{linked:false,balance:null,history:[]}},getLoyaltyClient:async id=>id==='11111111-1111-4111-8111-111111111111'?{id,name:'Customer',phone_normalized:phone.slice(1)}:id==='22222222-2222-4222-8222-222222222222'?{id,name:'New client',phone_normalized:'79990001122'}:null,listLoyaltyCustomers:async()=>[{id:'client-1',name:'Customer',phone_normalized:phone.slice(1)}],staffAuth:{login:async(login,password)=>{if(login!=='employee'||password!=='employee-password')throw Error();return{accessToken:'internal-token',user:{id:'employee-1',name:'Employee',role}}},me:async accessToken=>{if(!staffActive||accessToken!=='internal-token')throw Error();return{id:'employee-1',name:'Employee',role}}}});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 const post=(path,data,cookie,origin='https://hub.sizey.ru')=>fetch(base+path,{method:'POST',headers:{origin,'Content-Type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)});
 const get=(path,cookie)=>fetch(base+path,{headers:cookie?{cookie}:{}});
 return{post,get,calls,database,base,revokeStaff:()=>{staffActive=false},advance:()=>{clock+=900001},async close(){await new Promise(r=>app.server.close(r));app.close();rmSync(dir,{recursive:true,force:true})}};
}
const cookie=r=>r.headers.get('set-cookie')?.split(';')[0];
test('phone normalization rejects arbitrary identifiers',()=>{assert.equal(normalizePhone('8 (999) 123-45-67'),phone);assert.throws(()=>normalizePhone('admin'));assert.throws(()=>normalizePhone('+1 999 123 4567'))});
test('temporary password requires change; rotation revokes sessions; logout invalidates new session',async()=>{const f=await fixture();try{
 assert.equal((await f.get('/hub-api/loyalty')).status,401);
 assert.equal((await f.post('/hub-api/auth/login',{phone,password:temporary},null,'https://evil.test')).status,403);
 assert.equal((await f.post('/hub-api/auth/login',{phone,password:'wrong-password'})).status,401);
 const login=await f.post('/hub-api/auth/login',{phone,password:temporary});assert.equal(login.status,200);assert.equal((await login.json()).user.mustChangePassword,true);assert.match(login.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Lax/);const old=cookie(login);
 assert.equal((await f.get('/hub-api/loyalty',old)).status,403);
 const change=await f.post('/hub-api/auth/change-password',{currentPassword:temporary,newPassword:changed},old);assert.equal(change.status,200);const current=cookie(change);assert.equal((await change.json()).user.mustChangePassword,false);
 assert.equal((await f.get('/hub-api/auth/me',old)).status,401);
 assert.equal((await f.post('/hub-api/auth/login',{phone,password:temporary})).status,401);
 assert.equal((await f.get('/hub-api/loyalty?phone=+79990000000',current)).status,200);assert.deepEqual(f.calls,[phone]);
 await f.post('/hub-api/auth/logout',{},current);assert.equal((await f.get('/hub-api/auth/me',current)).status,401);
}finally{await f.close()}});
test('registration cannot overwrite existing clients and unverified new phones cannot see loyalty',async()=>{const f=await fixture();try{
 assert.equal((await f.post('/hub-api/auth/register',{phone,password:changed,consent:true})).status,409);
 const r=await f.post('/hub-api/auth/register',{phone:'+79991112233',password:changed,consent:true});assert.equal(r.status,201);const c=cookie(r);assert.equal((await r.json()).user.phoneVerified,false);
 const calls=f.calls.length;const {verificationCode,...pending}=await(await f.get('/hub-api/loyalty',c)).json();assert.match(verificationCode,/^\d{8}$/);assert.deepEqual(pending,{linked:false,pendingVerification:true,balance:null,history:[]});assert.equal(f.calls.length,calls);
 assert.equal((await f.post('/hub-api/auth/request-code',{phone,consent:true})).status,404);
}finally{await f.close()}});
test('SMS opt-in is optional, versioned and captured only for a newly registered account',async()=>{const f=await fixture();try{
 const path='/hub-api/auth/register',form={password:changed,consent:true};
 assert.equal((await f.post(path,{...form,phone:'+79991112231'})).status,201);
 assert.equal((await f.post(path,{...form,phone:'+79991112232',smsConsentVersion:'unknown'})).status,400);
 const opted=await f.post(path,{...form,phone:'8 999 111-22-33',smsConsentVersion:'sizey-sms-v1'});
 assert.equal(opted.status,201);const {user}=await opted.json();assert.equal(user.phoneVerified,false);
 assert.equal((await f.post(path,{...form,phone,smsConsentVersion:'sizey-sms-v1'})).status,409);
 const db=initializeDatabase(f.database);try{
  const records=db.prepare('SELECT * FROM sms_ad_consent').all();
  assert.equal(records.length,1);assert.equal(records[0].customer,user.id);
  assert.equal(records[0].phone,'+79991112233');assert.equal(records[0].version,'sizey-sms-v1');
  assert.match(records[0].copy,/рекламные SMS/);assert.equal(records[0].accepted_at,1000000);
 }finally{db.close()}
}finally{await f.close()}});
test('staff-only delivery consumes encrypted initial password, reset revokes customer sessions',async()=>{const f=await fixture();try{
 assert.equal((await f.get('/hub-api/staff/customers')).status,401);assert.equal((await f.post('/hub-api/staff/issue-password',{phone,identityChecked:true})).status,401);
 const login=await f.post('/hub-api/staff/login',{login:'employee',password:'employee-password'}),s=cookie(login);assert.equal(login.status,200);assert.equal(JSON.stringify(await login.json()).includes('internal-token'),false);
 const list=await(await f.get('/hub-api/staff/customers',s)).json();assert.equal(list.customers[0].temporaryPasswordPending,true);assert.equal(JSON.stringify(list).includes(temporary),false);
 assert.equal((await f.post('/hub-api/staff/issue-password',{phone},s)).status,400);
 const issue=await f.post('/hub-api/staff/issue-password',{phone,identityChecked:true},s);assert.equal(issue.status,200);assert.equal((await issue.json()).temporaryPassword,temporary);
 const customerLogin=await f.post('/hub-api/auth/login',{phone,password:temporary});const customer=cookie(customerLogin);
 const reset=await(await f.post('/hub-api/staff/issue-password',{phone,identityChecked:true},s)).json();assert.notEqual(reset.temporaryPassword,temporary);assert.equal((await f.get('/hub-api/auth/me',customer)).status,401);
 const db=initializeDatabase(f.database),record=db.prepare('SELECT * FROM credentials').get();assert.equal(record.temporary_encrypted,null);assert.equal(await verifyPassword(reset.temporaryPassword,record.password_hash),true);db.close();
 f.revokeStaff();assert.equal((await f.get('/hub-api/staff/customers',s)).status,401);
}finally{await f.close()}});
test('password attempts are rate-limited',async()=>{const f=await fixture();try{for(let i=0;i<10;i++)assert.equal((await f.post('/hub-api/auth/login',{phone,password:'wrong-password'})).status,401);assert.equal((await f.post('/hub-api/auth/login',{phone,password:temporary})).status,429);f.advance();assert.equal((await f.post('/hub-api/auth/login',{phone,password:temporary})).status,200)}finally{await f.close()}});
const cabinetId='11111111-1111-4111-8111-111111111111',newCabinetId='22222222-2222-4222-8222-222222222222';
const cabinetHeaders={Authorization:'Bearer internal-token',origin:'https://hub.sizey.ru','Content-Type':'application/json'};
test('cabinet accepts an existing staff JWT only for client-specific access routes',async()=>{const f=await fixture();try{const r=await fetch(f.base+'/hub-api/staff/clients/'+cabinetId+'/access',{headers:cabinetHeaders});assert.equal(r.status,200);const data=await r.json();assert.equal(data.phone,phone);assert.equal(data.temporaryPasswordPending,true);assert.equal(JSON.stringify(data).includes(temporary),false);assert.equal((await fetch(f.base+'/hub-api/staff/customers',{headers:cabinetHeaders})).status,401);assert.equal((await fetch(f.base+'/hub-api/staff/clients/'+cabinetId+'/access',{headers:{Authorization:'Bearer invalid'}})).status,401)}finally{await f.close()}});
test('cabinet issuance verifies identity and protects against a stale phone in the card',async()=>{const f=await fixture();const path='/hub-api/staff/clients/'+cabinetId+'/issue';const issue=b=>fetch(f.base+path,{method:'POST',headers:cabinetHeaders,body:JSON.stringify(b)});try{assert.equal((await issue({expectedPhone:phone})).status,400);assert.equal((await issue({identityChecked:true,expectedPhone:'+79990000000'})).status,409);const r=await issue({identityChecked:true,expectedPhone:phone,phone:'+79990000000'});assert.equal(r.status,200);const data=await r.json();assert.equal(data.phone,phone);assert.equal(data.temporaryPassword,temporary);const db=initializeDatabase(f.database);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM credential_audit').get().n,1);db.close()}finally{await f.close()}});
test('staff can provision access for a newly created loyalty client without altering loyalty data',async()=>{const f=await fixture();try{const path=f.base+'/hub-api/staff/clients/'+newCabinetId;assert.equal((await(await fetch(path+'/access',{headers:cabinetHeaders})).json()).exists,false);const response=await fetch(path+'/issue',{method:'POST',headers:cabinetHeaders,body:JSON.stringify({identityChecked:true,expectedPhone:'+79990001122'})});assert.equal(response.status,200);const issued=await response.json();const login=await f.post('/hub-api/auth/login',{phone:issued.phone,password:issued.temporaryPassword});assert.equal(login.status,200);assert.equal((await login.json()).user.mustChangePassword,true);assert.deepEqual(f.calls,[])}finally{await f.close()}});
test('cabinet denies non-staff roles and missing clients',async()=>{const denied=await fixture('CUSTOMER');try{assert.equal((await fetch(denied.base+'/hub-api/staff/clients/'+cabinetId+'/access',{headers:cabinetHeaders})).status,403)}finally{await denied.close()}const f=await fixture();try{assert.equal((await fetch(f.base+'/hub-api/staff/clients/33333333-3333-4333-8333-333333333333/access',{headers:cabinetHeaders})).status,404)}finally{await f.close()}});
test('changed loyalty phone can receive access without colliding with the old imported identity',async()=>{const f=await fixture();try{const db=initializeDatabase(f.database);db.prepare('INSERT INTO customers VALUES(?,?,?)').run(newCabinetId,'+79993334455',1);db.close();const r=await fetch(f.base+'/hub-api/staff/clients/'+newCabinetId+'/issue',{method:'POST',headers:cabinetHeaders,body:JSON.stringify({identityChecked:true,expectedPhone:'+79990001122'})});assert.equal(r.status,200);const issued=await r.json();const login=await f.post('/hub-api/auth/login',{phone:issued.phone,password:issued.temporaryPassword});assert.equal(login.status,200);assert.notEqual((await login.json()).user.id,newCabinetId);const check=initializeDatabase(f.database);assert.equal(check.prepare('SELECT phone FROM customers WHERE id=?').get(newCabinetId).phone,'+79993334455');check.close()}finally{await f.close()}});

test('admin client access requires an admin session and explicit phone confirmation',async()=>{
 const f=await fixture('ADMIN');
 const origin='https://admmm.sizey.ru';
 const path='/hub-api/admin/clients/11111111-1111-4111-8111-111111111111/access';
 try{
  assert.equal((await f.get(path)).status,401);
  const login=await f.post('/hub-api/admin/login',{login:'employee',password:'employee-password'},null,origin);
  assert.equal(login.status,200);
  const session=cookie(login);
  const access=await f.get(path,session);
  assert.equal(access.status,200);
  assert.equal((await access.json()).phone,phone);
  assert.equal((await f.post(path,{expectedPhone:phone},session,origin)).status,400);
  assert.equal((await f.post(path,{identityChecked:true,expectedPhone:'+79990000000'},session,origin)).status,409);
  assert.equal((await f.post(path,{identityChecked:true,expectedPhone:phone},session,'https://hub.sizey.ru')).status,403);
  const issued=await f.post(path,{identityChecked:true,expectedPhone:phone},session,origin);
  assert.equal(issued.status,200);
  assert.equal((await issued.json()).temporaryPassword,temporary);
 }finally{await f.close()}
});

test('an existing customer proves account access and keeps their password and session',async()=>{
 const f=await fixture('ADMIN');
 const customerPhone='+79990001122',origin='https://admmm.sizey.ru';
 const path='/hub-api/admin/clients/22222222-2222-4222-8222-222222222222/access';
 try{
  const adminSession=cookie(await f.post('/hub-api/admin/login',{login:'employee',password:'employee-password'},null,origin));
  const imported=initializeDatabase(f.database);
  imported.prepare('INSERT INTO customers VALUES(?,?,?)').run('imported-client',customerPhone,1);
  imported.close();
  const accessWithoutPassword=await(await f.get(path,adminSession)).json();
  assert.equal(accessWithoutPassword.exists,true);
  assert.equal(accessWithoutPassword.hasPassword,false);
  assert.equal(accessWithoutPassword.canConfirm,false);
  const db=initializeDatabase(f.database);
  db.prepare('DELETE FROM customers WHERE id=?').run('imported-client');
  db.close();
  const registration=await f.post('/hub-api/auth/register',{phone:customerPhone,password:changed,consent:true});
  assert.equal(registration.status,201);
  const customerSession=cookie(registration);
  const {verificationCode}=await(await f.get('/hub-api/loyalty',customerSession)).json();
  assert.equal((await(await f.get(path,adminSession)).json()).canConfirm,true);
  const proof={identityChecked:true,expectedPhone:customerPhone};
  assert.equal((await f.post(path,proof,adminSession,origin)).status,400);
  const wrong=verificationCode==='00000000'?'11111111':'00000000';
  assert.equal((await f.post(path,{...proof,verificationCode:wrong},adminSession,origin)).status,400);
  const verified=await f.post(path,{...proof,verificationCode},adminSession,origin);
  assert.deepEqual(await verified.json(),{phoneVerified:true});
  const {user}=await(await f.get('/hub-api/auth/me',customerSession)).json();
  assert.equal(user.phoneVerified,true);
  assert.equal(user.mustChangePassword,false);
  assert.equal((await f.post('/hub-api/auth/login',{phone:customerPhone,password:changed})).status,200);
  assert.equal((await f.post(path,{...proof,verificationCode},adminSession,origin)).status,409);
 }finally{await f.close()}
});
