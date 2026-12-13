import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {openBuild,root} from './browser.mjs'

async function driveCoopStageToFinish(page) {
  const deadline = Date.now() + 180000
  let lowSpdTicks = 0
  let lastDist = ''
  try {
    await page.evaluate(() => {
      const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false }))
      window.__qaPad = {
        id: 'qa-analog-wheel',
        index: 0,
        mapping: 'standard',
        connected: true,
        axes: [0, 0, 0, 0],
        buttons,
      }
      if (!navigator.__qaHooked) {
        navigator.__qaHooked = true
        Object.defineProperty(navigator, 'getGamepads', {
          configurable: true,
          value: () => [window.__qaPad, null, null, null],
        })
      }
      window.dispatchEvent(new Event('gamepadconnected'))
    })

    while (Date.now() < deadline) {
      const st = await page.evaluate(() => {
        const phase = document.body.dataset.state || ''
        if (phase !== 'racing') return { phase, errNear: 0, errFar: 0, kmh: 0, dist: '', steerCmd: 0, cnt: 0, dmgW: '0%' }
        const c = document.getElementById('map')
        if (!c) return { phase, errNear: 0, errFar: 0, kmh: 0, dist: '', steerCmd: 0, cnt: 0, dmgW: '0%' }
        const g = c.getContext('2d')
        const yTop = 155
        const h = 115 // y = 155..270 covers both far lookahead AND beside-bumper U-turns
        const img = g.getImageData(0, yTop, c.width, h).data
        const carOriginY = c.height * 0.84 // ~260.4
        const carOriginX = c.width * 0.5 // 138
        let nearAngleSum = 0, nearCnt = 0
        let farAngleSum = 0, farCnt = 0
        for (let row = h - 1; row >= 0; row -= 2) {
          const yCanvas = yTop + row
          // Skip tiny orange chevron right at origin (x=130..146, y=248..268)
          let runStart = -1
          let rowSum = 0, rowW = 0
          for (let x = 6; x < c.width - 6; x++) {
            if (yCanvas > 246 && Math.abs(x - carOriginX) < 12) continue
            const o = (row * c.width + x) * 4
            const r = img[o], gr = img[o + 1], b = img[o + 2]
            const isGrid = r < 55 && gr < 65 && b < 75
            const isOrangeTick = r > 220 && gr > 115 && gr < 185 && b < 90
            const isRoad = !isGrid && !isOrangeTick && (r + gr + b > 205)
            if (isRoad) {
              if (runStart < 0) runStart = x
            } else if (runStart >= 0) {
              const len = x - runStart
              if (len >= 4) {
                const center = (runStart + x - 1) * 0.5
                rowSum += center * len
                rowW += len
              }
              runStart = -1
            }
          }
          if (rowW > 0) {
            const bestCenter = rowSum / rowW
            const dy = carOriginY - yCanvas
            const ang = Math.atan2(bestCenter - carOriginX, dy)
            if (yCanvas >= 226 && yCanvas <= 246) { // ~16-40m directly ahead -> pure pursuit steer!
              nearAngleSum += ang
              nearCnt++
            } else if (yCanvas >= 165 && yCanvas < 226) { // 40-112m ahead -> braking speed lookahead ONLY!
              farAngleSum += ang
              farCnt++
            }
          }
        }
        const errNear = nearCnt ? nearAngleSum / nearCnt : (farCnt ? farAngleSum / farCnt : 0)
        const errFar = farCnt ? farAngleSum / farCnt : errNear
        const kmh = Number(document.getElementById('speed')?.textContent || '0')
        const dist = document.getElementById('distLeft')?.textContent || ''
        const dmgW = document.getElementById('dmgFill')?.style.width || '0%'

        // Pure-pursuit angle toward 16-40m ahead ONLY (never pre-steer off straight for a distant turn!)
        const steerCmd = Math.max(-1, Math.min(1, errNear * 2.55))
        const absAng = Math.max(Math.abs(errNear), Math.abs(errFar))
        const targetKmh = absAng > 0.32 ? 36 : absAng > 0.14 ? 54 : 76
        const thr = Math.max(0, Math.min(1, (targetKmh - kmh) * 0.08))
        const brk = Math.max(0, Math.min(1, (kmh - targetKmh - 4) * 0.09))

        const pad = window.__qaPad
        if (pad) {
          pad.axes[0] = steerCmd
          pad.buttons[7] = { pressed: thr > 0.05, value: thr, touched: thr > 0.05 }
          pad.buttons[6] = { pressed: brk > 0.05, value: brk, touched: brk > 0.05 }
        }
        return { phase, errNear, errFar, kmh, dist, steerCmd, cnt: nearCnt + farCnt, dmgW }
      })
      if (st.phase === 'results') return
      lastDist = st.dist

      if (st.kmh < 5) {
        lowSpdTicks++
        if (lowSpdTicks > 40) {
          await page.keyboard.press('KeyR')
          lowSpdTicks = 0
        }
      } else {
        lowSpdTicks = 0
      }
      await page.waitForTimeout(35)
    }
    throw new Error('Timed out waiting for stage finish at ' + lastDist)
  } finally {
    await page.evaluate(() => {
      if (window.__qaPad) {
        window.__qaPad.axes[0] = 0
        window.__qaPad.buttons[7] = { pressed: false, value: 0, touched: false }
        window.__qaPad.buttons[6] = { pressed: false, value: 0, touched: false }
        window.__qaPad = null
        window.dispatchEvent(new Event('gamepaddisconnected'))
      }
    }).catch(() => {})
  }
}

const run = await openBuild()
try {
  const page = await run.browser.newPage({viewport:{width:840,height:550}})
  page.setDefaultTimeout(30000)
  await page.goto(run.origin+'/embedded/rally/')
  const act = name => page.locator('[data-act="'+name+'"]').last().click()
  const state = name => page.locator('body[data-state="'+name+'"]').waitFor({timeout:180000})
  const career = () => page.evaluate(()=>JSON.parse(localStorage.getItem('blind-apex/career-v1')))

  await page.locator('#menuPlay').click()
  await page.locator('[data-act="mode-coop"]').click()
  await page.locator('#tabCustom').click()
  await page.locator('#seed').fill('qa-coop-cedars')
  await page.locator('#custLen').fill('1600')
  await page.locator('#custLen').dispatchEvent('change')
  await page.locator('#startStageBtn').click()

  await state('racing')
  await page.locator('#copilot').waitFor({state:'visible'})
  await page.locator('[data-act="call"]').click()
  await page.keyboard.press('k')
  await page.keyboard.press('r')

  const results = []
  for (let i=0;i<2;i++) {
    await driveCoopStageToFinish(page)
    await state('results')
    const result = await page.evaluate(() => ({
      medal: document.getElementById('resMedal')?.textContent?.trim() || '',
      time: document.getElementById('resTime')?.textContent?.trim() || '',
      damage: document.querySelector('#resRows b:nth-of-type(3)')?.textContent?.trim() || '',
    }))
    assert.notEqual(result.medal, 'RETIRED', `Stage ${i + 1} ended as DNF: ${JSON.stringify(result)}`)
    const progress = await career()
    assert.equal(progress.finishes, i + 1, `Unexpected career finish count after stage ${i + 1}: ${JSON.stringify(result)}`)
    results.push(result)
    if (i===0) {
      await act('replay'); await state('replay')
      const cockpit=page.locator('#cockpit')
      for (const angle of ['Roadside','Elevated','Cockpit','Chase']) {
        await act('repcam')
        assert.equal(await page.locator('[data-act="repcam"]').innerText(),'Camera · '+angle)
        await cockpit.waitFor({state:angle==='Cockpit'?'visible':'hidden'})
      }
      await act('playback'); await act('results')
      await state('results')
      await page.locator('#rAgainBtn').click()
      await state('racing')
    }
  }

  const earned = await career()
  assert.equal(earned.finishes,2)
  assert.ok(earned.credits>=1200)
  assert.ok(Object.values(earned.records).some(v=>v.ghost.length>10))

  await page.locator('#rHomeBtn').click()
  await state('menu')
  await page.locator('#menuGarage').click()
  await state('garage')
  await page.locator('#garNextBtn').click()
  await page.locator('#garBuyBtn').click()

  const purchased = await career()
  assert.equal(purchased.picked,'morrow-160')
  assert.equal(purchased.credits,earned.credits-1200)

  await page.locator('#garCustBtn').click()
  await page.locator('#custTabs button',{hasText:'Number'}).click()
  await page.locator('#number').fill('81')
  await page.locator('#number').dispatchEvent('change')
  await page.locator('#custTabs button',{hasText:'Rims'}).click()
  await page.locator('[data-act="wheels"]').click()

  await page.reload(); await state('menu')
  assert.equal((await career()).looks['morrow-160'].number,'81')
  await page.evaluate(()=>localStorage.setItem('blind-apex/career-v1','broken'))
  await page.reload(); await state('menu')
  assert.equal(await page.locator('#wallet').innerText(),'0 CR')

  await writeFile(join(root,'docs/qa/career.json'),JSON.stringify({
    browser:run.browser.version(),stage:'Custom Seed (qa-coop-cedars)',seed:'qa-coop-cedars',
    finishes:earned.finishes,earnedCredits:earned.credits,carPurchase:1200,results,
    tests:['custom seed','same-screen map','passenger calls','recovery','two complete stages','replay camera/pause','earned purchase','car customization','reload persistence','malformed save fallback']
  },null,2))
} finally {await run.close()}
