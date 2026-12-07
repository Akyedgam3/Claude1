// متجر الموقع (mizan-updates) مع اللوحة المحلية: wrangler dev على 8789 جاهز بـ PayPal وهمي (شوف shop.mts)، والموقع على 8800 (python3 -m http.server)، وبعدين: node panel/test/site-shop.mjs <مجلد الصور>
import http from 'node:http';
import { createRequire } from 'node:module';
const require = createRequire('/workspace/Claude1/');
const { chromium } = require('playwright');
const OUT = process.argv[2];
const orders = new Map(); let n = 0;
const mock = http.createServer((req, res) => { let raw=''; req.on('data',c=>raw+=c); req.on('end',()=>{
  const send=(c,b)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(b));};
  if (req.url==='/v1/oauth2/token') return send(200,{access_token:'T'});
  if (req.url==='/v2/checkout/orders'&&req.method==='POST'){const b=JSON.parse(raw);const id=`SITE${Date.now()}${++n}`;orders.set(id,{amount:b.purchase_units[0].amount.value});return send(201,{id,status:'CREATED'});}
  const m=/^\/v2\/checkout\/orders\/([^/]+)(\/capture)?$/.exec(req.url); if(m){const o=orders.get(m[1]); if(!o) return send(404,{});
    return send(201,{id:m[1],status:'COMPLETED',payer:{email_address:'b@example.com'},purchase_units:[{payments:{captures:[{id:'C',status:'COMPLETED',amount:{currency_code:'USD',value:o.amount}}]}}]});}
  send(404,{});});});
await new Promise(r=>mock.listen(8799,'127.0.0.1',r));
const FAKE_SDK = `window.paypal={FUNDING:{CARD:'card',PAYPAL:'paypal'},Buttons(o){return{isEligible:()=>true,render(el){const b=document.createElement('button');b.type='button';b.className='fake-pp';b.textContent=o.fundingSource==='card'?'Debit or Credit Card':'PayPal';if(o.fundingSource==='card')b.dataset.card='1';b.style.cssText='width:100%;height:45px;background:#ffc439;border:0;border-radius:4px;font-weight:700';
b.onclick=async()=>{let ok=true;await o.onClick({}, {resolve:()=>{},reject:()=>{ok=false}});if(!ok)return;let id;try{id=await o.createOrder();}catch(e){return}await o.onApprove({orderID:id});};el.append(b);return Promise.resolve();}}}};`;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
const fails=[]; const check=(ok,w)=>{if(!ok)fails.push(w);console.log(ok?'✓':'✗',w);};
for (const [name, vp] of [['desk',{width:1280,height:900}],['phone',{width:390,height:844}]]) {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1 });
  await ctx.addInitScript(()=>{ window.WAZN_PANEL='http://127.0.0.1:8789'; });
  await ctx.route(/paypal\.com\/sdk\/js/, r=>r.fulfill({contentType:'text/javascript',body:FAKE_SDK}));
  await ctx.route(/fonts\.(googleapis|gstatic)/, r=>r.abort());
  const p = await ctx.newPage(); p.on('pageerror',e=>fails.push('pageerror '+e.message));
  await p.goto('http://127.0.0.1:8800/index.html');
  const lp = p.locator('dialog.lang-pick');
  check(await lp.isVisible(), name+': language picker on first visit');
  await p.screenshot({ path: `${OUT}/${name}-lang.png` });
  if (name==='desk') {
    await lp.locator('button[value=tr]').click();
    await p.waitForURL(/\/tr\//); check(true, 'tr chosen → /tr/');
    await p.goto('http://127.0.0.1:8800/index.html'); await p.waitForURL(/\/tr\//); check(true,'remembered: home redirects to tr');
    await p.locator('#pricing').scrollIntoViewIfNeeded(); await p.screenshot({path:`${OUT}/tr-pricing.png`});
    await p.locator('a[hreflang=ar]').first().evaluate(a=>a.click()); await p.waitForURL(/index\.html$/);
    check(!(await p.locator('dialog.lang-pick').isVisible()), 'back to Arabic, no picker');
  } else await lp.locator('button[value=ar]').click();
  await p.locator('#pricing').scrollIntoViewIfNeeded();
  await p.locator('#pricing').screenshot({ path: `${OUT}/${name}-pricing.png` });
  await p.locator('[data-add=annual]').click();
  await p.locator('.shop-tabs [data-product=cloud]').click();
  await p.locator('[data-add=monthly]').click();
  await p.locator('.shop-tabs [data-product=mobile]').click();
  await p.locator('[data-add=monthly]').click();
  check((await p.locator('.cart-fab b').textContent())==='3', name+': badge 3');
  await p.locator('.cart-fab').click();
  await p.locator('.fake-pp[data-card]').waitFor();
  await p.locator('[data-inc="2"]').click();
  check((await p.locator('.cart-sum b').textContent())==='$97.97', name+': total 97.97');
  await p.locator('.fake-pp[data-card]').click();
  check(await p.locator('.cart-err').isVisible(), name+': needs buyer');
  await p.fill('input[name=name]','محل تجربة'); await p.fill('input[name=phone]','+963 999 111 222');
  await p.screenshot({ path: `${OUT}/${name}-cart.png` });
  await p.locator('.fake-pp[data-card]').click();
  await p.locator('.cart-done').waitFor({timeout:15000});
  const codes = await p.locator('.code-row code').allTextContents();
  check(codes.length===3 && codes.every(c=>/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(c)), name+': 3 codes '+codes.join(' '));
  await p.screenshot({ path: `${OUT}/${name}-done.png` });
  await p.locator('[data-close]').click();
  check((await p.locator('.cart-fab b').textContent())==='0', name+': cart emptied');
  await p.locator('.cart-fab').click(); await p.locator('[data-orders]').click();
  await p.locator('.order-card').first().waitFor();
  check((await p.locator('.order-card code').count())===3, name+': my orders shows codes');
  await ctx.close();
}
await b.close(); mock.close();
console.log(fails.length?'FAIL\n'+fails.join('\n'):'كلو تمام'); process.exit(fails.length?1:0);
