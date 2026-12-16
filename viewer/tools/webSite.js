// webSite.js - check the staged SageRoad web site, and write its offline service worker script (lib/webSite.js)
//
// usage: node tools/webSite.js <site directory>

import {join, relative} from 'node:path';
import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import process from 'node:process';
import {webSiteMain} from '../lib/webSite.js';


process.exitCode = webSiteMain(process.argv.slice(2), {
    'listFiles': (dir) => readdirSync(dir, {'recursive': true, 'withFileTypes': true}).filter((entry) => entry.isFile()).map(
        (entry) => relative(dir, join(entry.parentPath, entry.name)).replace(/\\/g, '/')
    ),
    'readFile': (path) => readFileSync(path, 'utf-8'),
    'readBytes': (path) => readFileSync(path),
    'writeFile': (path, text) => writeFileSync(path, text),
    'write': (text) => process.stderr.write(text)
}, readFileSync(fileURLToPath(new URL('../lib/offline.js', import.meta.url)), 'utf-8'));
