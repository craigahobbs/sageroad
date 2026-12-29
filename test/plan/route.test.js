import {blockedPlan, designArgs, expected, hillPlan, plain, planePlan, roadPlan} from './roadFixtures.js';
import {
    followRoads, halfCircleMoves, polylineStations, resamplePolyline, roadOverlaps, routeLattice, routeNode, routeSearch,
    smoothCurves, turnRadius, viaTurnBacks
} from '../../lib/plan/route.js';
import {planTopo, segmentIntersect} from '../../lib/model.js';
import assert from 'node:assert/strict';
import {createDesign} from '../../lib/plan/design.js';
import {lineIndex} from '../../lib/plan/roads.js';
import test from 'node:test';


// Search a topography for a route - a search of its route lattice
function searchTopo(topo, design, start, end, gradeWeight, slopeWeight, startHeading, softBand, gradeMargin, roads) {
    const routeNodes = routeLattice(topo, design, slopeWeight, roads);
    return routeSearch(routeNodes, design, start, end, gradeWeight, startHeading, softBand, gradeMargin);
}


// Search for a plan's route - without existing roads, none of the path is one. Its points' headings are the start
// heading, then each move's - the last is the route's.
function search(plan, args, ...searchArgs) {
    const route = searchTopo(planTopo(plan), createDesign(plan, args), ...searchArgs);
    if (route === null) {
        return null;
    }
    const {existing, headings, ...pathRoute} = route;
    assert.deepEqual(existing, new Array(route.path.length).fill(false));
    assert.deepEqual([headings.length, headings[0], headings.at(-1)], [route.path.length, searchArgs[4] ?? null, route.heading]);
    return pathRoute;
}


test('polylineStations', () => {
    assert.deepEqual(plain(polylineStations([0, 3, 3, 10], [0, 4, 4, 4])), [0, 5, 5, 12]);
    assert.deepEqual(plain(polylineStations(expected.arc.x, expected.arc.y)), expected.arc.stations);
    assert.deepEqual(plain(polylineStations([5], [5])), [0]);
});


test('resamplePolyline', () => {
    // 120 feet of polyline at a 7 foot interval is 19 points, 6.67 feet apart - a repeated point is fine
    const {'x': xs, 'y': ys, stations} = resamplePolyline([0, 30, 30, 100], [0, 40, 40, 40], 7);
    assert.deepEqual(plain({'x': xs, 'y': ys, stations}), expected.resample);
    assert.equal(stations.length, 19);
    assert.deepEqual([xs[0], ys[0], stations[0], xs[18], ys[18], stations[18]], [0, 0, 0, 100, 40, 120]);
    assert.ok(Math.abs(stations[1] - 120 / 18) < 1e-12);

    // A polyline shorter than the interval is its end points
    assert.deepEqual(plain(resamplePolyline([0, 3], [0, 4], 10)), {'x': [0, 3], 'y': [0, 4], 'stations': [0, 5]});
});


test('turnRadius', () => {
    // A quarter circle arc of radius 100 - the ends have no radius
    const radius = turnRadius(expected.arc.x, expected.arc.y);
    assert.deepEqual(plain(radius), expected.arc.radius);
    assert.deepEqual([radius[0], radius[19]], [Infinity, Infinity]);
    assert.ok(radius.slice(1, -1).every((value) => Math.abs(value - 100) < 1e-4));

    // A straight run has no radius
    assert.deepEqual(plain(turnRadius([0, 1, 2, 3], [0, 1, 2, 3])), [null, null, null, null]);
    assert.deepEqual(plain(turnRadius([0, 10, 10], [0, 0, 10])), [null, 7.0710678118654755, null]);
});


test('smoothCurves', () => {
    // A right angle is smoothed to the minimum radius (and 10% more) - the end points are kept
    const {'x': xs, 'y': ys, ranges} = smoothCurves([[0, 0], [100, 0], [100, 100]], 5, 30);
    assert.deepEqual(ranges, []);
    assert.deepEqual(plain({'x': xs, 'y': ys}), {'x': expected.smooth.x, 'y': expected.smooth.y});
    assert.deepEqual([xs.length, xs[0], ys[0], xs.at(-1), ys.at(-1)], [41, 0, 0, 100, 100]);
    const radiusMin = Math.min(...turnRadius(xs, ys).slice(2, -2));
    assert.equal(radiusMin, expected.smooth.minRadius);
    assert.ok(radiusMin >= 33 && radiusMin < 34);

    // A polyline that needs no smoothing is only resampled
    const {resampled, ...smoothed} = smoothCurves([[0, 0], [50, 0], [60, 30]], 10, 5);
    assert.deepEqual(plain(smoothed), {...expected['smooth-none'], 'ranges': []});
    const polyline = resamplePolyline([0, 50, 60], [0, 0, 30], 10);
    assert.deepEqual(plain(smoothed), plain({'x': polyline.x, 'y': polyline.y, 'ranges': []}));

    // The polyline before it's smoothed is the resampled polyline
    assert.deepEqual(plain(resampled), plain(polyline));
    assert.deepEqual(
        plain(smoothCurves([[0, 0], [100, 0], [100, 100]], 5, 30).resampled), plain(resamplePolyline([0, 100, 100], [0, 0, 100], 5))
    );
});


// Search for a plan's route from its start point to its end point, following its existing roads - returns the route
// and the roads' index
function searchRoads(plan) {
    const topo = planTopo(plan);
    const roads = lineIndex(topo.features, 'road', 100);
    const route = searchTopo(
        topo, createDesign(plan, designArgs()), [plan.start.x, plan.start.y], [plan.end.x, plan.end.y], 1, 1, null, 0.03, 0, roads
    );
    return {route, roads};
}


// A path's points along a line of the lattice - "count" points from a point, "dx" and "dy" lattice steps apart
function latticeLine(pointX, pointY, dx, dy, count) {
    return Array.from({'length': count}, (unused, ix) => [pointX + ix * dx * 23.5, pointY + ix * dy * 23.5]);
}


test('smoothCurves, existing roads', () => {
    // A right angle within an existing road is the road's - the right angle after it is smoothed. The existing road's
    // last point is smoothed, too - it's where the road meets the new road's curve.
    const points = [[0, 0], [100, 0], [100, 100], [200, 100]];
    const {'x': xs, 'y': ys, ranges} = smoothCurves(points, 5, 30, [[20, 150]]);
    assert.equal(xs.length, 61);
    assert.deepEqual(plain({'x': xs.slice(4, 30), 'y': ys.slice(4, 30)}), {
        'x': [...Array.from({'length': 17}, (unused, ix) => 20 + 5 * ix), ...new Array(9).fill(100)],
        'y': [...new Array(17).fill(0), ...Array.from({'length': 9}, (unused, ix) => 5 + 5 * ix)]
    });
    assert.deepEqual([xs[30], ys[30], xs[40], ys[40]].map((value) => Math.round(value * 10) / 10), [100.6, 49.4, 114.5, 85.5]);
    assert.ok(Math.min(...turnRadius(xs, ys).slice(29, -2)) >= 33);

    // The existing road's stations are the smoothed polyline's
    assert.deepEqual(ranges, [[20, 145]]);

    // The smoothed polyline is shorter - an existing road to its end is to its new end
    const toEnd = smoothCurves(points, 5, 30, [[250, 300]]);
    assert.ok(toEnd.ranges[0][1] < 297 && toEnd.ranges[0][1] === polylineStations(toEnd.x, toEnd.y).at(-1));
    assert.deepEqual([toEnd.x.at(-10), toEnd.y.at(-10)], [155, 100]);

    // An existing road that's less than two of the polyline's points isn't kept
    assert.deepEqual(smoothCurves(points, 5, 30, [[21, 24], [400, 500], [52, 49]]).ranges, []);
});


test('smoothCurves, existing roads that are rebuilt', () => {
    // An existing road - a quarter arc of a 100 foot radius, 300 feet north, a right angle west, and 200 feet west
    const arc = Array.from({'length': 19}, (unused, ix) => [100 * Math.sin(ix * Math.PI / 36), 100 - 100 * Math.cos(ix * Math.PI / 36)]);
    const points = [...arc, [100, 400], [-100, 400]];
    const resampled = resamplePolyline(points.map(([pointX]) => pointX), points.map(([, pointY]) => pointY), 5);
    const minRadius = (smoothed) => Math.min(...turnRadius(smoothed.x, smoothed.y).slice(2, -2));
    const moved = (smoothed) => smoothed.x.map((pointX, ix) => Math.hypot(pointX - resampled.x[ix], smoothed.y[ix] - resampled.y[ix]));

    // Upgraded, its curves are its own
    const upgraded = smoothCurves(points, 5, 30, [[0, 1000]], false);
    assert.ok(moved(upgraded).every((distance) => distance === 0));
    assert.ok(minRadius(upgraded) < 4);

    // Rebuilt, its right angle is smoothed to the minimum radius - and only near the right angle, so the arc, which meets
    // the minimum radius, is where it was (the first point that moved is 325 feet along the road)
    const rebuilt = smoothCurves(points, 5, 30, [[0, 1000]], true);
    assert.equal(rebuilt.x.length, 133);
    assert.ok(minRadius(rebuilt) >= 33);
    assert.equal(moved(rebuilt).findIndex((distance) => distance > 0), 65);
    assert.deepEqual(rebuilt.ranges, [[0, polylineStations(rebuilt.x, rebuilt.y).at(-1)]]);

    // A new road's turn passes smooth all of it - its arc moves, too
    const allNew = smoothCurves(points, 5, 30);
    assert.ok(minRadius(allNew) >= 33);
    assert.ok(Math.max(...moved(allNew).slice(0, 31)) > 6);
});


test('viaTurnBacks', () => {
    // A road east for 1,000 feet, then back west 20 feet to its north - at a 5 foot interval
    const xs = [];
    const ys = [];
    for (let ix = 0; ix <= 200; ix++) {
        xs.push(ix * 5);
        ys.push(0);
    }
    for (let ix = 0; ix <= 200; ix++) {
        xs.push(1000 - ix * 5);
        ys.push(20);
    }
    const stations = xs.map((unused, ix) => (ix <= 200 ? ix * 5 : 1020 + (ix - 201) * 5));

    // The road passes its first via point, and turns back at its second - the 500 feet before and after it end 20 feet
    // apart. It passes its third.
    assert.deepEqual(viaTurnBacks(xs, ys, stations, [[400, 3], [1010, 10], [600, 25]], 500), [{'via': 1, 'station': 1000}]);

    // Within a shorter reach of the first via point, the road's ends - the road before and after it is compared
    assert.deepEqual(viaTurnBacks(xs, ys, stations, [[5, 0], [5, 20]], 2500), [{'via': 0, 'station': 5}, {'via': 1, 'station': 2015}]);
    assert.deepEqual(viaTurnBacks(xs, ys, stations, [], 500), []);
});


test('roadOverlaps', () => {
    // A road's alignment at a 5 foot interval, from its points - returns its coordinate arrays and its stations
    const road = (points) => {
        const {'x': xs, 'y': ys, stations} = resamplePolyline(points.map((point) => point[0]), points.map((point) => point[1]), 5);
        return [xs, ys, stations];
    };
    const overlapStations = (points, width, minGap) => {
        const [xs, ys, stations] = road(points);
        const overlaps = roadOverlaps(xs, ys, stations, width, minGap);
        return overlaps === null ? null : [...overlaps.entries()].filter(([, ixLast]) => ixLast !== -1).map(([ix, ixLast]) => (
            [stations[ix], stations[ixLast]]
        ));
    };

    // A road that doesn't overlap itself - a straight road, and a road that turns back 20 feet from itself (it's 14
    // feet wide)
    assert.equal(overlapStations([[0, 0], [1000, 0]], 14, 150), null);
    const hairpin = [[0, 0], [1000, 0], [1000, 20], [0, 20]];
    assert.equal(overlapStations(hairpin, 14, 150), null);

    // A wider road's bed overlaps itself there - but for its parts within the gap of each other, along the road (its
    // turn's: the part from station 935 to 940 is more than 150 feet from the part that ends at station 1100). Each
    // part's overlap is the last point of the last part that it overlaps.
    const wide = overlapStations(hairpin, 24, 150);
    assert.deepEqual([wide[0], wide.at(-1)], [[0, 2020], [935, 1100]]);
    assert.equal(wide.length, 188);
    assert.equal(overlapStations(hairpin, 24, 2100), null);

    // A road that crosses itself, at its stations 250 and 1350 - its parts at the crossing overlap, however narrow it is
    const crossing = [[0, 0], [500, 0], [500, 300], [250, 300], [250, -200]];
    assert.deepEqual(overlapStations(crossing, 14, 150), [[235, 1360], [240, 1365], [245, 1365], [250, 1365], [255, 1365], [260, 1360]]);
    assert.deepEqual(overlapStations(crossing, 0.1, 150), [[245, 1355], [250, 1355]]);

    // A road that runs back along itself, 5 feet from itself - its first part overlaps its last. Its turn's sides are 10
    // feet apart, and they overlap too, where they're more than the gap apart along the road.
    const back = overlapStations([[0, 0], [1000, 0], [1000, 200], [990, 200], [990, 5], [0, 5]], 14, 150);
    assert.deepEqual([back[0], back.at(-1)], [[0, 2395], [1125, 1295]]);
});


test('smoothCurves, a sharp junction with an existing road', () => {
    // A new road turns 110 degrees onto an existing road, at a 5 foot interval and a 50 foot minimum radius - the turn
    // passes (400) don't widen the junction's curve to the minimum radius, so the points near it are smoothed until
    // it is
    const turn = (degrees) => [[0, 0], [600, 0], [600 + 600 * Math.cos(degrees * Math.PI / 180), 600 * Math.sin(degrees * Math.PI / 180)]];
    const {'x': xs, 'y': ys, ranges} = smoothCurves(turn(110), 5, 50, [[600, 1200]]);
    const stations = polylineStations(xs, ys);
    const radius = turnRadius(xs, ys);
    const ixExisting = stations.findIndex((stationValue) => stationValue >= ranges[0][0] - 1e-6);
    assert.ok(Math.min(...radius.slice(2, ixExisting)) >= 55);
    assert.ok(Math.min(...radius.slice(2, ixExisting)) < 56);

    // The junction's curve is new road - 35 points (175 feet) of the existing road's 121, of the 40 it may be
    assert.equal(ranges.length, 1);
    assert.equal(xs.length - ixExisting, 121 - 35);
    assert.equal(ranges[0][1], stations.at(-1));

    // Only the points near the curve moved - the new road's first 300 feet (to a thousandth of a foot) and the
    // existing road's last 400 feet are where they were
    assert.ok(xs.slice(0, 61).every((value, ix) => Math.abs(value - ix * 5) < 1e-3));
    assert.ok(ys.slice(0, 61).every((value) => Math.abs(value) < 1e-3));
    const [, , [endX, endY]] = turn(110);
    assert.deepEqual([xs.at(-1), ys.at(-1)], [endX, endY]);
    assert.ok(Math.abs(xs.at(-81) - (600 + 200 * Math.cos(110 * Math.PI / 180))) < 1e-9);
    assert.ok(Math.abs(ys.at(-81) - 200 * Math.sin(110 * Math.PI / 180)) < 1e-9);

    // A junction too sharp to smooth to the minimum radius keeps a tight curve - it needs a switchback
    const hairpin = smoothCurves(turn(170), 5, 50, [[600, 1200]]);
    const hairpinRadius = turnRadius(hairpin.x, hairpin.y);
    assert.ok(Math.min(...hairpinRadius.slice(2, 200)) < 50);
    assert.ok(hairpin.y.slice(0, 41).every((value) => Math.abs(value) < 1e-3));
});


test('smoothCurves, a junction with an existing road', () => {
    // A new road meets an existing road at a right angle - the corner is the junction's curve, so the existing road
    // starts where the curve ends (the curve is new road, 33 feet of it along the existing road)
    const corner = [[0, 0], [100, 0], [100, 300]];
    const {'x': xs, 'y': ys, ranges} = smoothCurves(corner, 5, 30, [[100, 400]]);
    assert.deepEqual(ranges.map(([start, end]) => [Math.round(start * 10) / 10, Math.round(end * 10) / 10]), [[132.8, 377.8]]);
    assert.ok(Math.min(...turnRadius(xs, ys).slice(2, -2)) >= 33);
    assert.deepEqual([xs[31], ys[31], xs.at(-1), ys.at(-1)], [100, 55, 100, 300]);
    assert.equal(ranges[0][1], polylineStations(xs, ys).at(-1));

    // An existing road from the polyline's start - its end at the corner is the junction's curve
    const fromStart = smoothCurves(corner, 5, 30, [[0, 100]]);
    assert.deepEqual(fromStart.ranges, [[0, 45]]);
    assert.ok(Math.min(...turnRadius(fromStart.x, fromStart.y).slice(2, -2)) >= 33);

    // An existing road with a corner of its own, away from its ends, keeps it
    const within = smoothCurves(corner, 5, 30, [[95, 110]]);
    assert.deepEqual(within.ranges, [[95, 110]]);
    assert.deepEqual([within.x[20], within.y[20]], [100, 0]);

    // A short existing road at the corner is all the junction's curve - it's new road
    const short = smoothCurves(corner, 5, 30, [[100, 110]]);
    assert.deepEqual(short.ranges, []);
    assert.ok(Math.min(...turnRadius(short.x, short.y).slice(2, -2)) >= 33);

    // An existing road that's all tight curves - the junction's curve is at most four of the minimum radius (24 points)
    const zigzag = [[0, 0], [100, 0], ...Array.from({'length': 40}, (unused, ix) => [110 + ix * 10, ix % 2 === 0 ? 10 : 0])];
    const tight = smoothCurves(zigzag, 5, 30, [[100, 1000]]);
    const stations = polylineStations(tight.x, tight.y);
    assert.equal(tight.x.length, 135);
    assert.deepEqual(tight.ranges, [[stations[21 + 24], stations[134]]]);
    assert.ok(Math.min(...turnRadius(tight.x, tight.y).slice(47, -2)) < 10);
});


test('routeSearch, existing roads', () => {
    // An existing road, east and then north to the end point, is cheaper than a new road straight there - the route is
    // a new road east to the existing road, and then it follows it around its corner (the trail isn't a road)
    const {route} = searchRoads(roadPlan());
    assert.deepEqual(route.path, [...latticeLine(47, 47, 1, 0, 12), ...latticeLine(329, 94, 0, 1, 12)]);
    assert.deepEqual(route.existing, [...new Array(5).fill(false), ...new Array(19).fill(true)]);
    assert.deepEqual([route.lattice, route.heading], [23.5, 4]);

    // An all-new road is straight there
    const plan = roadPlan();
    const args = [[plan.start.x, plan.start.y], [plan.end.x, plan.end.y], 1, 1];
    const allNew = searchTopo(planTopo(plan), createDesign(plan, designArgs()), ...args);
    assert.deepEqual(allNew.path, [[47, 47], ...latticeLine(70.5, 94, 1, 1, 12)]);
    assert.deepEqual(allNew.existing, new Array(13).fill(false));

    // An exclusion area over the existing road - the route is a new road around it, to the road beyond it
    plan.topography.features.push(
        {'type': 'exclusion', 'points': [{'x': 200, 'y': 20}, {'x': 260, 'y': 20}, {'x': 260, 'y': 80}, {'x': 200, 'y': 80}]}
    );
    const excluded = searchRoads(plan).route;
    assert.deepEqual(excluded.existing, [...new Array(8).fill(false), ...new Array(5).fill(true)]);
    assert.deepEqual(excluded.path.slice(7), latticeLine(329, 235, 0, 1, 6));
    assert.ok(excluded.path.every(([pointX, pointY]) => !(pointX >= 200 && pointX <= 260 && pointY >= 20 && pointY <= 80)));
});


test('routeSearch, between existing roads', () => {
    // Two existing roads, two lattice rows apart - the route from one to the other is a new road between them (a move
    // from a road to another isn't along a road)
    const plan = roadPlan([[47, 47], [329, 47]]);
    plan.topography.features.push({'type': 'road', 'points': [{'x': 47, 'y': 94}, {'x': 329, 'y': 94}]});
    plan.end = {'x': 329, 'y': 94};
    const {route} = searchRoads(plan);
    assert.deepEqual(route.path, [[47, 47], [70.5, 70.5], ...latticeLine(117.5, 94, 1, 0, 10)]);
    assert.deepEqual(route.existing, [false, false, false, ...new Array(9).fill(true)]);
});


test('routeSearch, an existing road\'s stream crossing', () => {
    // An existing road the long way around - a new road straight to the end point is cheaper
    const plan = roadPlan([[47, 188], [47, 329], [141, 329], [141, 188]]);
    plan.start = {'x': 47, 'y': 188};
    plan.end = {'x': 141, 'y': 188};
    let {route} = searchRoads(plan);
    assert.deepEqual(route.path, latticeLine(47, 188, 1, 0, 5));
    assert.deepEqual(route.existing, new Array(5).fill(false));

    // A stream between the points, with costly culverts - the existing road has its own crossing, so the route follows
    // it, around its corners
    plan.topography.features.push({'type': 'stream', 'points': [{'x': 94, 'y': 0}, {'x': 94, 'y': 400}]});
    plan.costRates = {'culvertEnds': 100000};
    ({route} = searchRoads(plan));
    assert.deepEqual(route.path, [
        ...latticeLine(47, 188, 0, 1, 5), [70.5, 329], [94, 329], ...latticeLine(141, 305.5, 0, -1, 6)
    ]);
    assert.deepEqual(route.existing, [false, ...new Array(12).fill(true)]);
});


// Search a plan's route along its existing roads - they're rebuilt to the design criteria, or upgraded
function searchRebuilt(plan, existingRoads) {
    return searchRoads({...plan, 'criteria': {...plan.criteria, existingRoads}}).route;
}


test('routeSearch, existing roads that are rebuilt', () => {
    // A rebuilt road is built where the existing road is - its route is the upgraded road's: around the road's corner,
    // straight up a 16% slope (steeper than the 11% design grade), and across a stream that has costly culverts
    const steep = planePlan({'rise': 0.16, 'size': 41});
    steep.topography.features = [{'type': 'road', 'name': 'Steep Rd', 'points': [{'x': 200, 'y': 0}, {'x': 200, 'y': 400}]}];
    steep.start = {'x': 200, 'y': 23.5};
    steep.end = {'x': 200, 'y': 282};
    const crossing = roadPlan([[47, 188], [47, 329], [141, 329], [141, 188]]);
    crossing.start = {'x': 47, 'y': 188};
    crossing.end = {'x': 141, 'y': 188};
    crossing.topography.features.push({'type': 'stream', 'points': [{'x': 105, 'y': 0}, {'x': 105, 'y': 400}]});
    crossing.costRates = {'culvertEnds': 100000};
    for (const [plan, moves] of [[roadPlan(), 19], [steep, 11], [crossing, 12]]) {
        const rebuilt = searchRebuilt(plan, 'rebuild');
        assert.deepEqual(rebuilt, searchRebuilt(plan, 'upgrade'));
        assert.equal(rebuilt.existing.filter((isExisting) => isExisting).length, moves);
    }
});


test('routeSearch, a rebuilt road beside a stream', () => {
    // An existing road east along a creek - the creek's line is 5 feet from the road's, within the road's half-width (a
    // map's stream line is no nearer the stream than that). The road isn't in the creek's channel - it's built there - so
    // the route follows it, upgraded or rebuilt.
    const plan = roadPlan([[0, 188], [400, 188]]);
    plan.topography.features.push({'type': 'stream', 'name': 'Mill Creek', 'points': [{'x': 0, 'y': 193}, {'x': 400, 'y': 193}]});
    plan.start = {'x': 47, 'y': 188};
    plan.end = {'x': 352.5, 'y': 188};
    for (const existingRoads of ['upgrade', 'rebuild']) {
        const route = searchRebuilt(plan, existingRoads);
        assert.deepEqual(route.path, latticeLine(47, 188, 1, 0, 14), existingRoads);
        assert.deepEqual(route.existing, [false, ...new Array(13).fill(true)], existingRoads);
    }
});


test('followRoads', () => {
    // An existing road that isn't on the route search's lattice - the route's points along it are moved onto it, and
    // it's an existing road from a transition's length after the route joins it, to the route's end
    const plan = roadPlan([[100, 60], [340, 60], [340, 340]]);
    const {route, roads} = searchRoads(plan);
    assert.deepEqual(route.path, [...latticeLine(47, 47, 1, 0, 12), ...latticeLine(329, 94, 0, 1, 12)]);
    assert.deepEqual(route.existing, [false, false, false, ...new Array(21).fill(true)]);
    const {points, ranges} = followRoads(route.path, route.existing, roads, 23.5, 100, 50);
    assert.deepEqual(points, [
        [47, 47], [70.5, 47], [100, 60], ...latticeLine(117.5, 60, 1, 0, 9), ...latticeLine(340, 94, 0, 1, 11), [329, 352.5]
    ]);
    assert.deepEqual(ranges.map(([start, end]) => [Math.round(start * 10) / 10, Math.round(end * 10) / 10]), [[105.7, 570.6]]);
    assert.equal(ranges[0][1], polylineStations(points.map((point) => point[0]), points.map((point) => point[1])).at(-1));

    // The path isn't changed
    assert.deepEqual(route.path[2], [94, 47]);

    // Runs along existing roads - from the path's start, between new roads, and to the path's end. A run shorter than
    // the minimum length, less its transitions, isn't an existing road - it's a new road, where the path is.
    const path = latticeLine(94, 47, 1, 0, 11);
    const flags = (text) => Array.from(text, (flag) => flag === '1');
    const followed = followRoads(path, flags('01110011101'), roads, 23.5, 40, 10);
    assert.deepEqual(followed.points, [
        [94, 47], [117.5, 60], [141, 60], [164.5, 60], [188, 47], [211.5, 60], [235, 60], [258.5, 60], [282, 60], [305.5, 47], [329, 47]
    ]);
    assert.deepEqual(
        followed.ranges.map(([start, end]) => [Math.round(start * 10) / 10, Math.round(end * 10) / 10]),
        [[0, 63.9], [137.6, 188.1]]
    );

    // A path without existing roads
    assert.deepEqual(followRoads(path, flags('00000000000'), roads, 23.5, 40, 10), {'points': path, 'ranges': []});
});


test('followRoads, the road\'s line', () => {
    // A road that winds between the route's points - east, a jog north, east, and back south. The route follows the
    // road's line: between two of its points on the road, the road's points between them are the route's, too. A route
    // point that's at a road's point (100,50) isn't repeated.
    const road = (points) => lineIndex(
        [{'type': 'road', 'points': points.map(([pointX, pointY]) => ({'x': pointX, 'y': pointY}))}], 'road', 100
    );
    const winding = road([[0, 50], [60, 50], [60, 56], [100, 56], [100, 50], [160, 50]]);
    const path = latticeLine(23.5, 47, 1, 0, 6);
    const flags = (text) => Array.from(text, (flag) => flag === '1');
    const {points, ranges} = followRoads(path, flags('011111'), winding, 23.5, 10, 10);
    assert.deepEqual(points, [
        [23.5, 47], [47, 50], [60, 50], [60, 56], [70.5, 56], [100, 56], [100, 50], [117.5, 50], [141, 47]
    ]);
    assert.deepEqual(ranges, [[0, polylineStations(points.map((point) => point[0]), points.map((point) => point[1])).at(-1)]]);

    // A road that loops away from the route between two of its points - a hairpin north - isn't the road the route
    // follows there (the route's move is across the hairpin's legs), so the route's line is the move's
    const hairpin = road([[0, 50], [60, 50], [60, 200], [70, 200], [70, 52], [160, 52]]);
    assert.deepEqual(
        followRoads([[23.5, 47], [47, 47], [94, 47], [117.5, 47]], flags('0111'), hairpin, 23.5, 10, 10).points,
        [[23.5, 47], [47, 50], [94, 52], [117.5, 47]]
    );

    // A run's point that isn't within the lattice spacing of a road is where it is - a place to pass through beside
    // the road is the path's point, in the place of its node on the road. The road's points between the points before
    // and after it aren't the route's.
    const straight = road([[0, 50], [80, 50], [80, 52], [160, 52]]);
    const beside = followRoads([[23.5, 47], [47, 47], [70.5, 80], [94, 47], [117.5, 47]], flags('01111'), straight, 23.5, 10, 10);
    assert.deepEqual(beside.points, [[23.5, 47], [47, 50], [70.5, 80], [94, 52], [117.5, 47]]);
    assert.deepEqual(
        beside.ranges,
        [[0, polylineStations(beside.points.map((point) => point[0]), beside.points.map((point) => point[1])).at(-1)]]
    );
});


test('routeSearch', () => {
    // A 20% plane needs a switchback route to climb at the design grade - the route starts and ends at the points
    const plane = planePlan({'rise': 0.2, 'size': 31});
    let route = search(plane, designArgs(), [50, 50], [150, 250], 1, 1);
    assert.deepEqual(route, expected['route-plane']);
    assert.equal(route.lattice, 23.5);
    assert.deepEqual([route.path[0], route.path.at(-1)], [[50, 50], [150, 250]]);

    // A start point and an end point of one node are the route's points, both - a place to pass through beside the
    // start, say - and its heading is the start's. One point is the route's point.
    const planeTopo = planTopo(plane);
    const planeDesign = createDesign(plane, designArgs());
    assert.deepEqual(searchTopo(planeTopo, planeDesign, [50, 50], [55, 48], 1, 1), {
        'path': [[50, 50], [55, 48]], 'existing': [false, false], 'headings': [null, null], 'lattice': 23.5, 'heading': 16
    });
    assert.deepEqual(searchTopo(planeTopo, planeDesign, [50, 50], [55, 48], 1, 1, 4), {
        'path': [[50, 50], [55, 48]], 'existing': [false, false], 'headings': [4, 4], 'lattice': 23.5, 'heading': 4
    });
    assert.deepEqual(searchTopo(planeTopo, planeDesign, [50, 50], [50, 50], 1, 1), {
        'path': [[50, 50]], 'existing': [false], 'headings': [null], 'lattice': 23.5, 'heading': 16
    });

    // A start heading (a previous leg's), and stricter grades
    route = search(plane, designArgs(), [50, 50], [150, 250], 1, 1, 4, 0.01, 0.005);
    assert.deepEqual(route, expected['route-plane-heading']);
    assert.notDeepEqual(route.path, expected['route-plane'].path);

    // The grade and side slope weights
    route = search(plane, designArgs({'grade': 8}), [50, 50], [250, 250], 3, 0.25, null, 0, 0.03);
    assert.deepEqual(route, expected['route-plane-weights']);
});


test('routeSearch, a large site and a lattice searched again', () => {
    // A 2,000 foot plane (86 x 86 nodes) - the route is 63 diagonal moves and 9 moves between the diagonal and east
    const plan = planePlan({'size': 201, 'spacing': 10, 'rise': 0.02});
    plan.end = {'x': 1900, 'y': 1700};
    const design = createDesign(plan, designArgs());
    const routeNodes = routeLattice(planTopo(plan), design, 1);
    assert.deepEqual([routeNodes.lattice, routeNodes.nX, routeNodes.nY, routeNodes.moveCosts.length], [23.5, 86, 86, 16]);
    const route = routeSearch(routeNodes, design, [10, 10], [1900, 1700], 1);
    assert.equal(route.path.length, 73);
    assert.deepEqual(route.path.slice(0, 3), [[10, 10], [47, 23.5], [94, 47]]);
    assert.deepEqual(route.path.slice(-3), [[1856.5, 1645], [1880, 1668.5], [1900, 1700]]);
    assert.deepEqual([route.lattice, route.heading], [23.5, 2]);

    // The lattice doesn't change when it's searched - another search of it is the same route, and a leg from the
    assert.deepEqual(routeSearch(routeNodes, design, [10, 10], [1900, 1700], 1), route);
    // route's end starts with its heading (northeast) - it turns north a step at a time, where a leg without a
    // heading starts north
    const leg = routeSearch(routeNodes, design, [1900, 1700], [1900, 1900], 1, route.heading);
    assert.deepEqual(leg.path.slice(0, 2), [[1900, 1700], [1927, 1739]]);
    assert.deepEqual(leg.path.at(-1), [1900, 1900]);
    assert.deepEqual(routeSearch(routeNodes, design, [1900, 1700], [1900, 1900], 1).path.slice(0, 2), [[1900, 1700], [1903.5, 1715.5]]);

    // The points' headings are the start heading (none), and each move's - northeast, but for the moves between it and
    // east (the headings are the 16 move directions' indexes, counterclockwise from east)
    assert.deepEqual([halfCircleMoves, route.headings.length, route.headings[0]], [8, 73, null]);
    assert.deepEqual([...new Set(route.headings.slice(1))].sort(), [1, 2]);
    assert.deepEqual([leg.headings[0], leg.headings[1]], [2, 3]);

    // A route to a point with an end heading - a route east ends heading east, and a route that ends heading west goes
    // around to its end, a direction a move: it's longer, and its last move is west
    const east = routeSearch(routeNodes, design, [470, 940], [940, 940], 1, null, 0.03, 0, 0);
    assert.deepEqual(east.path, routeSearch(routeNodes, design, [470, 940], [940, 940], 1).path);
    assert.deepEqual([east.path.length, east.heading], [21, 0]);
    const west = routeSearch(routeNodes, design, [470, 940], [940, 940], 1, null, 0.03, 0, 8);
    assert.deepEqual(west.headings, [null, ...new Array(9).fill(15), 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual([west.heading, west.path.at(-2), west.path.at(-1)], [8, [963.5, 940], [940, 940]]);
    const pathLength = ({path}) => polylineStations(path.map((point) => point[0]), path.map((point) => point[1])).at(-1);
    assert.deepEqual([pathLength(east), Math.round(pathLength(west))], [470, 867]);
});


test('routeSearch, streams, rock, and an exclusion area', () => {
    // The route crosses the site's east-west stream (at y 150) in one move, and it crosses it straight - its road doesn't
    // run in the stream's channel. The Python planning tools' route ended a move 0.9 meters from the stream (at 180,150),
    // and crossed it from there. It's the same route otherwise, and they cross the streams as many times.
    const route = search(hillPlan(), designArgs(), [20, 20], [180, 185], 1, 1);
    const pythonRoute = expected['route-hill'];
    assert.deepEqual(route.path.slice(0, 22), pythonRoute.path.slice(0, 22));
    assert.deepEqual(route.path.slice(22), [[172.5, 142.5], [180, 157.5], [180, 165], [180, 172.5], [180, 180], [180, 185]]);
    assert.deepEqual(pythonRoute.path.slice(21, 24), [[172.5, 135], [180, 150], [180, 157.5]]);
    assert.deepEqual([route.lattice, route.heading], [pythonRoute.lattice, pythonRoute.heading]);
    assert.deepEqual([streamCrossings(route.path), streamCrossings(pythonRoute.path)], [2, 2]);

    // The route is around the exclusion area
    assert.ok(route.path.every(([pointX, pointY]) => [pointX > 70, pointX < 90, pointY > 30, pointY < 60].includes(false)));

    // The other way, with a wider road
    assert.deepEqual(search(hillPlan(), designArgs({'width': 6}), [180, 185], [20, 20], 1, 1), expected['route-hill-west']);
});


// Count a path's crossings of the hill plan's streams
function streamCrossings(path) {
    let count = 0;
    for (const {points} of hillPlan().topography.features.filter(({type}) => type === 'stream')) {
        for (let ix = 1; ix < path.length; ix++) {
            for (let ixPoint = 1; ixPoint < points.length; ixPoint++) {
                const [[x1, y1], [x2, y2]] = [path[ix - 1], path[ix]];
                const [point1, point2] = [points[ixPoint - 1], points[ixPoint]];
                if (segmentIntersect(x1, y1, x2, y2, point1.x, point1.y, point2.x, point2.y) !== null) {
                    count += 1;
                }
            }
        }
    }
    return count;
}


test('routeSearch, a stream\'s channel', () => {
    // A flat site, with a creek 3 feet north of the line between the road's points (its road is 14 feet wide)
    const creek = {'type': 'stream', 'name': 'Creek', 'points': [{'x': 0, 'y': 97}, {'x': 400, 'y': 97}]};
    const plan = planePlan({'size': 41, 'rise': 0});
    const design = createDesign(plan, designArgs());
    const lattice = (features, isRoads = false) => {
        plan.topography.features = features;
        const topo = planTopo(plan);
        return routeLattice(topo, design, 1, isRoads ? lineIndex(topo.features, 'road', 100) : null);
    };
    const row = (pointY, x1, x2) => Array.from({'length': Math.round((x2 - x1) / 23.5) + 1}, (unused, ix) => [x1 + ix * 23.5, pointY]);
    assert.deepEqual(routeSearch(lattice([]), design, [47, 94], [329, 94], 1).path, row(94, 47, 329));

    // A move along the creek, within the road's half-width of it, runs in its channel - a move across it doesn't (it
    // has a culvert)
    const routeNodes = lattice([creek]);
    const node = 4 * routeNodes.nX + 3;
    assert.deepEqual([design.halfWidth, routeNodes.lattice, routeNodes.nX], [7, 23.5, 18]);
    assert.deepEqual([routeNodes.moveChannels[0][node], routeNodes.moveCulverts[0][node]], [1, 0]);
    assert.deepEqual([routeNodes.moveChannels[4][node], routeNodes.moveCulverts[4][node]], [0, 1]);

    // The road keeps out of the creek's channel - it leaves its start point, and comes to its end point, in it (a road's
    // point may be on a stream)
    assert.deepEqual(routeSearch(routeNodes, design, [47, 94], [329, 94], 1).path, [[47, 94], ...row(70.5, 94, 282), [329, 94]]);

    // An existing road along the creek is as it's built - the route follows it
    const road = {'type': 'road', 'name': 'Creek Rd', 'points': [{'x': 0, 'y': 94}, {'x': 400, 'y': 94}]};
    const roadNodes = lattice([creek, road], true);
    assert.deepEqual([roadNodes.moveRoads[0][node], roadNodes.moveChannels[0][node]], [1, 0]);
    assert.deepEqual(routeSearch(roadNodes, design, [47, 94], [329, 94], 1).path, row(94, 47, 329));
});


test('routeNode', () => {
    // A lot with a slot in it that's narrower than the lattice
    const plan = planePlan({'rise': 0.02, 'size': 41});
    const lot = [[100, 90], [150, 90], [150, 120], [154, 120], [154, 90], [200, 90], [200, 200], [100, 200]];
    plan.topography.features = [{'type': 'exclusion', 'points': lot.map(([pointX, pointY]) => ({'x': pointX, 'y': pointY}))}];
    const design = createDesign(plan, designArgs());
    const routeNodes = routeLattice(planTopo(plan), design, 1);
    const {lattice, nX, nY, blocked} = routeNodes;
    assert.deepEqual([lattice, nX, nY], [23.5, 18, 18]);
    const node = (point) => {
        const pointNode = routeNode(routeNodes, point);
        return [pointNode % nX, Math.floor(pointNode / nX), blocked[pointNode]];
    };

    // A point's node is its nearest - within the lattice
    assert.deepEqual([[60, 60], [0, 0], [400, 400], [-50, 500]].map(node), [[3, 3, 0], [0, 0, 0], [17, 17, 0], [0, 17, 0]]);

    // A point beside the lot, whose nearest node is within it - its node is the nearest of its cell's nodes that isn't.
    // The route starts at the point.
    assert.deepEqual(node([150, 86]), [6, 3, 0]);
    assert.deepEqual(routeSearch(routeNodes, design, [150, 86], [300, 300], 1).path.slice(0, 3), [[150, 86], [164.5, 70.5], [211.5, 94]]);
    assert.deepEqual(routeSearch(routeNodes, design, [300, 300], [150, 86], 1).path.at(-1), [150, 86]);

    // A point within the lot, and a point in its slot (its cell's nodes are within the lot) - there's no route
    assert.deepEqual([[150, 96], [141, 94], [152, 105]].map(node), [[6, 4, 1], [6, 4, 1], [6, 4, 1]]);
    assert.equal(routeSearch(routeNodes, design, [150, 96], [300, 300], 1), null);
    assert.equal(routeSearch(routeNodes, design, [152, 105], [300, 300], 1), null);
});


test('routeSearch, no route', () => {
    // An exclusion area across the site
    assert.equal(expected['route-blocked'].error, 'error: no route found (blocked by exclusion areas or the topography boundary?)');
    assert.equal(search(blockedPlan(), designArgs(), [20, 20], [180, 180], 1, 1), null);
});
