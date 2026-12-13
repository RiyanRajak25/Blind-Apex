import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {openBuild,root} from './browser.mjs'

async function steerStep(page) {
  await page.evaluate(() => {
    const phase = document.body.dataset.state || ''
    if (phase !== 'racing') return
    const c = document.getElementById('map')
    if (!c) return
    const g = c.getContext('2d')
    const yTop = 165, h = 95
    const img = g.getImageData(0, yTop, c.width, h).data
    const carOriginY = c.height * 0.84, carOriginX = c.width * 0.5
    let nearSum = 0, nearCnt = 0
    for (let row = h - 1; row >= 0; row -= 2) {
      const yCanvas = yTop + row
      let runStart = -1, rowSum = 0, rowW = 0
      for (let x = 6; x < c.width - 6; x++) {
        if (yCanvas > 246 && Math.abs(x - carOriginX) < 12) continue
        const o = (row * c.width + x) * 4
        const r = img[o], gr = img[o + 1], b = img[o + 2]
        const isGrid = r < 55 && gr < 65 && b < 75
        const isOrangeTick = r > 220 && gr > 115 && gr < 185 && b < 90
        const isRoad = !isGrid && !isOrangeTick && (r + gr + b > 205)
        if (isRoad) { if (runStart < 0) runStart = x }
        else if (runStart >= 0) {
          const len = x - runStart
          if (len >= 4) { rowSum += ((runStart + x - 1) * 0.5) * len; rowW += len }
          runStart = -1
        }
      }
      if (rowW > 0 && yCanvas >= 224 && yCanvas <= 246) {
        nearSum += Math.atan2(rowSum / rowW - carOriginX, carOriginY - yCanvas)
        nearCnt++
      }
    }
    const err = nearCnt ? nearSum / nearCnt : 0
    const kmh = Number(document.getElementById('speed')?.textContent || '0')
    const targetKmh = Math.abs(err) > 0.28 ? 44 : Math.abs(err) > 0.12 ? 66 : 92
    const thr = Math.max(0, Math.min(1, (targetKmh - kmh) * 0.08))
    const brk = Math.max(0, Math.min(1, (kmh - targetKmh - 5) * 0.09))
    const pad = window.__qaPad
    if (pad) {
      pad.axes[0] = Math.max(-1, Math.min(1, err * 2.4))
      pad.buttons[7] = { pressed: thr > 0.05, value: thr, touched: thr > 0.05 }
      pad.buttons[6] = { pressed: brk > 0.05, value: brk, touched: brk > 0.05 }
    }
  })
}

const out=join(root,'docs','qa','footage')
await mkdir(out,{recursive:true})
const run=await openBuild()
try {
  for (const [name,width,height] of [['landscape',1280,720],['portrait',720,1080]]) {
    const page=await run.browser.newPage({viewport:{width,height},deviceScaleFactor:1})
    await page.addInitScript(() => {
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false }))
      window.__qaPad = { id: 'sub-wheel', index: 0, mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons }
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [window.__qaPad, null, null, null] })
    })
    await page.goto(run.origin+'/embedded/rally/')
    await page.locator('#menuPlay').click()
    await page.locator('[data-act="mode-coop"]').click()
    await page.locator('#startStageBtn').click()
    await page.locator('body[data-state="racing"]').waitFor({timeout:60000})
    const clean = await page.addStyleTag({content:'#hud .hud-top,#hud .slip-card,#hud .hud-bl,#hud .hud-br,#centerFlash,#hud .touch,#practiceMap,#copilot {visibility:hidden!important}'})
    for (let k=0;k<30;k++) { await steerStep(page); await page.waitForTimeout(55) }
    await page.screenshot({path:join(out,name+'-cover.png')})
    await clean.evaluate(el=>el.remove())

    const clipClean = await page.addStyleTag({content:'#copilot,#practiceMap,#hud .touch {visibility:hidden!important}'})
    const session=await page.context().newCDPSession(page)
    const folder=join(out,name)
    await mkdir(folder,{recursive:true})
    const frames=[],writes=[]
    session.on('Page.screencastFrame', event=>{
      const filename='frame-'+String(frames.length).padStart(5,'0')+'.jpg'
      frames.push({filename,time:event.metadata.timestamp})
      writes.push(writeFile(join(folder,filename),Buffer.from(event.data,'base64')))
      void session.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(()=>{})
    })
    await session.send('Page.startScreencast',{format:'jpeg',quality:88,everyNthFrame:2,maxWidth:width,maxHeight:height})
    const t0 = Date.now()
    let switchedChase = false
    while (Date.now() - t0 < 16800) {
      await steerStep(page)
      if (!switchedChase && Date.now() - t0 > 9500) {
        switchedChase = true
        for (let c=0;c<3;c++) await page.keyboard.press('c') // Cockpit -> Chase highlight
      }
      await page.waitForTimeout(45)
    }
    await session.send('Page.stopScreencast')
    await clipClean.evaluate(el=>el.remove())
    await Promise.all(writes)
    if(frames.length<45) throw Error('Insufficient frame delivery for '+name)
    const timeline=['ffconcat version 1.0']
    frames.forEach((frame,i)=>{
      timeline.push("file '"+frame.filename+"'")
      if(i+1<frames.length) timeline.push('duration '+Math.max(.01,frames[i+1].time-frame.time).toFixed(5))
    })
    await writeFile(join(folder,'timing.ffconcat'),timeline.join('\n')+'\n')
    await page.close()
  }
} finally {await run.close()}
