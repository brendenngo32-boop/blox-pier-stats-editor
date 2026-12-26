"""Run from the repo root with Playwright Python and Chromium installed."""
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
srv=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
Thread(target=srv.serve_forever,daemon=True).start()
url='http://127.0.0.1:%s/docs/'%srv.server_port
with sync_playwright() as pw:
 b=pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
 p=b.new_page(has_touch=True)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('requestfailed',lambda r:print('failed',r.url[:125],r.failure))
 p.goto(url+'fish-viewer/')
 p.locator('#loading').wait_for(state='hidden')
 assert '149 of 149' in p.locator('#count-sub').inner_text()
 p.set_default_timeout(6000)
 p.locator('#btn-spin').click()
 for name in ['Barreleye','Atlantic Spadefish','Astral Oarfish','Whale Shark']:
  p.locator('#search').fill(name)
  p.locator('.name').filter(has_text=name).first.click()
  p.locator('[data-view=side]').click()
  p.wait_for_timeout(350)
  assert p.locator('#fish-title').inner_text()==name
  for angle in ['front','top','threequarter']:
   p.locator('[data-view='+angle+']').click()
 p.goto(url)
 p.evaluate("""async()=>{fishLibrary=await import('./fish-library.mjs');fishAssets=await fishLibrary.loadCatalog();
 state.defaults=await(await fetch('../defaults.json')).json();state.overrides={};
 await loadZonesView();
 document.body.insertAdjacentHTML('beforeend','<div id="test" style="position:fixed;inset:0;background:black;z-index:999999;overflow:auto"></div>');
 window.make=id=>{let c=document.createElement('canvas');document.querySelector('#test').append(c);attachFishCanvas(c,id);return c}
 }""")
 assert p.locator('#zonesView canvas').count()>=126
 for width,height in [(1280,720),(740,360)]:
  p.set_viewport_size(dict(width=width,height=height))
  assert not p.evaluate("""()=>{document.querySelector('#test').replaceChildren();let failures=[];
  for(const id of Object.keys(fishAssets.models)){const c=make(id),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
  if(c.width!==204||!a.some((v,i)=>i%4===3&&v))failures.push(id)}
  return failures}""")
  c=p.locator('#test canvas').first
  old=c.evaluate('c=>c.toDataURL()')
  c.hover();p.mouse.down();p.mouse.move(56,36,steps=3);p.mouse.up()
  new=c.evaluate('c=>c.toDataURL()')
  c.hover();p.mouse.wheel(0,-160);p.wait_for_timeout(250)
  assert old!=new and new!=c.evaluate('c=>c.toDataURL()')
  touch=p.context.new_cdp_session(p)
  before=c.evaluate('c=>c.toDataURL()')
  for kind,delta in [('touchStart',10),('touchMove',20),('touchEnd',0)]:
   touch.send('Input.dispatchTouchEvent',dict(type=kind,touchPoints=[dict(x=34+i*delta,y=25,id=i+1) for i in [-1,1]] if delta else []))
  p.wait_for_timeout(150)
  assert before!=c.evaluate('c=>c.toDataURL()')
  print(width,height,'all 149 rendered; rotation, wheel and pinch passed')
 assert not errors, errors
 b.close()
srv.shutdown()
