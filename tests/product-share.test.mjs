import test from 'node:test';
import assert from 'node:assert/strict';
import {productLink,shareProductLink} from '../src/productShare.ts';

const product={id:123,name:'Парка'};
const url='https://sizey.ru/?product=123';

function mockNavigator(t, value){
 t.mock.method(globalThis,'navigator',()=>value,{getter:true});
}

test('product link points to the exact variant id',()=>{
 assert.equal(productLink(product.id),url);
 assert.equal(productLink(456),'https://sizey.ru/?product=456');
});

test('mobile uses the native share sheet',async t=>{
 let sent;
 mockNavigator(t,{share:async data=>{sent=data},canShare:()=>true});
 assert.equal(await shareProductLink(product,false),'shared');
 assert.deepEqual(sent,{title:product.name,url});
});

test('desktop always copies the direct product link',async t=>{
 let copied;
 mockNavigator(t,{share:async()=>{assert.fail('Do not open share sheet on desktop')},clipboard:{writeText:async text=>{copied=text}}});
 assert.equal(await shareProductLink(product,true),'copied');
 assert.equal(copied,url);
});

test('mobile without native share copies the direct link',async t=>{
 let copied;
 mockNavigator(t,{clipboard:{writeText:async text=>{copied=text}}});
 assert.equal(await shareProductLink(product,false),'copied');
 assert.equal(copied,url);
});

test('cancellation does not copy anything',async t=>{
 mockNavigator(t,{share:async()=>{throw new DOMException('Cancelled','AbortError')},clipboard:{writeText:async()=>assert.fail('No copying on cancellation')}});
 assert.equal(await shareProductLink(product,false),'cancelled');
});

test('blocked share falls back to copying',async t=>{
 let copied;
 mockNavigator(t,{share:async()=>{throw new DOMException('Blocked','NotAllowedError')},clipboard:{writeText:async text=>{copied=text}}});
 assert.equal(await shareProductLink(product,false),'copied');
 assert.equal(copied,url);
});
