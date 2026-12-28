// chromePreload.js - replace a process's headless Chrome with a fake one (node --import)

import childProcess from 'node:child_process';
import {fakeChrome} from './chromeHelpers.js';
import {syncBuiltinESMExports} from 'node:module';


const chrome = fakeChrome({'times': [500, 123.4]});
globalThis.fetch = chrome.fetch;
globalThis.WebSocket = chrome.WebSocket;
childProcess.spawn = chrome.spawn;
syncBuiltinESMExports();
