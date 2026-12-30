const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',headless:true});
  try {
    const page=await browser.newPage({viewport:{width:1490,height:940}});
    const errors=[], saved=[];
    let data={verifyGoogle:'demoJvBh9Rwk4sL68fFvccpZ',verifyBaidu:'demoBaidu12345'}, failRead=false, failSave=false;
    page.setDefaultTimeout(8000);
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>localStorage.setItem('admin_demo','1'));
    await page.route('**/adminapi/**',route=>{
      const path=new URL(route.request().url()).pathname;
      const send=(data={},code=0)=>route.fulfill({json:{code,data,msg:code?'测试请求失败':''}});
      if(path.endsWith('/opsCodeSettings'))return send(data,failRead?500:0);
      if(path.endsWith('/saveOpsCode')){
        if(failSave)return send(null,500);
        data=route.request().postDataJSON();
        saved.push(data);
        return send(true);
      }
      return send();
    });
    const base=process.env.OPS_ADMIN_URL || 'http://127.0.0.1:3002/admin/';
    const id=key=>page.locator('#ops-'+key);
    const tab=i=>id('tab-'+i).click();
    const button=name=>page.getByRole('button',{name,exact:true}).last();
    const save=()=>button('保存设置').click();
    const paste=async (key,value)=>id(key).evaluate((el,text)=>{
      const clipboardData=new DataTransfer();
      clipboardData.setData('text/plain',text);
      el.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));
    },value);
    const shot=async name=>{
      if(!process.env.OPS_SCREENSHOTS)return;
      await page.waitForTimeout(350);
      await page.screenshot({path:process.env.OPS_SCREENSHOTS+'/ops-'+name+'.png'});
    };
    await page.goto(base+'?page=opsCodeSettings',{waitUntil:'domcontentloaded'});
    await id('verifyGoogle').waitFor({timeout:45000});
    await page.getByText('暂不',{exact:true}).first().click({timeout:1500}).catch(()=>{});
    assert.equal(await page.locator('[data-search-target^="config:"]').count(),10);
    assert(await button('保存设置').isDisabled());
    await shot('meta');
    await paste('verifyBing','<meta content="abc123" name="msvalidate.01" />');
    assert.equal(await id('verifyBing').inputValue(),'abc123');
    await paste('verifyBaidu','<meta name="360-site-verification" content="wrong">');
    await save();
    assert.equal(saved.length,0);
    assert.equal(await id('verifyBaidu').getAttribute('aria-invalid'),'true');
    await id('verifyBaidu').fill('demoBaidu12345');
    await id('verify360').fill('a'.repeat(201));
    assert.equal(await id('verify360').getAttribute('aria-invalid'),'true');
    await id('verify360').fill('');
    await button('预览标签').click();
    await page.locator('.ops-source').waitFor();
    assert((await page.locator('.ops-source').textContent()).includes('<meta name="msvalidate.01" content="abc123">'));
    await page.keyboard.press('Escape');
    await page.locator('.ops-source').waitFor({state:'hidden'});
    await tab(1);
    await shot('file');
    await id('verifyFileName').fill('../wrong.html');
    await tab(0);
    await save();
    await id('verifyFileName').waitFor();
    assert.equal(saved.length,0);
    await id('verifyFileName').fill('verify.html');
    await save();
    assert.equal(saved.length,0);
    await page.locator('.ops-drop').evaluate(el=>{
      const dataTransfer=new DataTransfer();
      dataTransfer.items.add(new File(['ok: sample'],'demo_verify.html',{type:'text/html'}));
      el.dispatchEvent(new DragEvent('drop',{dataTransfer,bubbles:true,cancelable:true}));
    });
    await page.waitForFunction(()=>document.getElementById('ops-verifyFileName').value==='demo_verify.html');
    assert.equal(await id('verifyFileContent').inputValue(),'ok: sample');
    await page.locator('.ops-files input[type=file]').setInputFiles({name:'bad.json',mimeType:'text/plain',buffer:Buffer.from('error')});
    assert.equal(await id('verifyFileName').inputValue(),'demo_verify.html');
    await tab(2);
    await shot('script');
    await button('展开编辑 bodyCode').click();
    const modal=page.locator('.ops-large textarea');
    const example='<script>window._opsRan=true</script>';
    await modal.fill(example);
    await button('完成编辑').click();
    await modal.waitFor({state:'hidden'});
    assert.equal(await page.locator('.ops-script textarea').last().inputValue(),example);
    assert.equal(await page.evaluate(()=>window._opsRan),undefined);
    await tab(0);
    await save();
    await page.locator('.admin-confirm button[aria-label="confirm"]').waitFor();
    assert.equal(saved.length,0);
    await page.locator('.admin-confirm button[aria-label="confirm"]').click();
    await page.waitForFunction(()=>document.querySelector('.ops-footer .semi-button:last-child').disabled);
    assert.equal(saved.length,1);
    assert.equal(Object.keys(data).length,10);
    assert.equal(data.verifyFileName,'demo_verify.html');
    assert.equal(data.verifyBing,'abc123');
    assert.equal(data.bodyCode,example);
    await page.locator('.admin-confirm').waitFor({state:'hidden'});
    await id('verifyBing').fill('changed');
    failSave=true;
    await save();
    await page.getByText('测试请求失败',{exact:true}).first().waitFor();
    assert.equal(await id('verifyBing').inputValue(),'changed');
    failSave=false;
    await button('撤销修改').click();
    await page.locator('.admin-confirm button[aria-label="confirm"]').click();
    await page.waitForFunction(()=>document.getElementById('ops-verifyBing').value==='abc123');
    await page.locator('.admin-confirm').waitFor({state:'hidden'});
    await id('tab-0').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await id('tab-1').getAttribute('aria-selected'),'true');
    await tab(0);
    for(const width of [1280,760,390,320]){
      await page.setViewportSize({width,height:900});
      for(const i of [0,1,2]){
        await tab(i);
        const over=await page.locator('.ops-sheet').evaluate(el=>el.scrollWidth-el.clientWidth);
        assert(over<=1,'overflow at '+width+' tab '+i+': '+over);
        if(width===390 && i===0) await shot('mobile');
      }
    }
    await page.goto(base+'?page=opsCodeSettings&search=config%3AbodyCode',{waitUntil:'domcontentloaded'});
    await page.locator('.ops-script textarea').last().waitFor({timeout:15000});
    assert.equal(await id('tab-2').getAttribute('aria-selected'),'true');
    failRead=true;
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('.framework-empty.is-error button').first().waitFor();
    failRead=false;
    await page.locator('.framework-empty.is-error button').first().click();
    await id('verifyGoogle').waitFor();
    assert.equal(await id('verifyBing').inputValue(),'abc123');
    assert.deepEqual(errors,[]);
    console.log('PASS · opsCodeSettings');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
