// scriptHelpers.js - run the project's scripts (bin/ and tools/), and make directories for their files

import {dirname, join} from 'node:path';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import process from 'node:process';
import {tmpdir} from 'node:os';


// The project's directory
const projectDir = fileURLToPath(new URL('..', import.meta.url));


// Run Node with arguments (a script and its arguments), in the project's directory - returns the exit code and the output
export function runNode(args) {
    return new Promise((resolve) => {
        execFile(process.execPath, args, {'cwd': projectDir, 'maxBuffer': 2 ** 26}, (error, stdout, stderr) => {
            resolve({'code': error?.code ?? 0, stdout, stderr});
        });
    });
}


// Create a test's temporary directory, with files (an object of file text by path) - it's removed after the test
export function testDirectory(context, files = {}) {
    const directory = mkdtempSync(join(tmpdir(), 'sageroad-test-'));
    context.after(() => rmSync(directory, {'recursive': true}));
    for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(join(directory, path)), {'recursive': true});
        writeFileSync(join(directory, path), text);
    }
    return directory;
}
