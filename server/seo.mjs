export function sitemap(products,articles){
 const root='https://sizey.ru/';
 const urls=new Set([root,root+'?tab=catalog',root+'?blog=1',root+'privacy/']);
 for(const p of products)if(Number.isSafeInteger(p.id)&&p.id>0)urls.add(root+'?product='+p.id);
 for(const a of articles)if(typeof a.slug==='string'&&a.slug)urls.add(root+'?blog='+encodeURIComponent(a.slug));
 const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+[...urls].map(u=>'  <url><loc>'+escape(u)+'</loc></url>').join('\n')+'\n</urlset>\n';
}
