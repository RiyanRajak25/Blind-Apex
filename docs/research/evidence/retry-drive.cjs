// Exercise public guest controls in a new isolated browser and record the HUD.
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--disable-renderer-backgrounding','--disable-background-timer-throttling','--disable-backgrounding-occluded-windows']});
 try {
  const p=await browser.newPage({viewport:{width:640,height:420}});
  p.setDefaultTimeout(30000);
  await p.goto('https://pacenoterally.com/',{waitUntil:'domcontentloaded',timeout:45000});
  async function click(label){await p.getByText(new RegExp('^'+label+'$','i')).filter({visible:true}).first().dispatchEvent('click');}
  await p.waitForTimeout(3000); console.log('ENTRY',p.url(),(await p.locator('body').innerText()).slice(0,1200)); if (await p.getByText(/^continue as guest$/i).filter({visible:true}).count()) await click('Continue as guest'); await click('Play'); await click('Practice'); await click('Start stage');
  await p.waitForTimeout(7000);
  const samples=[];
  await p.keyboard.down('w');
  for(let i=0;i<5;i++){await p.waitForTimeout(1800);samples.push(await p.locator('body').innerText());}
  await p.keyboard.up('w');
  await p.keyboard.press('r'); await p.waitForTimeout(450); samples.push(await p.locator('body').innerText());
  fs.writeFileSync(path.join(__dirname,'drive-retry.json'),JSON.stringify(samples,null,2));
  console.log(samples.at(-2),samples.at(-1));
  await p.screenshot({path:path.join(__dirname,'reference-drive.jpg'),quality:70,timeout:5000});
 } finally {await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});

