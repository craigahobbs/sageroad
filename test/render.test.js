import {complexPlan, simplePlan} from './viewFixtures.js';
import {runNode, testDirectory} from './scriptHelpers.js';
import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import test from 'node:test';


// Render a page - returns its document
async function render(args) {
    const {code, stdout, stderr} = await runNode(['tools/render.js', ...args]);
    assert.deepEqual([code, stderr], [0, '']);
    return new JSDOM(stdout).window.document;
}


// Get a document's elements' text
function texts(document, selector) {
    return [...document.querySelectorAll(selector)].map((element) => element.textContent);
}


test('render.js report', async (context) => {
    const planPath = join(testDirectory(context, {'plan.json': JSON.stringify(complexPlan())}), 'plan.json');

    // The report - its first option, at the default width, and its links are the plan path's
    const report = await render([planPath]);
    assert.deepEqual(texts(report, 'h1'), ['Complex Plan']);
    assert.deepEqual(texts(report, 'h2').slice(0, 2), ['Plan Options', 'Main']);
    assert.equal(report.querySelector('svg').getAttribute('width'), '976');
    const link = [...report.querySelectorAll('a')].find((anchor) => anchor.textContent === 'Explore the plan in 3D');
    assert.ok(decodeURIComponent(link.getAttribute('href')).includes(`var.vFile='${planPath}'`));

    // Another option, a width, and the plan's file argument - the plan's image is relative to it
    const option = await render([planPath, '--option', '1', '--width', '600', '--file', 'plans/other.json']);
    assert.deepEqual(texts(option, 'h2').slice(0, 2), ['Plan Options', 'Alt']);
    assert.equal(option.querySelector('svg').getAttribute('width'), '600');
    assert.equal(option.querySelector('img').getAttribute('src'), 'plans/map.png');
});


test('render.js explore', async (context) => {
    const planPath = join(testDirectory(context, {'plan.json': JSON.stringify(simplePlan())}), 'plan.json');

    // The 3D explorer's view is its options'
    const document = await render([
        planPath, '--explore', '--width', '500', '--height', '400', '--azimuth', '30', '--tilt', '40', '--zoom', '2', '--x', '15',
        '--y', '25', '--z', '101'
    ]);
    const svg = document.querySelector('svg');
    assert.deepEqual([svg.getAttribute('width'), svg.getAttribute('height')], ['500', '400']);
    assert.equal(texts(document, 'svg text').at(-1), 'Center x 15, y 25, z 101 m - zoom 2x, rotation 30, tilt 40, exaggeration 1.5x');
});


test('render.js doc', async () => {
    const document = await render(['--doc']);
    assert.deepEqual(texts(document, 'h1'), ['struct RoadPlan']);
});


test('render.js time', async (context) => {
    const planPath = join(testDirectory(context, {'plan.json': JSON.stringify(simplePlan())}), 'plan.json');
    const {code, stdout, stderr} = await runNode(['tools/render.js', planPath, '--time']);
    assert.equal(code, 0);
    const [, characters] = stderr.match(/^load\/validate \d+\.\d ms, render \d+\.\d ms, (\d+) characters\n$/);
    assert.equal(stdout.length, Number(characters) + 1);
});


test('render.js, an invalid plan', async (context) => {
    const planPath = join(testDirectory(context, {'plan.json': '{"title": ""}'}), 'plan.json');
    assert.deepEqual(await runNode(['tools/render.js', planPath]), {
        'code': 1,
        'stdout': '',
        'stderr': 'error: Invalid value "" (type "string") for member "title", expected type "string" [len > 0]\n'
    });
});
