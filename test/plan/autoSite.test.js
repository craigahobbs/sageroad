import {autoSite, item, pngBytes, runAuto, siteLatLong} from './autoHelpers.js';
import {siteNorth, testImage, testIo, testPages} from './terrainHelpers.js';
import assert from 'node:assert/strict';
import test from 'node:test';


test('auto, a site that\'s too small', async () => {
    // The standard options are at the site's edge - its margin is enlarged, and the plan is made again. A fence across the
    // site leaves only a strip along its west edge.
    const base = autoSite();
    const fence = {
        'name': 'Fence',
        'points': [[10, 200], [700, 200], [700, 330], [10, 330]].map(([pointX, pointY]) => siteLatLong(base, pointX, pointY))
    };
    const io = await runAuto(autoSite({'exclusions': [fence]}), {'status': true});
    assert.equal(io.code, 0);
    assert.deepEqual(io.output.join('').split('\n').filter((line) => /^Grid|^Site:/.test(line)), [
        'Grid: 61 x 54 at 10 meters spacing (600 x 530 meters), a margin of 150 meters',
        'Site: the standard options are at the site\'s edge - the site\'s margin is enlarged to 225 meters',
        'Grid: 76 x 69 at 10 meters spacing (750 x 680 meters), a margin of 225 meters'
    ]);
    assert.deepEqual(io.statuses.filter((text) => text.startsWith('site:')), [
        'site: Creating the site - its terrain, streams, roads, and map are the USGS\'s',
        'site: Creating the larger site - its terrain, streams, roads, and map are the USGS\'s'
    ]);
    assert.deepEqual([io.site.margin, io.plan.site.margin], [225, 225]);

    // There's no road within the grade limit, on a steep plane - the site is enlarged twice, and then it's an error
    const steep = await runAuto(autoSite(), {'elevation': (east, north) => 1700 + 0.5 * (north - siteNorth)});
    assert.equal(steep.code, 1);
    const steepLines = steep.output.join('').split('\n');
    assert.deepEqual(steepLines.filter((line) => line.startsWith('Site:')), [
        'Site: there\'s no road within the grade limit - the site\'s margin is enlarged to 225 meters',
        'Site: there\'s no road within the grade limit - the site\'s margin is enlarged to 338 meters'
    ]);
    assert.deepEqual(steepLines.slice(-3), [
        'error: no road within the 11% grade limit - the profile ends 60.8 meters below the end point (try other via points, a ' +
            'longer corridor, or a steeper grade)',
        'error: The site was enlarged 2 times - the road needs a higher maximum grade (the plan config\'s design criteria)',
        ''
    ]);

    // The plan that failed is its site - the larger one
    const steepPlan = JSON.parse(steep.files['plans/road.json']);
    assert.deepEqual([steepPlan.options, steepPlan.site.margin, steep.site.margin], [[], 338, 338]);

    // The larger site can't be made - the USGS's product service fails
    const pages = testPages({'items': [item]});
    let productQueries = 0;
    const failedIo = testIo({
        'images': {[item.downloadURL]: testImage({'elevation': (east, north) => 1700 + 0.5 * (north - siteNorth)})},
        'pages': (url) => {
            const isProducts = url.startsWith('https://tnmaccess.nationalmap.gov/');
            productQueries += isProducts ? 1 : 0;
            return isProducts && productQueries > 1 ? Promise.reject(new Error('The service failed')) : pages(url);
        },
        'mapImage': pngBytes
    });
    const larger = await runAuto(autoSite(), {'io': failedIo});
    assert.equal(larger.code, 1);
    assert.deepEqual(larger.output.join('').split('\n').slice(-3), [
        'Site: there\'s no road within the grade limit - the site\'s margin is enlarged to 225 meters', 'error: The service failed', ''
    ]);
});
