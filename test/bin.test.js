import {existsSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {runNode, testDirectory} from './scriptHelpers.js';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import test from 'node:test';
import {testSite} from './plan/terrainHelpers.js';


test('sageroad.js', async () => {
    // A plan's analysis
    const expected = readFileSync(new URL('expected/example.evaluate.md', import.meta.url), 'utf-8');
    assert.deepEqual(
        await runNode(['bin/sageroad.js', 'evaluate', 'example/example.json']),
        {'code': 0, 'stdout': expected, 'stderr': ''}
    );

    // A plan that isn't there - the exit code is the command line's
    assert.deepEqual(
        await runNode(['bin/sageroad.js', 'evaluate', 'example/none.json']),
        {'code': 1, 'stdout': '**Error:** Could not load the road plan "example/none.json"\n', 'stderr': ''}
    );
});


test('plan.js', async (context) => {
    // Plan a site - the plan, its image, and its elevation model's tile are written, their directories created
    const directory = testDirectory(context, {'site.json': JSON.stringify(testSite({'margin': 20, 'spacing': 50}))});
    const sitePath = join(directory, 'site.json');
    const planPath = join(directory, 'plans/road.json');
    const args = ['--import', './test/plan/usgsPreload.js', 'bin/plan.js', 'site', sitePath, planPath];
    const result = await runNode(args);
    assert.deepEqual(result, {'code': 0, 'stderr': '', 'stdout': `\
Grid: 8 x 7 at 50 meters spacing (350 x 300 meters), a margin of 20 meters
Elevations: 1676.7 to 1726.7 meters, contours every 2 meters
Elevation model: CO_New_2020 (2022-02-10)
Features: 0 streams, 0 roads, 0 trails, 0 exclusion areas
Topographic map image: ${join(directory, 'plans/road.png')}
start: "Start" (20, 20) at 40.00000, -105.28000, ground 1679.7
end: "End" (318.87, 242.07) at 40.00200, -105.27650, ground 1720.7
Wrote ${planPath}
`});
    const planText = readFileSync(planPath, 'utf-8');
    assert.equal(JSON.parse(planText).title, 'Test Site');
    assert.deepEqual([...readFileSync(join(directory, 'plans/road.png'))], [137, 80, 78, 71]);
    const tiles = join(directory, 'plans/road.work/terrain');
    const tile = 'USGS_1M_13_x47y443_CO_New_2020';
    assert.deepEqual(readdirSync(tiles).sort(), [`${tile}.f32`, `${tile}.json`]);

    // Plan it again - the elevations are the cached tile's
    rmSync(planPath);
    assert.deepEqual(await runNode(args), result);
    assert.equal(readFileSync(planPath, 'utf-8'), planText);

    // A command that fails - the exit code is the command line's
    const nonePath = join(directory, 'none.json');
    assert.deepEqual(
        await runNode(['bin/plan.js', 'site', nonePath, join(directory, 'other.json')]),
        {'code': 1, 'stdout': `error: Could not load the road site "${nonePath}"\n`, 'stderr': ''}
    );
    assert.ok(!existsSync(join(directory, 'other.json')));
});
