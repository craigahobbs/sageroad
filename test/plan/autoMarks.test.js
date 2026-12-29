import {autoSite, runAuto, siteLatLong, siteRoad} from './autoHelpers.js';
import assert from 'node:assert/strict';
import test from 'node:test';


test('auto, the plan config\'s marks', async () => {
    // The plan config's exclusion areas, roads (an existing road that the USGS doesn't map), and places to pass through are
    // the plan's - a place that isn't within the site, or that's in an area to avoid, isn't acted on
    const base = autoSite();
    const site = autoSite({
        'exclusions': [
            {
                'name': 'Barn',
                'points': [[300, 60], [380, 60], [380, 120], [300, 120]].map(([pointX, pointY]) => siteLatLong(base, pointX, pointY))
            }
        ],
        'roads': [{
            'name': 'Farm track',
            'points': [[150, 150], [300, 150], [448.87, 372.07]].map(([pointX, pointY]) => siteLatLong(base, pointX, pointY))
        }],
        'passThrough': [
            {'name': 'Oak', ...siteLatLong(base, 200, 320)}, siteLatLong(base, 900, 900), {'name': 'Stall', ...siteLatLong(base, 340, 90)}
        ]
    });
    const io = await runAuto(site);
    assert.equal(io.code, 0);
    const lines = io.output.join('').split('\n');
    assert.deepEqual(lines.filter((line) => /^Features|^Existing road|^Option \d|^Place|^Config/.test(line)), [
        'Features: 0 streams, 0 roads, 0 trails, 1 exclusion area, 1 road of the site\'s',
        'Existing road: stations 0.0 to 416.9 (Farm track) - its grade averages 0.4%, 3.3% over its steepest 15 meters',
        'Place: "Via Oak" passes through "Oak"',
        'Option 0: "Existing Roads" - cost score 25.6, design warnings: 0',
        'Option 1: "New Road" - cost score 72.4, design warnings: 0',
        'Option 2: "Via Oak" - cost score 89.3, design warnings: 0',
        'Config: NOT acted on - pass through "Place 2" - it isn\'t within the site',
        'Config: NOT acted on - pass through "Stall" - no route found (blocked by exclusion areas or the topography boundary?)'
    ]);
    assert.deepEqual(io.plan.topography.features.map(({type, name, added}) => [type, name, added]), [
        ['exclusion', 'Barn', true], ['road', 'Farm track', true], ['stream', 'Draw 1', true]
    ]);
    assert.deepEqual(io.site, site);

    // Again - the plan's site data is kept, and the plan config's marks are the plan's. Its features are in the
    // first run's order, and its description is the first run's (its draws are the plan's).
    const again = await runAuto(null, {io});
    assert.deepEqual(again.output.slice(0, 2).join('').split('\n').slice(0, 2), [
        'Site: the plan\'s site data is kept - its terrain, streams, roads, trails, and map (its grid is the site\'s - fetch them ' +
            'again with --fetch)',
        'Features: 1 exclusion area, 1 road from the site'
    ]);
    assert.deepEqual(again.plan.topography.features, io.plan.topography.features);
    assert.deepEqual(again.plan.description, io.plan.description);
    assert.ok(io.plan.description.some((line) => line.includes('unmapped draws')));

    // The descriptions - the plan's added features, its places to pass through, and the other corridor that isn't an option
    const {descriptions} = io;
    assert.deepEqual(descriptions.filter((line) => /^- (Existing|Exclusion|Places)/.test(line) || line.startsWith('**Options.**')), [
        '- Existing roads: Farm track',
        '- Exclusion areas: Barn',
        '- Places to pass through: Oak, Place 2, Stall',
        '**Options.** Another corridor, "North Corridor" (through 262,352), was engineered and not kept - it costs 3.3 times the ' +
            'least-cost option (cost score 85.1, more than 3 times).'
    ]);
    assert.ok(descriptions.find((line) => line.startsWith('**Limitations.**')).endsWith(
        ' These of the plan config weren\'t acted on: pass through "Place 2" - it isn\'t within the site; pass through "Stall" - no ' +
        'route found (blocked by exclusion areas or the topography boundary?).'
    ));
});


test('auto, a place to pass through that\'s a dead end', async () => {
    // The plan config's place to pass through is at the end of its road that's a dead end, off the road's way - the road
    // would go out to it along the road and return, so its option passes it by. The report and the descriptions say so.
    const base = autoSite();
    const site = autoSite({
        'roads': [{'name': 'Mine Rd', 'points': [[300, 261], [420, 100]].map(([pointX, pointY]) => siteLatLong(base, pointX, pointY))}],
        'passThrough': [{'name': 'Mine', ...siteLatLong(base, 420, 100)}]
    });
    const io = await runAuto(site);
    assert.equal(io.code, 0);
    const lines = io.output.join('').split('\n');
    assert.deepEqual(lines.filter((line) => /^Option|^Place|^NOTE: the via/.test(line)), [
        'Option "New Road": 377 meters long, 102 alignment points, max grade 3.6%, max cut 0.0, max fill 0.1',
        'Option "North Corridor": 464 meters long, 125 alignment points, max grade 2.0%, max cut 0.1, max fill 0.1',
        'Option "Via Mine": 403 meters long, 109 alignment points, max grade 3.5%, max cut 0.0, max fill 0.2',
        'NOTE: the via point 420,100 is a dead end off the road\'s way - the road would go out to it and return, so it passes it ' +
            'by, 138 meters from it (station 220)',
        'Place: "Via Mine" passes 138 meters from "Mine" - it\'s a dead end off the road\'s way',
        'Option 0: "New Road" - cost score 72.4, design warnings: 0',
        'Option 1: "Via Mine" - cost score 76.9, design warnings: 0',
        'Option 2: "North Corridor" - cost score 85.1, design warnings: 0'
    ]);
    assert.deepEqual(io.descriptions.filter((line) => /^- (Existing|Places)/.test(line) || line.startsWith('**Options.**')), [
        '- Existing roads: Mine Rd',
        '- Places to pass through: Mine',
        '**Options.** "Via Mine" passes 138 meters from "Mine" - the place is a dead end off the road\'s way (the road would go out ' +
            'to it and return), so the road passes it by.'
    ]);

    // The option doesn't follow the dead end's road - it's a new road, near the standard option's
    const option = io.plan.options.find(({name}) => name === 'Via Mine');
    assert.deepEqual(option.structures.filter(({type}) => type === 'existingRoad'), []);
    assert.equal(
        Math.round(Math.min(...option.alignment.map(({'x': pointX, 'y': pointY}) => Math.hypot(pointX - 420, pointY - 100)))),
        138
    );
});


test('auto, places to pass through of one name', async () => {
    // Each of the places has its own option - the second's is numbered
    const base = autoSite();
    const site = autoSite({
        'passThrough': [{'name': 'Gate', ...siteLatLong(base, 200, 320)}, {'name': 'Gate', ...siteLatLong(base, 400, 200)}]
    });
    const io = await runAuto(site);
    assert.equal(io.code, 0);
    assert.deepEqual(io.output.join('').split('\n').filter((line) => /^Place|^Option \d/.test(line)), [
        'Place: "Via Gate" passes through "Gate"',
        'Place: "Via Gate (2)" passes through "Gate"',
        'Option 0: "New Road" - cost score 72.4, design warnings: 0',
        'Option 1: "Via Gate (2)" - cost score 82.8, design warnings: 0',
        'Option 2: "North Corridor" - cost score 85.1, design warnings: 0',
        'Option 3: "Via Gate" - cost score 89.3, design warnings: 0'
    ]);
    const nearest = (name, pointX, pointY) => Math.round(
        Math.min(...io.plan.options.find((option) => option.name === name).alignment.map((point) => (
            Math.hypot(point.x - pointX, point.y - pointY)
        )))
    );
    assert.deepEqual([nearest('Via Gate', 200, 320), nearest('Via Gate (2)', 400, 200)], [2, 2]);
});


test('auto, the options\' limit', async () => {
    // The site has an existing road from the start point to the end point, and the plan config's four places to pass
    // through - the plan keeps its four best options
    const base = autoSite();
    const places = (points) => Object.entries(points).map(([name, [pointX, pointY]]) => ({name, ...siteLatLong(base, pointX, pointY)}));
    const site = autoSite({
        'criteria': {'maxGrade': 9}, 'passThrough': places({'Oak': [200, 300], 'Elm': [300, 150], 'Ash': [400, 250], 'Fir': [250, 400]})
    });
    const roads = [siteRoad(site, 'Mill Rd', [[150, 150], [448.87, 372.07]])];
    const io = await runAuto(site, {'args': ['-w', '4', '-s', 'native'], roads});
    assert.equal(io.code, 0);
    const lines = io.output.join('').split('\n');
    assert.deepEqual(lines.filter((line) => /^Place: "|^Option \d/.test(line)), [
        'Place: "Via Oak" passes through "Oak"',
        'Place: "Via Elm" passes through "Elm"',
        'Place: "Via Ash" passes through "Ash"',
        'Place: "Via Fir" passes through "Fir"',
        'Option 0: "Existing Roads" - cost score 21.3, design warnings: 0',
        'Option 1: "Via Ash" - cost score 41.6, design warnings: 0',
        'Option 2: "New Road" - cost score 43.0, design warnings: 0',
        'Option 3: "Via Elm" - cost score 48.4, design warnings: 0'
    ]);

    // The site's own criteria are the plan's, and the arguments' road is the options'
    assert.deepEqual(io.plan.criteria, {'maxGrade': 9});
    assert.deepEqual(io.plan.options.map(({name, section}) => [name, section.width, section.surface]), [
        ['Existing Roads', 4, 'native'], ['Via Ash', 4, 'native'], ['New Road', 4, 'native'], ['Via Elm', 4, 'native']
    ]);

    // The other corridor is the first option that isn't kept - even if it costs less (its cost score is 85.1, and "Via
    // Fir"'s is 111.7)
    const corridor = await runAuto(autoSite({'passThrough': places({'Oak': [200, 300], 'Elm': [300, 150], 'Fir': [500, 420]})}));
    const corridorLines = corridor.output.join('').split('\n');
    assert.ok(corridorLines.includes('Cost score: 85.1, design warnings: 0'));
    assert.deepEqual(corridorLines.filter((line) => /^Option \d|^Other/.test(line)), [
        'Other corridor: "North Corridor" (through 262,352) - its middle is an average of 105 meters from the standard options',
        'Option 0: "New Road" - cost score 72.4, design warnings: 0',
        'Option 1: "Via Elm" - cost score 79.2, design warnings: 0',
        'Option 2: "Via Oak" - cost score 86.8, design warnings: 0',
        'Option 3: "Via Fir" - cost score 111.7, design warnings: 0'
    ]);
});
