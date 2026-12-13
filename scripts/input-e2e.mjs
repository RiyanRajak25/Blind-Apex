import assert from 'node:assert/strict'
import {join} from 'node:path'
import {mkdir,writeFile} from 'node:fs/promises'
import {root,openBuild} from './browser.mjs'

const run=await openBuild()
const output=join(root,'docs/qa')
try {
  await mkdir(output,{recursive:true})
  const browser=run.browser
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:780,height:390},deviceScaleFactor:1})
  await page.goto(run.origin+'/embedded/rally/')
  await page.locator('#quick').tap()
  await page.locator('body[data-state="racing"]').waitFor()
  const point=async key=>{
    const box=await page.locator('[data-key="'+key+'"]').boundingBox()
    assert.ok(box&&box.width>0)
    return {x:box.x+box.width/2,y:box.y+box.height/2}
  }
  const gas=await point('w'), right=await point('d')
  const dev=await page.context().newCDPSession(page)
  const touch=(type,touchPoints)=>dev.send('Input.dispatchTouchEvent',{type,touchPoints})
  await touch('touchStart',[{...gas,id:1}])
  await touch('touchStart',[{...gas,id:1},{...right,id:2}])
  await page.locator('#speed').filter({hasText:/[1-9]/}).waitFor()
  await page.screenshot({path:join(output,'touch.png')})
  await touch('touchEnd',[])
  await page.locator('#pause').tap()
  await page.locator('body[data-state="paused"]').waitFor()
  await page.close()
  const pad=await browser.newPage({viewport:{width:720,height:510}})
  await pad.addInitScript(()=>{
    window.padState=null
    Object.defineProperty(navigator,'getGamepads',{value:()=>[window.padState,null,null,null]})
  })
  await pad.goto(run.origin+'/embedded/rally/');await pad.locator('#quick').click()
  await pad.locator('body[data-state="racing"]').waitFor()
  await pad.evaluate(()=>{
    const buttons=Array.from({length:17},()=>({pressed:false,value:0,touched:false}))
    buttons[7]={pressed:true,value:.8,touched:true}
    window.padState={id:'standard-test-controller',index:0,mapping:'standard',connected:true,axes:[.05,0,0,0],buttons}
    window.dispatchEvent(new Event('gamepadconnected'))
  })
  await pad.locator('#speed').filter({hasText:/[1-9]/}).waitFor()
  await pad.evaluate(()=>{window.padState=null;window.dispatchEvent(new Event('gamepaddisconnected'))})
  await pad.keyboard.press('Escape'); await pad.locator('body[data-state="paused"]').waitFor()
  await writeFile(join(output,'inputs.json'),JSON.stringify({browser:browser.version(),tests:['landscape phone viewport','simultaneous throttle + steering touch contacts','touch release and pause','emulated standard-mapping analog throttle','emulated pad disconnect'],hardwareTested:false},null,2))
} finally {await run.close()}
