import test from 'node:test';
import assert from 'node:assert/strict';
import {productIdFromUrl,productRoute} from '../src/productHistory.ts';

test('a selected variant gets a clean individual URL',()=>{
 assert.deepEqual(productRoute(123,'https://sizey.ru/?tab=catalog'),{url:'/?product=123',baseUrl:'/?tab=catalog'});
 assert.equal(productRoute(456,'https://sizey.ru/?product=123').url,'/?product=456');
});

test('direct link closes to the storefront without product parameter',()=>{
 assert.deepEqual(productRoute(123,'https://sizey.ru/?product=123'),{url:'/?product=123',baseUrl:'/'});
 assert.equal(productRoute(123,'https://sizey.ru/?blog=winter&product=123').baseUrl,'/?blog=winter');
});

test('direct link parser accepts only positive integer product ids',()=>{
 assert.equal(productIdFromUrl('https://sizey.ru/?product=123'),123);
 for(const suffix of ['', '?product=0','?product=-1','?product=1.5','?product=abc'])assert.equal(productIdFromUrl('https://sizey.ru/'+suffix),null);
});
