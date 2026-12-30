// structures.js - the road's structures: culverts, bridges, retaining walls, and turnouts (a port of the Python planning
// tools')

import {crossSection, featureIndexes, pointInPolygons, segmentIntersect} from '../model.js';
import {featureStreams, groundElevation} from './design.js';
import {npRound, pyRound} from './numeric.js';


// Get the station mask of existing roads ([station, end station] ranges), with a tolerance for the stations' rounding
export function existingMask(stations, existingRoads) {
    const mask = new Uint8Array(stations.length);
    for (const [start, end] of existingRoads) {
        for (let ix = 0; ix < stations.length; ix++) {
            if (stations[ix] >= start - 1e-6 && stations[ix] <= end + 1e-6) {
                mask[ix] = 1;
            }
        }
    }
    return mask;
}


// Place an alignment's structures - retaining walls (where a slope doesn't daylight - the model's cross sections, on
// the terrain, so the road's walls are where its analysis needs them), culverts (at stream crossings and profile
// sags), bridges (over deep stream crossing fills), and turnouts. None are within the existing roads ([station,
// end station] ranges), unless the design rebuilds them - they're added as existing road structures. The alignment is
// its "xs" and "ys" coordinate arrays, their evenly-spaced "stations", its "profile" (the grade elevations), and the
// ground's "sideSlope" at the stations.
// "roadLength" is the road's length, measured along the alignment's points as the model does - it's a little less
// than the last station on a curved road, and no structure is beyond it. Returns the array of structure models, in
// station order.
export function designStructures(topo, design, xs, ys, stations, profile, sideSlope, existingRoads, roadLength = stations.at(-1)) {
    const count = xs.length;
    const ds = stations[1] - stations[0];
    const length = stations[count - 1];
    const asBuilt = design.rebuild ? [] : existingRoads;
    const existing = existingMask(stations, asBuilt);
    const inExisting = (stationValue) => asBuilt.some(([start, end]) => start - 1e-6 <= stationValue && stationValue <= end + 1e-6);
    const structures = [];

    // The cut (or fill) depth at each station, and whether each side's slope doesn't daylight - it needs a wall. The
    // road's direction at a station is the alignment's - central differences, one-sided at the ends.
    const depth = new Float64Array(count);
    const wallLeft = new Uint8Array(count);
    const wallRight = new Uint8Array(count);
    const rocks = featureIndexes(topo, 'rock');
    for (let ix = 0; ix < count; ix++) {
        depth[ix] = groundElevation(topo, xs[ix], ys[ix]) - profile[ix];
        const ixPrev = Math.max(0, ix - 1);
        const ixNext = Math.min(count - 1, ix + 1);
        const headingX = xs[ixNext] - xs[ixPrev];
        const headingY = ys[ixNext] - ys[ixPrev];
        const headingLength = Math.max(Math.hypot(headingX, headingY), 1e-9);
        const cutSlope = pointInPolygons(xs[ix], ys[ix], rocks) ? design.rockCutSlope : design.cutSlope;
        const {left, right} = crossSection(
            topo, xs[ix], ys[ix], profile[ix], headingX / headingLength, headingY / headingLength, design.halfWidth, cutSlope,
            design.fillSlope, design.maxSlopeHeight, false, false
        );
        wallLeft[ix] = left.daylight ? 0 : 1;
        wallRight[ix] = right.daylight ? 0 : 1;
    }

    // Stream crossings - a crossing at an alignment point, at a stream point, or where two stream lines meet is found on
    // the segments on both sides of it, and it's one crossing
    const crossings = [];
    for (const {name, points} of featureStreams(topo)) {
        for (let ixPoint = 1; ixPoint < points.length; ixPoint++) {
            const point1 = points[ixPoint - 1];
            const point2 = points[ixPoint];
            for (let ix = 0; ix < count - 1; ix++) {
                const fraction = segmentIntersect(xs[ix], ys[ix], xs[ix + 1], ys[ix + 1], point1.x, point1.y, point2.x, point2.y);
                const stationValue = fraction === null ? null : stations[ix] + fraction * ds;
                if (stationValue !== null && !inExisting(stationValue) &&
                    crossings.every(([other]) => Math.abs(other - stationValue) > 1e-6)) {
                    crossings.push([stationValue, name]);
                }
            }
        }
    }

    // Bridges for deep stream crossing fills - a single span (at most 150 feet / 45 meters) over the deepest fill. A
    // fill's bridges don't overlap: a crossing that a bridge spans has no bridge of its own, and a bridge's span ends at
    // another's.
    const bridges = [];
    const inBridge = (stationValue) => bridges.some(([start, end]) => start <= stationValue && stationValue <= end);
    const bridgeFill = (ix) => (ix >= 0 && ix < count && !inBridge(stations[ix]) ? -depth[ix] : 0);
    if (design.bridgeFill) {
        const maxSpan = design.feet ? 150 : 45;
        for (const [stationValue, name] of crossings) {
            const ixCross = pyRound(stationValue / ds);
            if (-depth[ixCross] > design.bridgeFill && !inBridge(stationValue)) {
                let ixStart = ixCross;
                let ixEnd = ixCross;
                while ((ixEnd - ixStart + 1) * ds < maxSpan) {
                    const fillBefore = bridgeFill(ixStart - 1);
                    const fillAfter = bridgeFill(ixEnd + 1);
                    if (Math.max(fillBefore, fillAfter) <= design.bridgeFill * 0.5) {
                        break;
                    }
                    if (fillBefore >= fillAfter) {
                        ixStart -= 1;
                    } else {
                        ixEnd += 1;
                    }
                }

                // A bridge has a span - over a fill of one station, it's from the station before to the station after
                if (ixStart === ixEnd) {
                    ixStart = Math.max(0, ixStart - 1);
                    ixEnd = Math.min(count - 1, ixEnd + 1);
                }
                bridges.push([stations[ixStart], stations[ixEnd]]);
                structures.push({
                    'type': 'bridge',
                    'station': npRound(stations[ixStart], 1),
                    'endStation': npRound(Math.min(roadLength, stations[ixEnd]), 1),
                    'name': `${name} bridge`
                });
            }
        }
    }

    // Culverts at stream crossings and profile sag points
    const culvertStations = [];
    for (const [stationValue, name] of crossings) {
        if (!inBridge(stationValue)) {
            culvertStations.push(stationValue);
            structures.push({
                'type': 'culvert',
                'station': npRound(Math.min(roadLength, stationValue), 1),
                'diameter': design.feet ? 3 : 0.9,
                'name': `${name} culvert`
            });
        }
    }
    const tolerance = Math.max(design.width, topo.spacing) * 2;
    for (let ix = 1; ix < count - 1; ix++) {
        if (profile[ix] < profile[ix - 1] && profile[ix] <= profile[ix + 1]) {
            const stationValue = stations[ix];
            if (!inBridge(stationValue) && !existing[ix] && culvertStations.every((other) => Math.abs(stationValue - other) > tolerance)) {
                culvertStations.push(stationValue);
                structures.push({'type': 'culvert', 'station': npRound(stationValue, 1), 'name': 'Sag cross drain'});
            }
        }
    }

    // Retaining walls where a slope does not daylight
    for (const [side, walls] of [['left', wallLeft], ['right', wallRight]]) {
        const isWall = (ix) => walls[ix] > 0 && !inBridge(stations[ix]) && !existing[ix];
        for (let ix = 0; ix < count; ix++) {
            if (isWall(ix)) {
                let ixEnd = ix;
                while (ixEnd + 1 < count && isWall(ixEnd + 1)) {
                    ixEnd += 1;
                }
                structures.push({
                    'type': 'retainingWall',
                    'station': npRound(Math.max(0, stations[ix] - ds), 1),
                    'endStation': npRound(Math.min(roadLength, stations[ixEnd] + ds), 1),
                    side
                });
                ix = ixEnd;
            }
        }
    }

    // Turnouts on the flatter side (toward the uphill side, where the cut is cheaper)
    if (design.turnoutSpacing > 0 && length > design.turnoutSpacing * 0.375) {
        const turnoutLength = design.feet ? 50 : 15;
        const turnoutCount = Math.max(1, Math.trunc(length / design.turnoutSpacing));
        for (let ixTurnout = 0; ixTurnout < turnoutCount; ixTurnout++) {
            const center = length * (ixTurnout + 1) / (turnoutCount + 1);
            const ixCenter = pyRound(center / ds);
            if (!existing[ixCenter]) {
                structures.push({
                    'type': 'turnout',
                    'station': npRound(center - turnoutLength / 2, 1),
                    'endStation': npRound(center + turnoutLength / 2, 1),
                    'side': sideSlope[ixCenter] > 0 ? 'left' : 'right'
                });
            }
        }
    }

    // Existing roads (their stations are the command's arguments, rounded as Python rounds - the structures' stations
    // above are the alignment's, rounded as numpy rounds)
    for (const [start, end] of existingRoads) {
        structures.push({
            'type': 'existingRoad',
            'station': pyRound(start, 1),
            'endStation': pyRound(Math.min(roadLength, end), 1),
            'name': 'Existing road'
        });
    }

    return structures.sort((structure1, structure2) => structure1.station - structure2.station);
}
