# <!-- Code by Twin Lakes Web Co. -->
from playwright.sync_api import sync_playwright
import time, os
from pathlib import Path
url=os.environ.get('POCKET_CHECK_TEST_URL','http://127.0.0.1:8765/music/pocket-check/')
output=Path(os.environ.get('POCKET_CHECK_SCREENSHOTS','/tmp'))
output.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
    for name,opts in [('desktop',dict(viewport=dict(width=1280,height=900))),('mobile',dict(viewport=dict(width=390,height=844),is_mobile=True,has_touch=True,device_scale_factor=2))]:
        context=browser.new_context(**opts)
        page=context.new_page(); errors=[]
        page.on('pageerror',lambda err: errors.append(str(err)))
        page.goto(url);page.locator('#tapPad').wait_for()
        page.screenshot(path=str(output / ('pocket-'+name+'.png')),full_page=True)
        assert page.locator('.brand img').evaluate('(img)=>img.complete && img.naturalWidth>0')
        assert page.evaluate('document.documentElement.scrollWidth === innerWidth'),name+' horizontal overflow'
        if name=='mobile': page.locator('#settingsToggle').click()
        page.select_option('#difficulty','custom')
        page.select_option('#countIn','4')
        page.fill('#tempoNumber','240');page.locator('#tempoNumber').press('Tab')
        page.fill('#seconds','5');page.locator('#seconds').press('Tab')
        if name=='desktop':
            page.locator('#tapPad').focus();page.keyboard.press('Space')
        else:
            page.locator('#tapPad').tap()
        page.wait_for_function("document.querySelector('#tapPad').dataset.phase === 'countin'",timeout=5000)
        page.wait_for_function("document.querySelector('#tapPad').dataset.phase === 'silent'",timeout=5000)
        # Tap in real time, using browser keyboard or touch events (not synthetic DOM dispatch).
        target=time.monotonic()
        for i in range(18):
            sleep=target-time.monotonic()
            if sleep>0: time.sleep(sleep)
            if name=='desktop':
                page.keyboard.press('Space') if i%2 else page.locator('#tapPad').click()
            else:
                page.touchscreen.tap(*page.locator('#tapPad').evaluate('(el)=>{const r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}'))
            target+=.25
        page.locator('#results').wait_for(state='visible',timeout=4000)
        assert int(page.locator('#scoreValue').inner_text())>0,name+' no score'
        assert page.locator('#historyRows tr').count()==1
        page.screenshot(path=str(output / ('pocket-'+name+'-result.png')),full_page=True)
        if name=='desktop':
            with page.expect_download() as download: page.locator('#exportHistory').click()
            assert download.value.suggested_filename=='pocket-check-practice.csv'
            page.reload()
            assert page.locator('#historyRows tr').count()==1
            page.locator('#leaderboardTab').click()
            assert 'will be available' in page.locator('#boardStatus').inner_text()
            page.locator('#tapPad').click()
            page.wait_for_function("document.querySelector('#tapPad').dataset.phase==='countin'")
            page.locator('#stop').click()
            assert page.locator('#tapPad').get_attribute('data-phase')=='ready'
            page.locator('#tapPad').click()
            page.wait_for_function("document.querySelector('#tapPad').dataset.phase==='countin'")
            page.locator('#stop').click()
        assert not errors,errors
        print(name,'score',page.locator('#bestScore').inner_text(),'history 1, no JS errors')
        context.close()
    browser.close()
