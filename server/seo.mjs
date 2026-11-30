export function sitemap(products,articles){
 const root='https://sizey.ru/';
 const urls=new Set([root,root+'?tab=catalog',root+'?blog=1',root+'privacy/']);
 for(const p of products)if(Number.isSafeInteger(p.id)&&p.id>0)urls.add(root+'?product='+p.id);
 for(const a of articles)if(typeof a.slug==='string'&&a.slug)urls.add(root+'?blog='+encodeURIComponent(a.slug));
 const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+[...urls].map(u=>'  <url><loc>'+escape(u)+'</loc></url>').join('\n')+'\n</urlset>\n';
}

export function productHtml(html,product){
 const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
 const plain=value=>String(value??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
 const url='https://sizey.ru/?product='+product.id;
 const title=plain(product.seoTitle)||product.name+' — SIZEY';
 const description=(plain(product.seoDescription)||plain(product.description)||product.name+' — SIZEY').slice(0,180);
 let image;try{const u=new URL(product.img,'https://sizey.ru/');if(['http:','https:'].includes(u.protocol))image=u.href}catch{}
 const schema={'@context':'https://schema.org','@type':'Product',name:product.name,description,sku:String(product.id),url,...(image?{image}:{}),offers:{'@type':'Offer',price:product.price,priceCurrency:'RUB',url}};
 const tags='<link data-server-seo rel="canonical" href="'+esc(url)+'"/><script data-server-seo type="application/ld+json">'+JSON.stringify(schema).replaceAll('<','\\u003c')+'</script>';
 return html.replace(/<title>[^<]*<\/title>/,()=>'<title data-server-seo>'+esc(title)+'</title>').replace(/<meta name="description" content="[^"]*"\s*\/?\s*>/,()=>'<meta data-server-seo name="description" content="'+esc(description)+'"/>').replace('</head>',()=>tags+'</head>');
}
