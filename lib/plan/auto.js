// auto.js - plan a road by procedure: the tools do every step of the plan, in order - its site, its road options, and
// its descriptions. What only a person knows is the plan config's: its design criteria, its marks (the areas the road
// avoids, the existing roads that the USGS doesn't map, and the places the road passes through), and the existing
// roads it rules out. The plan is made in memory: its files are its caller's (the command line's - cli.js - or the
// SageRoad application's page's - browser/io.js).

import {addDraws, drawCrossings} from './draws.js';
import {corridorNames, corridorOption, engineerOption, keepOptions, roadArguments, standardOptions} from './engineer.js';
import {layoutPoint, siteLayout} from './terrain.js';
import {orderPlan, planCriteria, planTopo, siteMarkNames, validateSitePlan} from '../model.js';
import {createSite} from './siteCommand.js';
import {describePlan} from './draft.js';
import {existingMask} from './structures.js';
import {number as formatNumber} from '../format.js';
import {polylineStations} from './route.js';


// The steps of a plan - their keys (the status function's), and what they do
export const autoSteps = [
    {'key': 'site', 'text': 'Build the site - its lidar terrain, streams, roads, and map, from the USGS'},
    {'key': 'options', 'text': 'Engineer the road options'},
    {'key': 'describe', 'text': 'Describe the plan'}
];


// The most options of a plan
const optionLimit = 4;


// The most times that a site is enlarged, and how much its margin is enlarged
const enlargeLimit = 2;
const enlargeFactor = 1.5;


// Plan a road by procedure - "io" is the tools' input and output functions: its "status" function, if it has one, is
// told what the plan is doing. "site" is the plan config (a road site model - it's valid), and "planValue" is its
// existing plan (an empty object, if there's none - it isn't changed). The plan's work directory (its terrain cache)
// is its file's ("planPath"), and its map image is its file's. The options are whether to fetch the site's data again
// ("isFetch"), and the road's "width" and "surface" (null for the plan config's design criteria's, or the defaults).
// Returns the exit "code", the report's "lines", the "plan" (null if its site wasn't created - if the plan failed, it's
// the plan as it was last whole), and the plan config ("site" - the run's, if its margin changed).
export async function autoPlan(io, planPath, site, planValue, options = {}) {
    const {isFetch = false, width = null, surface = null} = options;
    const lines = [];
    let config = site;
    let plan = null;
    let topo = null;
    const result = (code, resultLines) => ({code, 'lines': resultLines, 'plan': plan !== null ? orderPlan(plan) : null, 'site': config});
    const fail = (errorLines) => result(1, [...lines, ...errorLines]);

    // The plan's report, and its status - what it's doing. The status is shown as the plan is made, if the input and
    // output functions have a "status" function (of the status' text, and its step's key - autoSteps).
    const report = (...reportLines) => {
        lines.push(...reportLines);
    };
    const status = async (step, text) => {
        await io.status?.(text, step);
    };

    // Create the plan's site - the plan config's. The run's plan config changes when its margin does, and its site is
    // created again (its site data is kept, if its grid is the same). The sited plan is validated - it's the model's, in
    // the model's order. Returns the run's result if the site wasn't created, or null.
    const createPlanSite = async (sitePlan, isFetchSite = false) => {
        const created = await createSite(io, config, sitePlan, planPath, isFetchSite);
        const validated = 'error' in created ? null : validateSitePlan(created.plan);
        if (validated === null || 'error' in validated) {
            return fail(validated === null ? created.error : [`error: The road plan "${planPath}" is invalid:`, '', validated.error]);
        }
        ({plan} = validated);
        topo = planTopo(plan);
        report(...created.lines);
        return null;
    };
    await status('site', 'Creating the site - its terrain, streams, roads, and map are the USGS\'s');
    const siteFailure = await createPlanSite(planValue, isFetch);
    if (siteFailure !== null) {
        return siteFailure;
    }
    const {units} = plan;

    // Engineer the options - the standard options, and an option through each place to pass through - and add the
    // unmapped draws they cross, as streams, until they cross none. The options don't follow the existing roads that
    // the plan config rules out (they're the plan's roads still). If the site may be too small for the standard
    // options, its margin is enlarged and its site is created again. Another corridor is engineered once the other
    // options cross no unmapped draws (it's a choice against the standard options as they'll be, and it's often not an
    // option) - if it's an option that crosses unmapped draws, they're added, and the options are engineered again.
    const ruleOut = config.ruleOut ?? [];
    const roadArgs = roadArguments({width, surface, ruleOut});
    let standard;
    let corridor;
    let names;
    let placeLines;
    let placeNotes;
    let unhandled;
    const draws = [];
    const addCrossedDraws = (optionNames) => {
        const crossed = crossedDraws(plan, topo, optionNames).filter((number) => !draws.includes(number));
        if (crossed.length > 0) {
            addDraws(plan, topo, crossed);
            topo = planTopo(plan);
            draws.push(...crossed);
        }
        return crossed.length > 0;
    };
    for (let enlargements = 0; ;) {
        await status('options', 'Engineering the standard options');
        standard = standardOptions(plan, topo, roadArgs);
        const isGradeFailure = standard.error !== null && standard.isGrade;
        if ((isGradeFailure || (standard.error === null && standard.atEdge)) && enlargements < enlargeLimit) {
            enlargements += 1;
            const margin = Math.round(siteLayout(config).margin * enlargeFactor);
            report(
                `Site: ${isGradeFailure ? 'there\'s no road within the grade limit' : 'the standard options are at the site\'s edge'} - ` +
                    `the site's margin is enlarged to ${margin} ${units}`
            );
            await status('site', 'Creating the larger site - its terrain, streams, roads, and map are the USGS\'s');
            config = {...config, margin};
            const largerFailure = await createPlanSite(plan);
            if (largerFailure !== null) {
                return largerFailure;
            }
            continue;
        }
        if (standard.error !== null) {
            return fail([
                ...standard.lines,
                `error: ${standard.error}`,
                ...(isGradeFailure ? [
                    `error: The site was enlarged ${enlargements} times - the road needs a higher maximum grade (the plan config's ` +
                        'design criteria)'
                ] : [])
            ]);
        }

        // The plan's options are in cost score order - the draws they cross are added in their order
        keepOptions(plan, topo);
        names = [...standard.names];

        // The options through the places to pass through
        placeLines = [];
        placeNotes = [];
        unhandled = [];
        const layout = siteLayout(config);
        const placeNames = siteMarkNames(config, 'passThrough');
        const viaNames = [];
        for (const [ixPlace, place] of (config.passThrough ?? []).entries()) {
            const placeName = placeNames[ixPlace];
            const [pointX, pointY] = layoutPoint(layout, place.latitude, place.longitude).map((value) => Math.round(value));

            // The place's option's name - places of one name have options of their own
            let name = `Via ${placeName}`;
            for (let number = 2; viaNames.includes(name); number++) {
                name = `Via ${placeName} (${number})`;
            }
            viaNames.push(name);
            if (pointX < 0 || pointY < 0 || pointX > topo.width || pointY > topo.height) {
                unhandled.push(`pass through "${placeName}" - it isn't within the site`);
                continue;
            }
            await status('options', `Engineering the option "${name}"`);
            const routed = engineerOption(plan, topo, {...roadArgs, name, 'via': [[pointX, pointY]]});
            if (routed.error === null && routed.passed.length === 0) {
                names.push(name);
                placeLines.push(...routed.lines, `Place: "${name}" passes through "${placeName}"`);
            } else if (routed.error === null) {
                // The place is a dead end off the road's way - the road passes it by
                const passes = `"${name}" passes ${formatNumber(routed.passed[0].distance, 0)} ${units} from "${placeName}"`;
                names.push(name);
                placeLines.push(...routed.lines, `Place: ${passes} - it's a dead end off the road's way`);
                placeNotes.push(
                    `${passes} - the place is a dead end off the road's way (the road would go out to it and return), so the road ` +
                        'passes it by.'
                );
            } else {
                unhandled.push(`pass through "${placeName}" - ${routed.error}`);
            }
        }

        // The unmapped draws the options cross - each is added as a stream, and the options are engineered again
        if (addCrossedDraws(names)) {
            continue;
        }

        // Another corridor - if there's one that's a real choice against the standard options
        await status('options', 'Engineering another corridor');
        corridor = corridorOption(plan, topo, roadArgs, standard.followsRoads);
        if (corridor.name === null) {
            break;
        } else if (!addCrossedDraws([corridor.name])) {
            names.push(corridor.name);
            break;
        }
    }
    if (draws.length > 0) {
        report(`Draws: added the unmapped draws the options crossed, as streams - ${draws.map((number) => `Draw ${number}`).join(', ')}`);
    }

    // The existing roads that are ruled out - the site's roads of the plan config's names (in any case). A name that
    // isn't a road's isn't acted on.
    const roadNames = [...new Set(topo.features.filter(({type, name = null}) => type === 'road' && name !== null).map(({name}) => name))];
    const isName = (first, second) => first.toLowerCase() === second.toLowerCase();
    const ruledOut = roadNames.filter((name) => ruleOut.some((roadName) => isName(roadName, name)));
    for (const name of ruledOut) {
        report(`Road: the existing road "${name}" is ruled out - the options don't follow it`);
    }
    for (const roadName of ruleOut.filter((ruleName) => !roadNames.some((name) => isName(ruleName, name)))) {
        unhandled.push(`rule out the road "${roadName}" - the site has no existing road of that name`);
    }
    report(...standard.lines, ...corridor.lines, ...placeLines);

    // Keep the plan's options - those it engineered, the best first. If there are too many, the other corridor is the
    // first that isn't kept.
    await status('describe', 'Writing the descriptions');
    let keptLines = keepOptions(plan, topo, names);
    if (names.length > optionLimit) {
        const ordered = plan.options.map(({name}) => name);
        const isCorridor = (name) => corridorNames.includes(name);
        const keptNames = [...ordered.filter((name) => !isCorridor(name)), ...ordered.filter(isCorridor)];
        keptLines = keepOptions(plan, topo, keptNames.slice(0, optionLimit));
    }
    report(...keptLines);

    // The descriptions - the plan's facts, and what the plan didn't do of its config
    for (const text of unhandled) {
        report(`Config: NOT acted on - ${text}`);
    }

    // The plan's draws are this run's, and the runs' before it (a plan that's made again has them - its site data is
    // kept). A plan's added streams are its draws.
    const hasDraws = draws.length > 0 || topo.features.some((feature) => feature.type === 'stream' && feature.added === true);
    describePlan(plan, topo, {
        'featureNotes': hasDraws ? [drawsNote] : [],
        'optionNotes': [
            ...standard.notes,
            ...(ruledOut.length > 0 ? [`The options don't follow the existing roads that the plan config rules out: ${
                ruledOut.map((name) => `"${name}"`).join(', ')}.`] : []),
            ...placeNotes,
            ...(corridor.note !== null ? [corridor.note] : [])
        ],
        'limitations': unhandled.length > 0 ? [`These of the plan config weren't acted on: ${unhandled.join('; ')}.`] : []
    });
    return result(0, lines);
}


// The descriptions' note of the draws that were added
const drawsNote = 'The draws are the terrain\'s unmapped draws that the options crossed - each crossing has a culvert.';


// Get the numbers of the unmapped draws that a plan's options of names cross
function crossedDraws(plan, topo, names) {
    const numbers = [];
    for (const option of plan.options.filter(({name}) => names.includes(name))) {
        const xs = option.alignment.map((point) => point.x);
        const ys = option.alignment.map((point) => point.y);
        const stations = polylineStations(xs, ys);
        const existingRoads = option.structures.filter(({type}) => type === 'existingRoad').map(
            ({station, endStation}) => [station, endStation]
        );
        const mask = existingMask(stations, planCriteria(plan).existingRoads === 'rebuild' ? [] : existingRoads);
        for (const {number} of drawCrossings(topo, plan.units, xs, ys, stations, mask)) {
            if (!numbers.includes(number)) {
                numbers.push(number);
            }
        }
    }
    return numbers;
}
