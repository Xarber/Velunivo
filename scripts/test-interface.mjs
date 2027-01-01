// SPDX-License-Identifier: AGPL-3.0-only
// Run against an already served export. No app build, account or real GPS required.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {checkPositionFixture} from './testing/position-fixture.mjs';

const require=createRequire(process.env.VELUNIVO_PLAYWRIGHT_PACKAGE||import.meta.url);
const {chromium,webkit}=require('playwright');
const engine=process.env.VELUNIVO_BROWSER||'chromium';
assert(engine==='chromium'||engine==='webkit','Expected chromium or webkit');
const geolocation={latitude:41.90,longitude:12.50,accuracy:6};
const origin=new URL(process.argv[2]||'http://127.0.0.1:8082');
const output=process.env.VELUNIVO_CHECK_DIR;
const browser=engine==='webkit'?await webkit.launch():await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined,headless:true,
  args:['--disable-background-networking','--disk-cache-size=8192000']});

async function check(theme,reducedMotion){
  const context=await browser.newContext({
    viewport:{width:375,height:812},locale:'en-US',timezoneId:'Europe/Rome',colorScheme:theme,reducedMotion,
    permissions:['geolocation'],geolocation,serviceWorkers:'block',
  });
  const errors=[];
  const page=await context.newPage();
  if(engine==='webkit')await checkPositionFixture(page,origin,geolocation);
  page.setDefaultTimeout(9000);
  page.on('pageerror',err=>errors.push(err.message));
  const button=name=>page.getByRole('button',{name,exact:true});
  const row=label=>page.getByRole('button',{name:new RegExp('^'+label+'(?: |$)')});
  const tab=name=>page.getByText(name,{exact:true}).last().click();
  async function capture(id){
    if(!output)return;
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(360);
    await page.screenshot({path:join(output,theme+'-'+id+'.png')});
  }
  async function fits(locator){
    await locator.waitFor({state:'visible'});
    const box=await locator.boundingBox(),view=page.viewportSize();
    assert.ok(box && box.width>0 && box.height>=43 && box.x>=-1 && box.y>=-1 &&
      box.x+box.width<=view.width+1 && box.y+box.height<=view.height+1,
      'Control bounds '+JSON.stringify({box,view,locator:String(locator)}));
  }
  async function checkToolbar(){
    const satellite=button('Use satellite map');
    await fits(satellite);
    // Hit testing also catches controls that exist under the open sheet.
    for(const control of [satellite,button('Use 3D tilted map')]){
      await control.click({trial:true});
    }
  }
  try{
    await page.goto(new URL('/?openApp=1',origin).href,{waitUntil:'domcontentloaded',timeout:45000});
    await button('Skip tour').click({timeout:20000});
    // The map's search shortcut shares this accessible name with the labeled action.
    const planRide=button('Plan a ride').filter({hasText:'Plan a ride'});
    await fits(planRide);
    await fits(button('Record trip'));
    await capture('home');
    const handle=page.getByText('Your ride',{exact:true});
    const swipe=async(dx,dy)=>{
      const box=await handle.boundingBox();
      const x=box.x+box.width*.5,y=box.y+box.height*.5;
      await page.mouse.move(x,y);
      await page.mouse.down();
      await page.mouse.move(x+dx,y+dy,{steps:6});
      await page.mouse.up();
    };
    await swipe(50,5);
    await button('Expand ride controls').waitFor();
    await swipe(0,-54);
    await button('Collapse ride controls').waitFor();
    await capture('expanded');
    await checkToolbar();
    await button('Collapse ride controls').click();
    await planRide.click();
    await button('Close planner').waitFor();
    const handles=page.getByRole('slider',{name:/^Reorder /});
    assert.equal(await handles.count(),2);
    assert.deepEqual(await handles.evaluateAll(rows=>rows.map(el=>el.getAttribute('aria-valuenow'))),['1','2']);
    await capture('plan');
    await checkToolbar();
    await page.setViewportSize({width:320,height:568});
    await checkToolbar();
    await capture('small');
    await fits(button('Plan bicycle & car routes'));
    await fits(button('Open external maps'));
    await button('Plan bicycle & car routes').click({trial:true,timeout:2000});
    await page.setViewportSize({width:375,height:812});
    await button('Route information').click();
    await page.getByText(/Search an address or choose a point/).waitFor();
    assert.equal(await button('Route information').getAttribute('aria-expanded'),'true');
    await button('Route information').click();
    await row('Choose ride vehicle').click();
    const alternatives=page.getByRole('radiogroup',{name:'Choose ride vehicle'});
    const nextVehicle=alternatives.getByRole('radio',{name:/Sharing E-Scooter/i});
    await nextVehicle.waitFor();
    assert.equal(await alternatives.getByRole('radio').count(),1);
    assert.equal(await nextVehicle.getAttribute('tabindex'),'0');
    assert.equal(await alternatives.getByRole('radio',{checked:true}).count(),0);
    assert.equal(await row('Choose ride vehicle').getAttribute('aria-expanded'),'true');
    await capture('vehicles-picker');
    await fits(button('Open external maps'));
    await fits(button('Plan bicycle & car routes'));
    await nextVehicle.press('Space');
    await alternatives.waitFor({state:'hidden'});
    const picker=row('Choose ride vehicle');
    assert.match(await picker.innerText(),/Sharing E-Scooter/i);
    await picker.click();
    assert.equal(await nextVehicle.count(),0);
    await alternatives.getByRole('radio',{name:/E-scooter/i}).press('Space');
    assert.doesNotMatch(await picker.innerText(),/Sharing E-Scooter/i);
    assert.equal(await row('Choose ride vehicle').getAttribute('aria-expanded'),'false');
    // The same station can have distinct entrances with identical labels.
    const coordinates = [[12.501,41.90],[12.504,41.90]];
    await page.route(/\/(?:geocode|api\/?)\?q=Station(?:&|$)/,route=>{
      const results=coordinates.map(coordinate=>({name:'Station',address:'Square',label:'Station, Square',coordinate}));
      const features=coordinates.map(point=>({geometry:{type:'Point',coordinates:point},properties:{name:'Station',street:'Square'}}));
      return route.fulfill({json:{results,features}});
    });
    const destination=page.getByRole('textbox',{name:'Destination',exact:true});
    await destination.fill('Station');
    const choices=page.getByRole('button',{name:/^Station, Square · /});
    await choices.nth(1).waitFor();
    assert.equal(new Set(await choices.evaluateAll(rows=>rows.map(el=>el.getAttribute('aria-label')))).size,2);
    await choices.nth(1).click();
    assert.equal(await destination.inputValue(),'Station, Square');
    await button('Close planner').click();

    await tab('Library');
    await row('Downloaded Maps').waitFor();
    await button('Saved Places Save a favourite stop').waitFor();
    assert.equal(await page.getByText('Show All',{exact:true}).count(),0);
    await capture('library');
    await button('Saved Places Save a favourite stop').click();
    const name=page.getByLabel('Place name',{exact:true});
    await name.waitFor();
    await button('Pick Place address on map').click();
    const dismissPicker=button('Close place map');
    await dismissPicker.waitFor();
    await page.setViewportSize({width:844,height:390});
    // The modal can still be sliding up from the portrait window. Wait for
    // the real control to stop moving and receive input before measuring it.
    await dismissPicker.click({trial:true});
    await fits(dismissPicker);
    await dismissPicker.click();
    // The modal keeps focus until the closing transition completes.
    await dismissPicker.waitFor({state:'hidden'});
    await fits(name);
    await name.click();
    await name.pressSequentially('Park');
    await page.setViewportSize({width:568,height:320});
    await fits(name);
    assert.equal(await name.inputValue(),'Park');
    await capture('landscape-place-name');
    const address=page.getByLabel('Place address',{exact:true});
    const savePlace=button('Save place');
    async function selectStation() {
      await address.click();
      await address.fill('Station');
      const station=choices.nth(1);
      await station.waitFor();
      // On very short screens the last row can start behind the tab strip.
      // Check it can actually be reached within the scrolling list.
      await station.evaluate(el=>el.scrollIntoView({block:'center'}));
      await station.click();
      await savePlace.evaluate(el=>el.scrollIntoView({block:'center'}));
      await fits(savePlace);
      await savePlace.click({trial:true});
    }
    await selectStation();
    assert.equal(await name.inputValue(),'Park','A chosen address must keep a custom name');
    await savePlace.click();
    await page.getByText('Park',{exact:true}).first().waitFor();
    assert.equal(await name.inputValue(),'');
    assert.equal(await address.inputValue(),'');
    await selectStation();
    assert.equal(await name.inputValue(),'Station','Fill a blank name from a result');
    await button('Back to Library').evaluate(el=>el.scrollIntoView({block:'center'}));
    await button('Back to Library').click();
    await page.setViewportSize({width:375,height:812});
    await row('Downloaded Maps').click();
    await button('Download a map area').click();
    const mapName=page.getByLabel('Map name',{exact:true});
    const download=button('Download area');
    const square=page.getByTestId('download-square');
    const options=page.getByTestId('download-options');
    await mapName.waitFor();
    await page.setViewportSize({width:844,height:390});
    await mapName.fill('Park');
    for (const [width,height] of [[844,390],[568,320],[375,812]]) {
      await page.setViewportSize({width,height});
      await page.waitForFunction(horizontal=>{
        const box=id=>document.querySelector('[data-testid="'+id+'"]')?.getBoundingClientRect();
        const a=box('download-square'),b=box('download-options');
        return a && b && a.right<=innerWidth+1 && a.bottom<=innerHeight+1 &&
          b.right<=innerWidth+1 && b.bottom<=innerHeight+1 &&
          (horizontal?a.left>b.right:a.bottom<b.top);
      },width>height);
      const rect=await square.boundingBox(),panel=await options.boundingBox();
      assert.ok(rect && panel && rect.width>=120 && Math.abs(rect.width-rect.height)<1);
      assert.ok(rect.x>=0 && rect.x+rect.width<=width+1 && rect.y+rect.height<=height+1,JSON.stringify({rect,width,height}));
      assert.equal(await mapName.inputValue(),'Park');
      await fits(download);
      await download.click({trial:true});
      await capture('download-'+width);
    }
    await button('Back to Downloaded Maps').click();
    await button('Download a map area').waitFor();
    await tab('Vehicles');
    await fits(button('Add vehicle'));
    await page.getByRole('button',{name:/Edit.*E-scooter.*Top speed/i}).first().waitFor();
    await capture('garage');
    const vehicleIcon=page.getByRole('button',{name:/Edit.*E-scooter.*Top speed/i}).first().locator('svg path');
    assert.ok((await vehicleIcon.first().getAttribute('d')).length>80,'scooter icon must have a vector path');
    assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('MaterialCommunityIcons.')).length),0);
    await page.setViewportSize({width:740,height:320});
    await button('Add vehicle').click();
    await button('E-bike').waitFor();
    await capture('add');
    await fits(button('Cancel'));
    await button('Cancel').click();
    await page.setViewportSize({width:375,height:812});
    await tab('Settings');
    const search=page.getByPlaceholder('Search settings');
    await search.waitFor();
    await capture('directory');
    await search.fill('nosuchsetting');
    await page.getByText('No settings found.').waitFor();
    assert.equal(await button('App version').count(),0);
    await search.fill('source code');
    await row('Open source').click();
    const repoLink=page.getByRole('link',{name:'View source on GitHub'});
    await repoLink.waitFor();
    assert.equal(await repoLink.getAttribute('target'),'_blank');
    assert.equal(await repoLink.getAttribute('rel'),'noopener noreferrer');
    assert.match(await repoLink.getAttribute('href'),/^https:\/\/github\.com\/Xarber\/Velunivo(?:\/tree\/[a-f0-9]{40})?$/);
    const icons=page.getByRole('button',{name:/^Material Design Icons 7\.4\.47/});
    await icons.click();
    await page.getByText('Pictogrammers Free License',{exact:false}).first().waitFor();
    await icons.click();
    await button('Back to Settings').click();
    await search.waitFor();
    await search.fill('xcenter sync');
    await row('X-Center ID').waitFor();
    await search.press('Enter');
    await button('Back to Settings').click();
    await search.waitFor();
    await search.fill('dual');
    await row('Displayed speed').waitFor();
    assert.equal(await row('General').count(),0);
    assert.ok((await search.boundingBox()).y < 145,'results are below account card');
    assert.equal(await button('App version').count(),0);
    assert.equal(await page.getByText('Install Velunivo',{exact:true}).isVisible(),false);
    await capture('filter');
    await search.press('Enter');
    await page.getByText('Show both speeds side by side',{exact:true}).waitFor();
    await capture('result');
    await button('Back to Settings').click();
    await search.waitFor();
    if(await search.inputValue())await button('Clear search').click();
    await button('App version').waitFor();
    await button('General Language, units and Sharing E-Scooter visibility').click();
    const miles=page.getByRole('radio',{name:'Miles · mph'});
    await miles.click();
    assert.equal(await miles.getAttribute('aria-checked'),'true');
    await miles.press('ArrowUp');
    const km=page.getByRole('radio',{name:'Kilometres · km/h',checked:true});
    await km.waitFor();
    assert.equal(await km.evaluate(el=>document.activeElement===el),true);
    assert.equal(await miles.getAttribute('aria-checked'),'false');
    await capture('units');
    await page.getByRole('radio',{name:'Italiano'}).click();
    await page.getByText('Lingua dell’app',{exact:true}).waitFor();
    await capture('italian');
    await page.getByRole('radio',{name:'English'}).click();
    await button('Back to Settings').click();
    await search.waitFor();
    assert.deepEqual(errors,[]);
    console.log(theme,reducedMotion,'passed Explore, swipe, planner, picker, Library, Vehicles, landscape, search, units and language');
  }catch(error){
    await capture('failure');
    console.error(theme,errors);
    throw error;
  }finally{await context.close();}
}
try{
  if(output)await mkdir(output,{recursive:true});
  await check('light','no-preference');
  await check('dark','reduce');
}finally{await browser.close();}
