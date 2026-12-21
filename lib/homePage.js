// homePage.js - the SageRoad application's home page - open a plan, or make a new one, and the loaded plan: view it,
// edit its config, run it, save it, and close it - and its plan config editor page

import {argsLink, argsURL, localPrefix} from './args.js';
import {defaultRates, orderPlan, planCriteria, planText, sageRoadTypes, unitScale, validateSite} from './model.js';
import {escapeHtml, number, unitLabel} from './format.js';
import {formHtml, formPastePoint, formPlaceholders, formValue, memberWords} from './form.js';
import {latLongDistance, latLongText} from './geo.js';


// SageRoad's project - its documentation, source, and license
const aboutURL = 'https://github.com/craigahobbs/sageroad#readme';


// Create a file name from a title - without the characters a file's name can't have
export function titleFileName(title) {
    return `${title.replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 100)}.json`;
}


// Whether the browser has a save dialog that writes to a file (the File System Access API's - Chromium's)
function hasSaveDialog(window) {
    return typeof window.showSaveFilePicker === 'function';
}


// The plan config's design criteria's and cost rates' text - each member's words, and its value
function memberText(members) {
    return Object.entries(members).map(([name, value]) => `${memberWords(name)} ${value}`).join(', ');
}


// Create a plan config's summary HTML - its points, the distance between them, its notes, its criteria and cost rates,
// its marks' counts, and the existing roads it rules out
function siteSummaryHtml(site) {
    const pointHtml = (point, label) => `${escapeHtml(point.label ?? label)} (${latLongText([point.latitude, point.longitude])})`;
    const distance = latLongDistance(site.start, site.end) / unitScale(site);
    const html = [
        `<p><strong>Site:</strong> ${pointHtml(site.start, 'Start')} to ${pointHtml(site.end, 'End')} - ` +
            `${number(distance, 0)} ${unitLabel(site.units, 'length')} apart.</p>`
    ];
    if ((site.notes ?? []).length > 0) {
        html.push('<p><strong>Notes:</strong></p>', `<ul>${site.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('')}</ul>`);
    }
    const details = [];
    if ('criteria' in site) {
        details.push(`<strong>Design criteria:</strong> ${escapeHtml(memberText(site.criteria))}.`);
    }
    if ('costRates' in site) {
        details.push(`<strong>Cost rates:</strong> ${escapeHtml(memberText(site.costRates))}.`);
    }
    const marks = [['exclusions', 'Exclusion areas'], ['roads', 'Existing roads'], ['passThrough', 'Places to pass through']];
    for (const [member, name] of marks) {
        const count = (site[member] ?? []).length;
        if (count > 0) {
            details.push(`<strong>${name}:</strong> ${count}.`);
        }
    }
    if ('ruleOut' in site) {
        details.push(`<strong>Roads ruled out:</strong> ${escapeHtml(site.ruleOut.join(', '))}.`);
    }
    if (details.length > 0) {
        html.push(`<p>${details.join(' ')}</p>`);
    }
    return html.join('\n');
}


// Format a duration in milliseconds as minutes and seconds ("1:05")
function durationText(milliseconds) {
    const seconds = Math.round(milliseconds / 1000);
    return `${Math.floor(seconds / 60)}:${`${seconds % 60}`.padStart(2, '0')}`;
}


// The home page - open a plan, or make a new one. A plan is its config - the road's start and end points, its design
// criteria, and its marks - and, once it's run, its road options. The loaded plan is shown: it's viewed (its road options' report),
// edited (its config), run (which engineers its road options), saved to a file, or closed.
export class HomePage {
    constructor(app, globals) {
        this.app = app;
        this.globals = globals;
        this.closed = false;
        this.tools = null;
        this.runResult = null;
        const example = app.main.dataset.example ?? null;
        const html = [
            '<h1>SageRoad</h1>',
            '<p>SageRoad engineers low-volume roads on USGS lidar terrain. A plan is a road\'s start and end points, its design ' +
                'criteria, and the marks on its map - running it engineers its road options on the site\'s terrain, and costs ' +
                'them. A plan\'s road options are viewed in a report, with 3D views.</p>',
            '<div class="sageroad-open">',
            '<p class="sageroad-actions"><button type="button" id="sageroad-open" class="sageroad-button">Open Plan</button>' +
                '<button type="button" id="sageroad-new" class="sageroad-button">New Plan</button>' +
                '<input type="file" id="sageroad-file" multiple accept=".json,application/json,image/*,application/pdf" hidden></p>',
            '<p>Open or drop a plan\'s JSON file (and its source map image, to show it in the report). The files stay on your ' +
                'computer.</p>',
            `<p id="sageroad-open-status" class="sageroad-error">${escapeHtml(app.openError ?? '')}</p>`,
            '</div>',
            '<div id="sageroad-loaded"></div>',
            '<div id="sageroad-recent"></div>',
            ...(example !== null ? [`<p>${argsLink(globals, 'View the example road plan', {'file': example})}</p>`] : []),
            '<p>To view a road plan model URL, use the "file" argument: <code>#var.vFile=\'plan.json\'</code></p>',
            '<hr>',
            `<p>${argsLink(globals, 'Road plan model documentation', {'doc': true})}</p>`,
            `<p><a href="${aboutURL}">About SageRoad</a> - its documentation, source, and license, on GitHub</p>`
        ];
        app.openError = null;
        app.render('SageRoad', html.join('\n'));
        const {document} = app;
        document.getElementById('sageroad-file').addEventListener('change', (event) => app.openFiles(event.target.files));
        document.getElementById('sageroad-open').addEventListener('click', () => app.openPicker());
        document.getElementById('sageroad-new').addEventListener('click', () => {
            if (app.confirmReplace()) {
                app.window.location.hash = argsURL(globals, {'edit': 'new'});
            }
        });
        this.renderLoaded();
        this.renderRecent();
    }


    close() {
        this.closed = true;
    }

    // Render the loaded plan - its actions, its config, and its run
    async renderLoaded() {
        const {app, globals} = this;
        const {loaded} = app;
        const element = app.document.getElementById('sageroad-loaded');
        if (loaded === null) {
            element.innerHTML = '';
            return;
        }
        const value = await app.loadedPlan();
        const hasOptions = (value?.options.length ?? 0) > 0;
        if (this.closed) {
            return;
        }
        const {site} = loaded;
        if (value === null && site === null) {
            app.setLoaded(null);
            element.innerHTML = '';
            return;
        }

        // The plan's title, its file, and its actions - its road options are viewed with "View Plan", in a new tab, and
        // a browser without a save dialog (Firefox and Safari) downloads the plan ("Download" - save and save as are the same)
        const button = (id, text, isDisabled = false) => (
            `<button type="button" id="${id}" class="sageroad-button"${isDisabled ? ' disabled' : ''}>${escapeHtml(text)}</button>`
        );
        const viewURL = argsURL(globals, {'file': `${localPrefix}${loaded.file}`});
        const viewHtml = hasOptions ?
            `<a id="sageroad-view" class="sageroad-button" href="${escapeHtml(viewURL)}" target="_blank" rel="noopener">View Plan</a>` :
            button('sageroad-view', 'View Plan', true);
        const html = [
            `<h2 id="loaded">${escapeHtml(site?.title ?? value.title)}</h2>`,
            `<p class="sageroad-loaded-kind">${loaded.name !== null ? `<code>${escapeHtml(loaded.name)}</code>` : 'A new plan'}` +
                `${loaded.saved === false ? ' <span class="sageroad-unsaved">Not saved</span>' : ''}</p>`,
            '<p class="sageroad-actions">' +
                `${viewHtml}${button('sageroad-edit', 'Edit Plan', site === null)}` +
                `${button('sageroad-map', 'Edit Map', site === null || !('georeference' in (value ?? {})))}` +
                `${hasSaveDialog(app.window) ? `${button('sageroad-save', 'Save')}${button('sageroad-save-as', 'Save As…')}` :
                    button('sageroad-save', 'Download')}${button('sageroad-close', 'Close')}</p>`,
            '<p id="sageroad-save-status"></p>'
        ];
        if (value === null) {
            html.push('<p>The plan has no road options yet - run the plan to engineer them.</p>');
        } else if (!hasOptions) {
            html.push('<p>The plan has no road options - run the plan to engineer them. Its site\'s data (its terrain, streams, ' +
                'roads, and map) is kept, so a run doesn\'t fetch it from the USGS again.</p>');
        } else if (loaded.changed) {
            html.push('<p class="sageroad-notice">The plan was edited since its road options were engineered - run the plan to ' +
                'engineer them again.</p>');
        }

        // The plan's config
        if (site !== null) {
            html.push(siteSummaryHtml(site));
        } else {
            html.push('<p>The plan has no config - it was made before plans kept theirs - so it can\'t be edited or run here.</p>');
        }

        // Run the plan - and the last run's result
        if (site !== null) {
            html.push(
                '<h3 id="loaded-run">Run Plan</h3>',
                '<p>A run builds the site from the USGS\'s lidar terrain, and engineers the plan\'s road options - it takes a ' +
                    'minute or two.</p>',
                '<p class="sageroad-actions">' +
                    `${button('sageroad-run', 'Run Plan', true)}${hasOptions ? button('sageroad-clear', 'Clear Road Options') : ''}</p>`,
                ...(value !== null ? ['<p><label><input type="checkbox" id="sageroad-run-fetch"> Fetch the site\'s data from the USGS ' +
                    'again - its terrain, streams, roads, and map (a site with other points, units, margin, or spacing is fetched ' +
                    'anyway)</label></p>'] : []),
                '<p id="sageroad-run-message"></p>',
                `<div id="sageroad-run-progress"${this.runResult === null ? ' hidden' : ''}>${this.runResultHtml()}</div>`
            );
        }
        element.innerHTML = `<div class="sageroad-loaded">\n${html.join('\n')}\n</div>`;

        // The actions
        const {document, window} = app;
        const on = (id, listener) => document.getElementById(id)?.addEventListener('click', listener);
        on('sageroad-edit', () => {
            window.location.hash = argsURL(globals, {'edit': 'loaded'});
        });
        on('sageroad-map', () => {
            window.location.hash = argsURL(globals, {'map': true});
        });
        on('sageroad-save', () => this.save(false));
        on('sageroad-save-as', () => this.save(true));
        on('sageroad-close', () => {
            if (app.confirmReplace()) {
                app.closeLoaded();
                this.runResult = null;
                this.renderLoaded();
                this.renderRecent();
            }
        });
        on('sageroad-clear', async () => {
            // The plan's road options and their description are cleared - its site's data is kept
            const cleared = Object.fromEntries(Object.entries(value).filter(([member]) => member !== 'description'));
            await app.storeLocal(loaded.file, new window.Blob([planText({...cleared, 'options': []})], {'type': 'application/json'}));
            app.setLoaded({...loaded, 'changed': false, 'saved': false});
            this.runResult = null;
            await this.renderLoaded();
        });
        if (site !== null) {
            on('sageroad-run', () => this.run());

            // The loaded plan's run, started by a page that was left, is this page's now
            if (app.running?.loaded === loaded) {
                this.renderRun();
            } else {
                void this.prepareRun();
            }
        }
    }


    // Create the last run's result HTML - how it ended, and its report
    runResultHtml() {
        if (this.runResult === null) {
            return '';
        }
        const {code, lines, time, stopped = false} = this.runResult;
        let message;
        if (code === 0) {
            message = `The plan ran in ${time} - its road options are engineered.`;
        } else if (stopped) {
            message = `The plan was stopped, after ${time} - its work was thrown away.`;
        } else {
            message = `The plan failed, after ${time} - its report says why.`;
        }
        return [
            `<p class="sageroad-running"><span class="sageroad-run-icon sageroad-run-${code === 0 ? 'done' : 'failed'}"></span>` +
                `<strong id="sageroad-run-status">${escapeHtml(message)}</strong></p>`,
            ...(stopped ? [] : [`<details id="sageroad-run-report"${code !== 0 ? ' open' : ''}><summary>The run's report</summary>` +
                `<pre id="sageroad-run-log">${escapeHtml(lines.join('\n'))}</pre></details>`])
        ].join('\n');
    }


    // Prepare to run the plan - the planning tools
    async prepareRun() {
        const {app} = this;
        const {document} = app;
        try {
            this.tools ??= await app.importPlan();
        } catch {
            if (!this.closed) {
                document.getElementById('sageroad-run-message').textContent = 'The planning tools couldn\'t be loaded - ' +
                    'reload the page to try again.';
            }
            return;
        }
        if (!this.closed) {
            document.getElementById('sageroad-run').disabled = false;
        }
    }


    // Run the plan - its steps are shown as it goes, and its road options are the loaded plan's. It may be stopped. The
    // run is the application's (its "running" member): it goes on when the page is left, and the loaded plan's home page
    // that's opened then shows it.
    async run() {
        const {app, tools} = this;
        const {window} = app;
        const {loaded} = app;
        const fetch = app.document.getElementById('sageroad-run-fetch')?.checked ?? false;
        const run = {
            loaded, 'controller': new window.AbortController(), 'steps': tools.autoSteps, 'step': null, 'timeBegin': Date.now(),
            'stopping': false, 'page': this
        };
        app.running = run;
        this.renderRun();

        // The run's status - its step is the current step. The status is drawn before the run goes on.
        const status = (text, stepKey) => {
            run.step = {text, stepKey};
            if (run.page.closed) {
                return null;
            }
            run.page.renderRunStatus();
            return new Promise((resolve) => {
                window.setTimeout(resolve, 0);
            });
        };
        const plan = await app.loadedPlan();
        let result;
        try {
            result = await tools.planRoad(window, {'site': loaded.site, plan}, {
                status, 'files': app.runFiles, 'signal': run.controller.signal, fetch
            });
        } catch ({message}) {
            result = {'code': 1, 'lines': [`error: ${message}`], 'plan': null};
        }
        app.running = null;

        // The road options are the loaded plan's - unless another plan was loaded while it ran (the page was left) - and
        // its config is the run's: its margin may be larger
        if (result.code === 0 && app.loaded === loaded) {
            const name = loaded.name ?? titleFileName(loaded.site.title);
            await app.storeLocal(name, new window.Blob([planText(result.plan)], {'type': 'application/json'}));
            app.setLoaded({...loaded, name, 'file': name, 'site': result.plan.site, 'changed': false, 'saved': false});
        }
        const {page} = run;
        if (page.closed) {
            return;
        }
        for (const control of page.runControls) {
            control.disabled = false;
        }
        page.runResult = {...result, 'time': durationText(Date.now() - run.timeBegin)};
        await page.renderLoaded();
        await page.renderRecent();
    }


    // Render the application's run of the loaded plan - the page is the run's page: its controls are disabled, its run
    // button stops the run, and it shows the run's steps and its time
    renderRun() {
        const {app} = this;
        const {document, window} = app;
        const run = app.running;
        run.page = this;
        this.runControls = document.querySelectorAll(
            '#sageroad-loaded button, #sageroad-run-fetch, #sageroad-open, #sageroad-new, #sageroad-recent button'
        );
        for (const control of this.runControls) {
            control.disabled = true;
        }

        // The run's button stops it
        const stopButton = document.createElement('button');
        stopButton.type = 'button';
        stopButton.id = 'sageroad-stop';
        stopButton.className = 'sageroad-button';
        stopButton.textContent = 'Stop';
        document.getElementById('sageroad-run').replaceWith(stopButton);
        stopButton.addEventListener('click', () => {
            run.controller.abort();
            run.stopping = true;
            this.renderRunStatus();
        });

        // The run's steps
        const progressElement = document.getElementById('sageroad-run-progress');
        progressElement.hidden = false;
        progressElement.innerHTML = [
            '<p class="sageroad-running"><span class="sageroad-spinner"></span><strong id="sageroad-run-status"></strong>' +
                '<span id="sageroad-run-time"></span></p>',
            `<ol id="sageroad-run-steps" class="sageroad-steps">${run.steps.map(({key, text}, ixStep) => (
                `<li data-step="${key}" class="sageroad-step-pending"><span class="sageroad-step-mark"></span>` +
                    `<span>${ixStep + 1}. ${escapeHtml(text)}<span class="sageroad-step-detail"></span></span></li>`
            )).join('')}</ol>`
        ].join('\n');
        this.renderRunStatus();

        // The run's time, every second
        const timeElement = document.getElementById('sageroad-run-time');
        const tick = () => {
            if (app.running === run && !this.closed) {
                timeElement.textContent = durationText(Date.now() - run.timeBegin);
                window.setTimeout(tick, 1000);
            }
        };
        tick();
    }


    // Render the run's status - its step is the current step, and the steps before it are done
    renderRunStatus() {
        const {document} = this.app;
        const {steps, step, stopping} = this.app.running;
        const ixStep = step !== null ? steps.findIndex(({key}) => key === step.stepKey) : -1;
        let statusText = 'Starting the run…';
        if (stopping) {
            statusText = 'Stopping the run…';
        } else if (step !== null) {
            statusText = `Running - step ${ixStep + 1} of ${steps.length}`;
        }
        document.getElementById('sageroad-run-status').textContent = statusText;
        document.getElementById('sageroad-stop').disabled = stopping;
        for (const [ixItem, item] of [...document.getElementById('sageroad-run-steps').children].entries()) {
            item.className = ixItem < ixStep
                ? 'sageroad-step-done'
                : (ixItem === ixStep ? 'sageroad-step-current' : 'sageroad-step-pending');
            item.querySelector('.sageroad-step-detail').textContent = ixItem === ixStep ? `${step.text}…` : '';
        }
    }


    // Save the loaded plan to a file - its file (the file it was opened from, or saved to), or another (save as). The
    // browser's save dialog chooses the file, or, if it has none, the plan is downloaded.
    async save(isSaveAs) {
        const {app} = this;
        const {document, window} = app;
        const {loaded} = app;
        const statusElement = document.getElementById('sageroad-save-status');

        // The plan's file text - its road plan model (its site's data, and its road options), with its config, or its
        // config
        const value = await app.loadedPlan();
        let text;
        if (value !== null) {
            text = planText(loaded.site !== null ? orderPlan({...value, 'site': loaded.site}) : value);
        } else {
            text = `${JSON.stringify(loaded.site, null, 4)}\n`;
        }
        const blob = new window.Blob([text], {'type': 'application/json'});
        let name = loaded.name ?? titleFileName(loaded.site.title);
        try {
            let handle = isSaveAs ? null : app.fileHandle;
            if (handle === null && hasSaveDialog(window)) {
                handle = await window.showSaveFilePicker({
                    'suggestedName': name, 'types': [{'description': 'SageRoad plan', 'accept': {'application/json': ['.json']}}]
                });
            }
            if (handle !== null) {
                const writable = await handle.createWritable();
                await writable.write(blob);
                await writable.close();
                app.fileHandle = handle;
                ({name} = handle);
            } else {
                const url = window.URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = name;
                link.click();
                window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
            }
        } catch (error) {
            if (!this.closed && error.name !== 'AbortError') {
                statusElement.textContent = `Could not save the plan - ${error.message}`;
            }
            return;
        }

        // The saved plan is the loaded plan - its file is kept by its name (it's a recent file - the plan as it was
        // saved), and its road options are the file's
        await app.storeLocal(name, blob);
        app.setLoaded({...loaded, name, 'file': loaded.file !== null ? name : null, 'saved': true});
        if (!this.closed) {
            await this.renderLoaded();
            const verb = hasSaveDialog(window) ? 'Saved' : 'Downloaded';
            document.getElementById('sageroad-save-status').textContent = `${verb} the plan, "${name}".`;
            await this.renderRecent();
        }
    }


    // Render the recent local files - a file is opened as the loaded plan, or removed (but for the loaded plan's road
    // options' file)
    async renderRecent() {
        const {app} = this;
        const recent = (await app.localFileList()).filter(({name}) => name.toLowerCase().endsWith('.json'));
        if (this.closed) {
            return;
        }
        const element = app.document.getElementById('sageroad-recent');
        if (recent.length === 0) {
            element.innerHTML = '';
            return;
        }
        const loadedFile = app.loaded?.file ?? null;
        const items = recent.map(({name}) => {
            const nameHtml = escapeHtml(name);
            const removeHtml = name === loadedFile ? ' <span class="sageroad-recent-loaded">(the loaded plan)</span>' :
                `<button type="button" class="sageroad-remove" data-remove="${nameHtml}" title="Remove it from the recent files" ` +
                    `aria-label="Remove ${nameHtml}">✕</button>`;
            return `<li><p><button type="button" class="sageroad-link" data-name="${nameHtml}">${nameHtml}</button>${removeHtml}</p></li>`;
        });
        element.innerHTML = `<h2 id="recent-files">Recent Files</h2><ul class="sageroad-recent">${items.join('')}</ul>`;
        for (const button of element.querySelectorAll('button[data-name]')) {
            button.addEventListener('click', () => {
                if (app.confirmReplace()) {
                    app.openLocal(button.dataset.name, null, this.globals);
                }
            });
        }
        for (const button of element.querySelectorAll('button[data-remove]')) {
            button.addEventListener('click', async () => {
                await app.removeLocal(button.dataset.remove);
                await this.renderRecent();
            });
        }
    }
}


// The plan config editor page - a new plan's, or the loaded plan's. When it's done, the plan config is the loaded
// plan's. The optional members' defaults are their controls' placeholders.
export class EditPage {
    constructor(app, globals, mode) {
        this.app = app;
        this.globals = globals;
        this.isNew = mode === 'new';
        this.closed = false;
        this.siteDefaults = null;
        const {loaded} = app;
        const title = this.isNew ? 'New Plan' : 'Edit Plan';
        if (!this.isNew && (loaded?.site ?? null) === null) {
            app.render(title, `<h1>${title}</h1>\n<p>There's no loaded plan config to edit.</p>\n` +
                `<p>${argsLink(globals, 'Back')}</p>`);
            return;
        }
        this.site = this.isNew ? {'units': 'feet'} : loaded.site;
        app.render(title, [
            `<h1>${title}</h1>`,
            '<p>A plan\'s config is the road\'s start and end points, its notes, and its design criteria. A member with a * is ' +
                'required, and an empty member is its default. To set a point, copy its latitude and longitude from a map and ' +
                'paste them into its latitude ("46.16755, -119.16811"). The areas the road must avoid, and the places it must ' +
                'pass through, are drawn on the plan\'s map, once it\'s run ("Edit Map").</p>',
            `<form id="sageroad-site" class="sageroad-form">\n${formHtml(sageRoadTypes, 'RoadSite', this.site)}\n</form>`,
            '<p id="sageroad-edit-status" class="sageroad-error"></p>',
            '<p class="sageroad-actions"><button type="button" id="sageroad-edit-done" class="sageroad-button">Done</button>' +
                `<a class="sageroad-button" href="${escapeHtml(argsURL(globals))}">Cancel</a></p>`
        ].join('\n'));
        const form = app.document.getElementById('sageroad-site');
        this.formText = JSON.stringify(formValue(sageRoadTypes, 'RoadSite', form, this.site));
        form.addEventListener('paste', (event) => {
            formPastePoint(form, event);
            this.updateDefaults();
        });
        form.addEventListener('submit', (event) => event.preventDefault());
        form.addEventListener('input', () => this.updateDefaults());
        form.addEventListener('change', () => this.updateDefaults());
        app.document.getElementById('sageroad-edit-done').addEventListener('click', () => this.done());
        this.updateDefaults();

        // The site's default margin and grid spacing are the planning tools'
        app.importPlan().then((tools) => {
            this.siteDefaults = tools.siteDefaults;
            this.updateDefaults();
        }, () => null);
    }


    close() {
        this.closed = true;
    }


    // Show the optional members' defaults - the design criteria's (in the plan config's units - the bridge fill has
    // none), the cost rates', and the site's margin and grid spacing (if the planning tools are loaded, and the points
    // are set)
    updateDefaults() {
        if (this.closed) {
            return;
        }
        const form = this.app.document.getElementById('sageroad-site');
        const site = formValue(sageRoadTypes, 'RoadSite', form, this.site);
        const placeholders = {};
        const criteria = planCriteria({'units': site.units});
        for (const [name, value] of Object.entries(criteria)) {
            placeholders[`criteria.${name}`] = `${value ?? ''}`;
        }
        for (const [name, value] of Object.entries(defaultRates)) {
            placeholders[`costRates.${name}`] = `${value}`;
        }
        const isPoint = (point) => typeof point?.latitude === 'number' && typeof point?.longitude === 'number';
        const defaults = this.siteDefaults !== null && isPoint(site.start) && isPoint(site.end) ? this.siteDefaults(site) : null;
        placeholders.margin = defaults !== null ? `${defaults.margin}` : '';
        placeholders.spacing = defaults !== null ? `${defaults.spacing}` : '';
        formPlaceholders(form, placeholders);
    }


    // The plan config is done - it's the loaded plan's, if it's valid. A loaded plan's config that wasn't edited (its
    // form's value is the value it had) is left as it is - the plan isn't changed.
    done() {
        const {app} = this;
        const site = formValue(sageRoadTypes, 'RoadSite', app.document.getElementById('sageroad-site'), this.site);
        if (!this.isNew && JSON.stringify(site) === this.formText) {
            app.goHome(this.globals);
            return;
        }
        const validated = validateSite(site);
        if ('error' in validated) {
            app.document.getElementById('sageroad-edit-status').textContent = validated.error;
            return;
        }
        if (this.isNew) {
            app.closeLoaded();
            app.setLoaded({'name': null, 'file': null, 'site': validated.site, 'changed': false, 'saved': false});
        } else {
            const {loaded} = app;
            app.setLoaded({...loaded, 'site': validated.site, 'changed': loaded.file !== null, 'saved': false});
        }
        app.goHome(this.globals);
    }
}
