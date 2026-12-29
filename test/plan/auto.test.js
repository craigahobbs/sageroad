import {autoSite, item, optionsLines, runAuto, siteLatLong, siteLines, siteRoad, valley, wroteLine} from './autoHelpers.js';
import {autoUsage, cliMain} from '../../lib/plan/cli.js';
import {orderPlan, planText, validatePlan} from '../../lib/model.js';
import {siteEast, siteNorth, testImage, testIo, testPages} from './terrainHelpers.js';
import assert from 'node:assert/strict';
import {autoSteps} from '../../lib/plan/auto.js';
import test from 'node:test';


test('auto', async () => {
    // The plan is the tools' - the site, its standard options (with the draw they cross, as a stream), and the
    // descriptions' facts
    const site = autoSite({'notes': ['A gravel road to the ~north~ field.', 'It isn\'t a proposed project.']});
    const io = await runAuto(site, {'status': true});
    assert.equal(io.code, 0);
    assert.equal(io.output.join(''), `\
${siteLines}Draws: added the unmapped draws the options crossed, as streams - Draw 1
${optionsLines}Option 0: "New Road" - cost score 72.4, design warnings: 0
Option 1: "North Corridor" - cost score 85.1, design warnings: 0
${wroteLine}`);
    assert.ok('plan' in validatePlan(io.plan));
    assert.deepEqual(io.plan.options.map(({name}) => name), ['New Road', 'North Corridor']);
    assert.deepEqual(io.plan.topography.features.map(({type, name}) => [type, name]), [['stream', 'Draw 1']]);

    // The plan's statuses - what it's doing, as it's made (the options are engineered again, with the draw they cross)
    assert.deepEqual(autoSteps.map(({key}) => key), ['site', 'options', 'describe']);
    assert.deepEqual(io.statuses, [
        'site: Creating the site - its terrain, streams, roads, and map are the USGS\'s',
        'options: Engineering the standard options',
        'options: Engineering the standard options',
        'options: Engineering another corridor',
        'describe: Writing the descriptions'
    ]);

    // The plan config is the plan's site model - its file isn't changed
    assert.deepEqual([io.plan.site, io.site], [site, site]);
    assert.ok(!io.written.includes('site.json'));

    // The plan's descriptions are the draft's, with what the plan did - the plan's opens with the plan config's notes
    const {descriptions} = io;
    assert.deepEqual(descriptions.slice(0, 7), [
        '# Plan', '', 'A gravel road to the \\~north\\~ field.', '', 'It isn\'t a proposed project.', '',
        '**The site.** From "Start" (elevation 1,704 meters) to "End" (elevation 1,706 meters). The straight line between them ' +
            'climbs 2 meters in 372 meters (0.5%).'
    ]);
    assert.ok(descriptions.includes(
        '- The draws are the terrain\'s unmapped draws that the options crossed - each crossing has a culvert.'
    ));
    assert.ok(descriptions.find((line) => line.startsWith('**Limitations.**')).endsWith(' bid estimates.'));
    assert.ok(!descriptions.some((line) => line.startsWith('**Options.**')));
    assert.deepEqual(io.plan.description, descriptions.slice(2, descriptions.indexOf('# Option: New Road') - 1));
    assert.deepEqual(io.plan.options.map(({description}) => description.length), [7, 7]);

    // The plan's file is written once, when it's made - in the model's order
    assert.deepEqual(io.written.filter((path) => !path.includes('/terrain/')), ['plans/road.png', 'plans/road.json']);
    assert.equal(io.files['plans/road.json'], planText(orderPlan(validatePlan(io.plan).plan)));

    // The site can't be made - the USGS's services fail - so there's no plan
    const noSite = await runAuto(autoSite(), {'io': testIo()});
    assert.deepEqual([noSite.code, noSite.output.join('').split('\n')[0].slice(0, 7), 'plans/road.json' in noSite.files], [
        1, 'error: ', false
    ]);

    // The site's plan isn't a plan - it's as it was
    const badPlan = JSON.stringify({'options': [{'name': 'Bad'}]});
    const invalid = testIo({'images': {[item.downloadURL]: testImage({'elevation': valley})}, 'pages': testPages({'items': [item]})});
    invalid.files['plans/road.json'] = badPlan;
    await runAuto(autoSite(), {'io': invalid});
    assert.deepEqual([invalid.code, invalid.output.join('').split('\n').at(-4), invalid.files['plans/road.json']], [
        1, 'error: The road plan "plans/road.json" is invalid:', badPlan
    ]);

    // A site without notes - its plan is the same, but for its description's notes
    const plain = await runAuto(autoSite());
    assert.equal(plain.output.join(''), io.output.join(''));
    assert.deepEqual(plain.descriptions, [...descriptions.slice(0, 2), ...descriptions.slice(6)]);
    assert.deepEqual(plain.plan.options, io.plan.options);

    // The plan's description says what its draws are - a plan on a plane has none
    const drawsNote = (lines) => lines.filter((line) => line.includes('unmapped draws')).length;
    const plane = await runAuto(autoSite(), {'elevation': (east, north) => 1700 + 0.02 * (north - siteNorth)});
    assert.deepEqual(plane.plan.options.map(({name}) => name), ['New Road', 'South Corridor']);
    assert.deepEqual([plane.plan.topography.features, drawsNote(plane.descriptions)], [[], 0]);
    assert.equal(drawsNote(plain.descriptions), 1);
});


test('auto, the plan config\'s road', async () => {
    // The plan config's width and surface are the options' road
    const site = autoSite({'criteria': {'width': 6, 'surface': 'concrete'}});
    const io = await runAuto(site);
    assert.equal(io.code, 0);
    assert.deepEqual(io.plan.criteria, {'width': 6, 'surface': 'concrete'});
    assert.deepEqual(io.plan.options.map(({name, section}) => [name, section.width, section.surface]), [
        ['New Road', 6, 'concrete'], ['South Corridor', 6, 'concrete']
    ]);

    // The arguments' road is the options' - the plan config's criteria are the plan's still
    const args = await runAuto(site, {'args': ['-w', '4', '-s', 'native']});
    assert.deepEqual(args.plan.criteria, {'width': 6, 'surface': 'concrete'});
    assert.ok(args.plan.options.every(({section}) => section.width === 4 && section.surface === 'native'));

    // A bridge - the plan config's fill depth is the options', in a steep-sided valley (the road crosses it on a 12 meter
    // fill). The plan's description has it.
    const steepValley = (east, north) => 1700 + 0.36 * Math.abs(east - siteEast - 40) + 0.02 * (north - siteNorth);
    const bridgeLine = ', maximum cut or fill slope height 18 meters, a bridge for a stream crossing\'s fill deeper than 2 meters.';
    const structures = async (criteria) => {
        const bridged = await runAuto(autoSite(criteria !== null ? {criteria} : {}), {'elevation': steepValley});
        return [
            ...bridged.plan.options[0].structures.map(({type}) => type).filter((type) => type === 'bridge' || type === 'culvert'),
            bridged.descriptions.find((line) => line.startsWith('**Design criteria.**')).endsWith(bridgeLine)
        ];
    };
    assert.deepEqual(await structures(null), ['culvert', false]);
    assert.deepEqual(await structures({'bridgeFill': 2}), ['bridge', true]);
});


test('auto, the roads the plan config rules out', async () => {
    // The site has an existing road from the start point to the end point - the least-cost road follows it
    const base = autoSite();
    const roads = [siteRoad(base, 'Mill Rd', [[150, 150], [448.87, 372.07]])];
    const followed = await runAuto(base, {roads});
    assert.equal(followed.code, 0);
    assert.deepEqual(followed.plan.options.map(({name}) => name), ['Existing Roads', 'New Road']);
    assert.ok(!followed.descriptions.some((line) => line.startsWith('**Options.** The options don\'t follow')));

    // The plan config rules out the road (its name is the same in any case) - the options don't follow it. A name that
    // isn't a road of the site's isn't acted on - the report and the plan's description say so.
    const site = autoSite({'ruleOut': ['mill rd', 'Nope Rd']});
    const io = await runAuto(site, {roads});
    assert.equal(io.code, 0);
    assert.deepEqual(io.output.join('').split('\n').filter((line) => /^Road:|^Config:|^Option \d/.test(line)), [
        'Road: the existing road "Mill Rd" is ruled out - the options don\'t follow it',
        'Option 0: "New Road" - cost score 72.4, design warnings: 0',
        'Option 1: "North Corridor" - cost score 85.1, design warnings: 0',
        'Config: NOT acted on - rule out the road "Nope Rd" - the site has no existing road of that name'
    ]);
    assert.ok(io.plan.options.every(({structures}) => structures.every(({type}) => type !== 'existingRoad')));
    assert.deepEqual(io.plan.topography.features.filter(({type}) => type === 'road').map(({name}) => name), ['Mill Rd']);
    assert.ok(io.descriptions.find((line) => line.startsWith('**Options.**')).startsWith(
        '**Options.** The options don\'t follow the existing roads that the plan config rules out: "Mill Rd".'
    ));
    assert.ok(io.descriptions.find((line) => line.startsWith('**Limitations.**')).endsWith(
        ' bid estimates. These of the plan config weren\'t acted on: rule out the road "Nope Rd" - the site has no existing road ' +
        'of that name.'
    ));

    // The plan config is the plan's site model - its file isn't changed, and the plan made again is the same
    assert.deepEqual([io.plan.site, io.site], [site, site]);
    assert.ok(!io.written.includes('site.json'));
    const again = await runAuto(null, {io});
    assert.deepEqual([again.code, again.plan.options, again.plan.description], [0, io.plan.options, io.plan.description]);
});


test('auto, existing roads that are rebuilt', async () => {
    // The site has an existing road from the start point to the end point, which the plan config rebuilds - the
    // "Existing Roads" option follows it, all of it, and it's a new road: it has turnouts, and a culvert where it crosses
    // the draw (an upgraded road has its own), and it's costed as a new road. Another corridor, north, is the existing
    // road's corridor - it isn't kept.
    const base = autoSite();
    const roads = [siteRoad(base, 'Mill Rd', [[150, 150], [448.87, 372.07]])];
    const io = await runAuto(autoSite({'criteria': {'existingRoads': 'rebuild'}}), {roads});
    assert.equal(io.code, 0);
    const output = io.output.join('').split('\n');
    assert.deepEqual(output.filter((line) => /^(Option \d|Existing road|No other corridor)/.test(line)), [
        'Existing road: stations 0.0 to 372.3 (Mill Rd) - its grade averages 0.5%, 3.6% over its steepest 15 meters',
        'No other corridor: "North Corridor" (through 262,352) is in the standard options\' corridor - its middle is an average of ' +
            '42 meters from them (a corridor apart is 60 meters or more)',
        'Option 0: "Existing Roads" - cost score 71.7, design warnings: 0',
        'Option 1: "New Road" - cost score 72.4, design warnings: 0'
    ]);
    assert.deepEqual(io.plan.options[0].structures.map(({type}) => type), ['existingRoad', 'turnout', 'turnout', 'culvert', 'turnout']);
    assert.deepEqual(io.plan.topography.features.map(({type, name}) => [type, name]), [['road', 'Mill Rd'], ['stream', 'Draw 1']]);

    // The plan's description says so
    const {descriptions} = io;
    assert.ok(descriptions.find((line) => line.startsWith('**Design criteria.**')).endsWith(
        ' The existing roads a road follows are rebuilt in place to them, at their own grades.'
    ));
    assert.ok(descriptions.some((line) => line.startsWith('- **Existing road rebuild.**')));
    assert.ok(!descriptions.some((line) => line.startsWith('- **Existing road upgrade.**')));

    // Upgraded, the existing road has no structures of its own
    const upgraded = await runAuto(autoSite(), {roads});
    assert.deepEqual(upgraded.plan.options[0].structures.map(({type}) => type), ['existingRoad']);
    assert.ok(upgraded.descriptions.some((line) => line.startsWith('- **Existing road upgrade.**')));
});


test('auto, the standard option that isn\'t a road', async () => {
    // The site is a steep plane, with an existing road straight up it, from the start point to the end point - there's no
    // all-new road within the grade limit, and the plan's description says why
    const base = autoSite();
    const roads = [siteRoad(base, 'Hill Rd', [[150, 150], [448.87, 372.07]])];
    const io = await runAuto(base, {roads, 'elevation': (east, north) => 1700 + 0.3 * (north - siteNorth)});
    assert.equal(io.code, 0);
    assert.deepEqual(io.plan.options.map(({name}) => name), ['Existing Roads']);
    const options = io.descriptions.find((line) => line.startsWith('**Options.**'));
    assert.ok(options.startsWith('**Options.** An all-new road, "New Road", was engineered and not kept - it isn\'t a road: no road ' +
        'within the 11% grade limit'), options);
});


test('auto, failures', async () => {
    // There's no route - the end point is in an exclusion area - and the site isn't enlarged
    const base = autoSite();
    const yard = {
        'name': 'Yard',
        'points': [[400, 320], [500, 320], [500, 420], [400, 420]].map(([pointX, pointY]) => siteLatLong(base, pointX, pointY))
    };
    const blocked = await runAuto(autoSite({'exclusions': [yard]}));
    assert.equal(blocked.code, 1);
    assert.deepEqual(blocked.output.join('').split('\n').slice(-2), [
        'error: no route found (blocked by exclusion areas or the topography boundary?)', ''
    ]);
    assert.equal(blocked.site.margin, 150);

    // The site can't be made
    const invalid = await runAuto({'title': 'Site'});
    assert.equal(invalid.code, 1);
    assert.equal(invalid.output.join('').split('\n')[0], 'error: The road site "site.json" is invalid:');
});


test('auto, usage', async () => {
    const usage = `${autoUsage.join('\n')}\n`;
    assert.ok(autoUsage.every((line) => line.length <= 120));
    assert.equal(autoUsage[0], 'usage: plan auto <site.json> <plan.json> [--fetch] [options]');
    for (const args of [
        [], ['site.json'], ['site.json', 'road.json', 'other.json'], ['site.json', 'road.json', '--model', 'test-model'],
        ['site.json', 'road.json', '-w', 'wide'], ['site.json', 'road.json', '-w', '0'], ['site.json', 'road.json', '-s', 'mud'],
        ['site.json', 'road.json', '--unknown']
    ]) {
        const io = testIo();
        assert.deepEqual([await cliMain(['auto', ...args], io), io.output.join('')], [1, usage]);
    }
});
