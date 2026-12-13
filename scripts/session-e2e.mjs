import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import path from 'node:path'
import {openBuild,root} from './browser.mjs'

const run = await openBuild()
const report = {browser:run.browser.version(), tests:[], postGcHeapBytes:[], errors:[]}
try {
  const page = await run.browser.newPage({viewport:{width:800,height:480}})
  page.on('pageerror', e => report.errors.push(e.message))
  await page.goto(run.origin+'/embedded/rally/')
  const state = name => page.locator('body[data-state="'+name+'"]').waitFor({timeout:60000})
  const button = name => page.locator('[data-act="'+name+'"]')
  await state('menu')
  await page.locator('#menuSettings').click()
  await page.locator('#setSidebar button', {hasText:'GRAPHICS'}).click()
  await button('quality').click()
  assert.match(await button('quality').innerText(), /performance/i)
  await button('quality').click()
  assert.match(await button('quality').innerText(), /enhanced/i)
  await page.locator('#setSidebar button', {hasText:'CAMERA'}).click()
  await page.locator('#fov').fill('65')
  await page.locator('#fov').dispatchEvent('change')
  await page.reload()
  await state('menu')
  await page.locator('#menuSettings').click()
  assert.equal(await page.locator('#fov').inputValue(),'65')
  await page.locator('#setSidebar button', {hasText:'GRAPHICS'}).click()
  assert.match(await button('quality').innerText(), /enhanced/i)
  report.tests.push('Performance and Enhanced selection','FOV and graphic preference persisted after reload')
  await page.reload()
  await state('menu')
  await page.locator('#quick').click()
  await state('racing')
  for (const label of ['Hood','Bumper','Chase','Cockpit']) {
    await page.keyboard.press('c')
    await page.locator('#camTag').filter({hasText:label}).waitFor({timeout:5000})
    assert.equal(await page.locator('#cockpit').isVisible(), label === 'Cockpit')
  }
  report.tests.push('Camera cycled Cockpit -> Hood -> Bumper -> Chase -> Cockpit cleanly during racing')
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,get:()=>true})
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
  })
  await state('paused')
  await page.locator('#pResume').click()
  await state('racing')
  report.tests.push('Simulated document-hidden event paused driving; explicit resume restored racing')
  const cdp=await page.context().newCDPSession(page)
  for (let i=0;i<5;i++) {
    await page.keyboard.press('Escape')
    await state('paused')
    await page.locator('#pRestart').click()
    await state('racing')
    await cdp.send('HeapProfiler.collectGarbage')
    const heap=await cdp.send('Runtime.getHeapUsage')
    report.postGcHeapBytes.push(heap.usedSize)
  }
  report.tests.push('Five stage restarts returned to racing')
  assert.deepEqual(report.errors,[])
  report.caveat='Post-GC values cover V8 heap only; five samples do not establish a long-run memory bound.'
  console.log(JSON.stringify(report))
  await writeFile(path.join(root,'docs/qa/session.json'),JSON.stringify(report,null,2))
} finally {await run.close()}
