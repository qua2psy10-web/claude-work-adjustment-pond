const U='http://localhost:4199/claude-work-adjustment-pond/';
const field=(p,l)=>p.locator('main').locator(`xpath=.//*[normalize-space(text())="${l}"]/ancestor-or-self::*[.//input or .//select][1]//*[self::input or self::select]`).first();
const tab=(p,i)=>p.locator('nav button').nth(i-1).click();
const type=async(p,l,v)=>{const f=field(p,l);await f.click();await f.press('Control+a');await f.press('Backspace');await f.pressSequentially(v);await f.press('Tab')};
const dump=async p=>(await p.locator('main').innerText()).replace(/\n+/g,'\n');
module.exports={U,field,tab,type,dump};
