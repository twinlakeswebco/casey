import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const base=process.env.STUDIO_TEST_URL||'http://127.0.0.1:5193/music/playpart/';
const server=process.env.STUDIO_TEST_URL?null:spawn('python',['-m','http.server','5193','--bind','127.0.0.1','--directory','../..'],{stdio:'ignore'});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--no-proxy-server','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
const temp=await mkdtemp(join(tmpdir(),'studio-test-'));
try{
 for(let i=0;i<50;i++){try{if((await fetch(base)).ok)break}catch{}await new Promise(r=>setTimeout(r,200))}
 const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);await page.getByRole('heading',{name:'Stem studio.'}).waitFor();
 await page.getByRole('button',{name:'Try demo'}).click();await page.getByRole('heading',{name:'Practice demo'}).waitFor();
 const mute=page.getByRole('button',{name:'Mute Drums',exact:true});await mute.click();assert.equal(await mute.getAttribute('aria-pressed'),'true');
 const solo=page.getByRole('button',{name:'Solo Guitar',exact:true});await solo.click();assert.equal(await solo.getAttribute('aria-pressed'),'true');
 await page.getByLabel('Guitar volume').fill('.5');
 await page.getByRole('button',{name:'Raise pitch'}).click();await page.getByRole('button',{name:'Raise pitch'}).click();
 await page.getByRole('button',{name:'75%',exact:true}).click();
 await page.getByLabel('Playback position').fill('2');
 await page.getByRole('button',{name:'Set A here'}).click();
 await page.getByLabel('Playback position').fill('4');
 await page.getByRole('button',{name:'Set B here'}).click();
 await page.getByRole('button',{name:'Off',exact:true}).click();
 await page.getByRole('button',{name:'Play',exact:true}).click();
 await page.getByRole('button',{name:'Pause',exact:true}).waitFor({timeout:25000});
 await page.waitForTimeout(450);
 await page.getByRole('button',{name:'Pause',exact:true}).click();
 const saving=page.waitForEvent('download',{timeout:60000});await page.getByRole('button',{name:'Download WAV'}).click();
 const download=await saving;assert.match(download.suggestedFilename(),/\+2st_75pct\.wav$/);await download.saveAs(join(temp,'mix.wav'));
 const wav=await readFile(join(temp,'mix.wav'));assert.equal(wav.readUInt16LE(22),2);assert.equal(wav.readUInt32LE(40),Math.round(8*44100/.75)*4);
 let peak=0;for(let i=44;i<wav.length;i+=2)peak=Math.max(peak,Math.abs(wav.readInt16LE(i)));assert.ok(peak>10);
 console.log('PASS: demo mute/solo, volume, +2 semitones, 75% tempo, A/B loop, adjusted playback, 10.67s stereo WAV');
 if(process.env.SCREENSHOT_DIR)await page.screenshot({path:join(process.env.SCREENSHOT_DIR,'stem-desktop.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 if(process.env.SCREENSHOT_DIR)await page.screenshot({path:join(process.env.SCREENSHOT_DIR,'stem-mobile.png'),fullPage:true});
 await page.getByRole('button',{name:'Close demo'}).click();
 if(process.env.STUDIO_TEST_URL&&process.env.STUDIO_TEST_AUDIO){
   await page.getByText('Server connected',{exact:true}).waitFor({timeout:10000});
   await page.locator('input[type=file]').setInputFiles(process.env.STUDIO_TEST_AUDIO);
   await page.getByText('Six stems ready to mix.',{exact:true}).waitFor({timeout:240000});
   assert.equal(await page.getByRole('button',{name:/^Mute /}).count(),6);
   console.log('PASS: actual PlayPart upload, separation, polling and six-stem decoding');
   const second=page.waitForEvent('download',{timeout:60000});
   await page.getByRole('button',{name:'Mute Vocals'}).click();
   await page.getByRole('button',{name:'Download WAV'}).click();
   const result=await second;await result.saveAs(join(temp,'real.wav'));
   assert.ok((await readFile(join(temp,'real.wav'))).length>100000);
   await page.getByRole('button',{name:'Remove song'}).click();await page.getByText('Song removed.',{exact:true}).waitFor();
   console.log('PASS: real separated mix exported and server data removed');
 }
 assert.deepEqual(errors,[]);console.log('PASS: narrow mobile viewport and no browser page errors');
}finally{await browser.close();server?.kill();await rm(temp,{recursive:true,force:true})}
