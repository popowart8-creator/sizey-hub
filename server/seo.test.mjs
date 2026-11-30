import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sitemap} from './seo.mjs';
test('sitemap uses supplied public catalog and blog only',()=>{const xml=sitemap([{id:42},{id:42},{id:-1}],[{slug:'new & style'}]);assert.match(xml,/https:\/\/sizey\.ru\/\?product=42/);assert.equal(xml.split('product=42').length,2);assert.ok(!xml.includes('product=-1'));assert.ok(xml.includes('blog=new%20%26%20style'));assert.ok(!xml.includes('hub.sizey.ru'));});

import {productHtml} from './seo.mjs';
import assertSeo from 'node:assert/strict';
const rendered=productHtml('<head><title>Old</title><meta name="description" content="Old"/></head>',{id:12,name:'Платье </script>',description:'<b>Ткань</b>',price:1990,img:'/photo.webp'});
assertSeo.ok(rendered.includes('https://sizey.ru/?product=12'));
assertSeo.ok(rendered.includes('1990'));
assertSeo.ok(!rendered.includes('Платье </script>'));
