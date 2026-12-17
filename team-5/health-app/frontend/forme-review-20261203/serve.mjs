import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root=path.dirname(fileURLToPath(import.meta.url));
const assetRoot=path.resolve(root,'../../mobile/assets/forme');
const pages=new Set(['index.html','app.js','styles.css','extensions.css','ai.css','ai.js','onboard.js','catalog.js','badges.js','meals.js','meals.css','training-model.js','movement-demo.js','movement-demo.css','motion-data.js','motion-figure.js','motion-svg.js','subscription.js','subscription.css']);
const assets=new Set(['exercises-woman-01.png','exercises-woman-02.png','exercises-woman-03.png','exercises-woman-04.png','yogurt-berries.png','tofu-rice-bowl.jpg','training.png','meals-atlas-01.png','meals-atlas-02.png','meals-atlas-03.png','meals-atlas-04.png','meals-atlas-05.png','lemon-chicken.png','salmon-greens.png','overnight-oats.jpg','chicken-rice-bowl.jpg','eggs-toast.jpg']);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg'};
const port=Number(process.env.FORME_REVIEW_PORT||8843);
http.createServer(async(req,res)=>{
 try{
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  const asset=pathname.startsWith('/assets/')?pathname.slice(8):null;
  const page=pathname==='/'?'index.html':pathname.slice(1);
  const file=asset&&assets.has(asset)?path.join(assetRoot,asset):pages.has(page)?path.join(root,page):null;
  if(!file){res.writeHead(404);res.end('Not found');return;}
  const body=await readFile(file);
  res.writeHead(200,{'Content-Type':mime[path.extname(file)],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; img-src 'self' blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'none'; frame-src 'self'; object-src 'none'; base-uri 'none'"});
  res.end(req.method==='HEAD'?undefined:body);
 }catch{res.writeHead(500);res.end('Could not load preview');}
}).listen(port,'127.0.0.1',()=>console.log(`Forme review: http://127.0.0.1:${port}`));
