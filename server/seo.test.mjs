import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sitemap} from './seo.mjs';
test('sitemap uses supplied public catalog and blog only',()=>{const xml=sitemap([{id:42},{id:42},{id:-1}],[{slug:'new & style'}]);assert.match(xml,/https:\/\/sizey\.ru\/\?product=42/);assert.equal(xml.split('product=42').length,2);assert.ok(!xml.includes('product=-1'));assert.ok(xml.includes('blog=new%20%26%20style'));assert.ok(!xml.includes('hub.sizey.ru'));});
