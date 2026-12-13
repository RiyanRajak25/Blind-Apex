import assert from 'node:assert/strict'
import {mkdir, writeFile} from 'node:fs/promises'
import path from 'node:path'
import {openBuild,root} from './browser.mjs'

const ALLOWED_EXTERNAL = new Set([
  'https://sdk.crazygames.com/crazygames-sdk-v3.js',
])

const results = path.join(root,'docs','qa')
await mkdir(results,{recursive:true})
const run = await openBuild()
const errors = []
try {
  const context = await run.browser.newContext({viewport:{width:1000,height:640}})
  const page = await context.newPage()
  const requests = new Set()
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => requests.add(request.url()))
  await page.goto(run.origin+'/frame')
  const frame = page.frameLocator('iframe')
  const body = frame.locator('body')
  const state = async name => {
    await frame.locator('body[data-state="'+name+'"]').waitFor({timeout:60000})
  }
  await state('menu')
  await frame.locator('#quick').click()
  await state('countdown')
  await frame.locator('#cockpit').waitFor({state:'visible'})
  await state('racing')
  for (const label of ['Hood','Bumper','Chase','Cockpit']) {
    await page.keyboard.press('c')
    await frame.locator('#camTag').filter({hasText:label}).waitFor({timeout:5000})
  }
  await frame.locator('#cockpit').waitFor({state:'visible'})
  await page.keyboard.down('ArrowUp')
  await frame.locator('#speed').filter({hasText:/[1-9]/}).waitFor({timeout:25000})
  await page.keyboard.up('ArrowUp')
  await page.screenshot({path:path.join(results,'race.png')})
  await page.keyboard.press('Escape')
  await state('paused')
  await page.keyboard.press('Escape')
  await state('racing')
  await context.setOffline(true)
  await page.keyboard.press('r')
  await state('racing')
  const timings = await body.evaluate(async () => {
    const times = []
    let last = performance.now()
    do {
      const next = await new Promise(resolve => requestAnimationFrame(resolve))
      times.push(next-last)
      last = next
    } while (times.length < 45)
    times.sort((a,b)=>a-b)
    return {medianFrameMs:times[22],p95FrameMs:times[42],frames:times.length}
  })
  await context.setOffline(false)
  await page.reload()
  await state('menu')
  await page.screenshot({path:path.join(results,'menu.png')})
  const external = [...requests].filter(
    url=>/^https?:/.test(url)&&!url.startsWith(run.origin+'/')&&!ALLOWED_EXTERNAL.has(url)
  )
  assert.deepEqual(external,[])
  assert.deepEqual(errors,[])
  console.log(JSON.stringify(timings))
  await writeFile(path.join(results,'browser.json'),JSON.stringify({
    browser:run.browser.version(),viewport:[1000,640],headless:true,requests:requests.size,
    tests:['nested-path iframe','fresh launch','4-camera cycle (Cockpit/Hood/Bumper/Chase)','keyboard acceleration','pause','resume','offline recovery','reload'],
    timings,external,errors
  },null,2))
} finally {await run.close()}
