import {readFileSync, readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import test from 'node:test';


// The project's directory
const projectDir = fileURLToPath(new URL('..', import.meta.url));


test('index.html', () => {
    const html = readFileSync(`${projectDir}static/index.html`, 'utf-8');

    // The page preloads every application module - all but the command line's, the web site's staging's, and the
    // web site's service worker's (the planning tools' are imported when a plan is run) - and the schema-markdown
    // modules they import
    const preloads = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((match) => match[1]);
    const notPage = new Set(['cli.js', 'offline.js', 'webSite.js']);
    const modules = readdirSync(`${projectDir}lib`).filter((name) => name.endsWith('.js') && !notPage.has(name)).
        map((name) => `lib/${name}`).sort();
    const packageModules = ['parser.js', 'schema.js', 'schemaUtil.js', 'typeModel.js'].map((name) => `schema-markdown/lib/${name}`);
    assert.deepEqual(preloads, [...modules, ...packageModules]);

    // The modules import the schema-markdown package by its path (the staging rewrites them) - a worker has no import
    // map, so the page hasn't one either
    assert.equal(html.includes('importmap'), false);

    // The application's element links the example plan, and its service worker - and the page links its manifest
    assert.ok(html.includes('<div id="sageroad" data-example="example/example.json" data-offline="sw.js"></div>'));
    assert.ok(html.includes('<link rel="manifest" href="manifest.webmanifest">'));
});

