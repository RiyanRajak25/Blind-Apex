const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
 const browser = await chromium.connectOverCDP('http://127.0.0.1:19227');
 const page = browser.contexts()[0].pages().find(p => p.url().startsWith('https://pacenoterally.com/'));
 if (!page) throw Error('No matching public tab');
 for (const action of process.argv.slice(2)) {
   const [kind, ...parts] = action.split('=');
   const value=parts.join('=');
   if (kind === 'click') await page.getByText(new RegExp('^'+value+'$', 'i')).filter({visible:true}).first().click({timeout:15000,force:true});
   if (kind === 'weather') await page.locator('select:visible').filter({has:page.locator('option',{hasText:value})}).selectOption({label:value});
   if (kind === 'key') await page.keyboard.press(value);
   if (kind === 'drive') {
     await page.keyboard.down('ArrowUp'); await page.waitForTimeout(+value); await page.keyboard.up('ArrowUp');
   }
   if (kind === 'wait') await page.waitForTimeout(+value);
   if (kind === 'save') {
     await page.waitForTimeout(450);
     const text=await page.locator('body').innerText();
     fs.writeFileSync(path.join(__dirname,value+'.txt'),text);
     console.log(text.slice(0,5500));
     if (process.env.SNAPSHOT === '1') await page.screenshot({path:path.join(__dirname,value+'.jpg'),timeout:8000,quality:65}).catch(e=>console.error(e.message));
   }
 }
 process.exit(0);
})().catch(e=>{console.error(e.message); process.exit(1);});


