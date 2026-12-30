// route.js - the road's horizontal alignment: the least-cost route search (which follows the plan's existing roads
// where that's cheaper than a new road), curve smoothing, and polyline utilities (a port of the Python planning
// tools', but for the existing roads, and a road's overlaps of itself)

import {
    crossSection, featureStreams, groundElevation, groundGradient, sectionCut, sectionFill, sectionSlopeWidth, sectionWall
} from './design.js';
import {featureIndexes, pointInPolygons, segmentIntersect} from '../model.js';
import {hypot, interp, linspace, pyRound} from './numeric.js';
import {nearestLine, segmentNearest} from './roads.js';


// The route search's 16 move directions ([dx, dy] lattice steps), in angle order
const moves = [
    [1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [-1, 2], [-1, 1], [-2, 1],
    [-1, 0], [-2, -1], [-1, -1], [-1, -2], [0, -1], [1, -2], [1, -1], [2, -1]
];


// The moves of a route's half circle - a route turns a direction a move, so it reverses its heading in no fewer
export const halfCircleMoves = moves.length / 2;


// The number of heading states of a route search node - the 16 move directions, and no heading (the start)
const headingCount = moves.length + 1;


// Create a route search's lattice - the lattice's nodes and the cost of each move from every node. A move's cost is
// its length's road and its earthwork on the ground's side slope, weighted by "slopeWeight". The lattice doesn't
// depend on a search's start and end points or its grade penalties, so a route's legs and its searches with stricter
// grades use one lattice.
//
// "roads" is the index of the plan's existing roads (roads.js), or null for an all-new road. A move along an existing
// road costs its length's upgrade - there's no earthwork, grade limit, or culvert, and the road turns as it does - so
// the route follows the existing roads where that's cheaper than a new road, and joins and leaves them where it's
// cheapest. The route is the same if the design rebuilds the existing roads - a rebuilt road is built where the road
// is, so the existing roads are the route's way still (its line, grade, and structures are designed of the route -
// engineer.js).
//
// A new road's surface doesn't overlie a stream, but where it crosses it - a move that comes within the road's half-width
// of a stream, and doesn't cross it, runs in the stream's channel (routeSearch doesn't take it). A move along an existing
// road doesn't - the road is built there, beside the stream (a map's stream line may be nearer the road's than the
// road's half-width).
//
// Returns the lattice object for the routeSearch function - the "lattice" spacing, its "nX" by "nY" nodes, and each
// move's arrays of its cost from every node ("moveCosts" - infinite where there's no move), the ground's grade along it
// ("moveGrades"), whether it's along an existing road ("moveRoads"), the number of streams it crosses ("moveCulverts"),
// and whether it runs in a stream's channel ("moveChannels").
export function routeLattice(topo, design, slopeWeight, roads = null) {
    // The lattice is as fine as the minimum radius' turns allow (a turn is 22.5 degrees a step) - a finer lattice finds
    // a cheaper road, on gentler ground
    const lattice = Math.max(topo.spacing * 0.75, design.minRadius * 0.47);
    const nX = Math.trunc(topo.width / lattice) + 1;
    const nY = Math.trunc(topo.height / lattice) + 1;
    const nodeCount = nX * nY;
    const exclusions = featureIndexes(topo, 'exclusion');
    const rocks = featureIndexes(topo, 'rock');
    const streams = featureStreams(topo);

    // The nodes' elevations, and the nodes within the exclusion areas
    const nodeZ = new Float64Array(nodeCount);
    const blocked = new Uint8Array(nodeCount);
    for (let row = 0; row < nY; row++) {
        for (let col = 0; col < nX; col++) {
            const node = row * nX + col;
            nodeZ[node] = groundElevation(topo, col * lattice, row * lattice);
            blocked[node] = pointInPolygons(col * lattice, row * lattice, exclusions) ? 1 : 0;
        }
    }

    // The nodes on the existing roads - those within the tolerance of a road's line. A move is along an existing road
    // if it's between two of them and it's on the road in between, too (so it isn't a move from one road to another, or
    // across a switchback).
    const roadTolerance = lattice * roadToleranceLattice;
    const roadNodes = new Uint8Array(nodeCount);
    for (const segment of roads?.segments ?? []) {
        const rowEnd = Math.min(nY - 1, Math.floor((Math.max(segment.y1, segment.y2) + roadTolerance) / lattice));
        const colEnd = Math.min(nX - 1, Math.floor((Math.max(segment.x1, segment.x2) + roadTolerance) / lattice));
        for (let row = Math.max(0, Math.ceil((Math.min(segment.y1, segment.y2) - roadTolerance) / lattice)); row <= rowEnd; row++) {
            for (let col = Math.max(0, Math.ceil((Math.min(segment.x1, segment.x2) - roadTolerance) / lattice)); col <= colEnd; col++) {
                if (segmentNearest(segment, col * lattice, row * lattice)[0] <= roadTolerance) {
                    roadNodes[row * nX + col] = 1;
                }
            }
        }
    }
    const isRoadMove = (x1, y1, x2, y2) => [0.25, 0.5, 0.75].every(
        (fraction) => nearestLine(roads, x1 + fraction * (x2 - x1), y1 + fraction * (y2 - y1), roadTolerance) !== null
    );

    // A move is at most two lattice steps, so only the nodes near a stream segment can cross it, or run in its channel
    const margin = 3 * lattice + design.halfWidth;
    const latticeFirst = (v1, v2) => Math.max(0, Math.floor((Math.min(v1, v2) - margin) / lattice));
    const latticeEnd = (v1, v2, count) => Math.min(count, Math.ceil((Math.max(v1, v2) + margin) / lattice) + 1);

    // Each move from every node
    const moveLengths = [];
    const moveCosts = [];
    const moveGrades = [];
    const moveRoads = [];
    const moveCulverts = [];
    const moveChannels = [];
    const section = new Float64Array(6);
    for (const [dx, dy] of moves) {
        const length = Math.sqrt(dx * dx + dy * dy) * lattice;
        const ux = dx * lattice / length;
        const uy = dy * lattice / length;
        const costs = new Float64Array(nodeCount).fill(Infinity);
        const grades = new Float64Array(nodeCount);
        const roadMoves = new Uint8Array(nodeCount);
        const culverts = new Uint8Array(nodeCount);
        const channels = new Uint8Array(nodeCount);
        for (let row = 0; row < nY; row++) {
            for (let col = 0; col < nX; col++) {
                // The move's end is within the topography, and neither it nor the node is within an exclusion area?
                const x1 = col * lattice;
                const y1 = row * lattice;
                const x2 = x1 + dx * lattice;
                const y2 = y1 + dy * lattice;
                const row2 = row + dy;
                const col2 = col + dx;
                const node = row * nX + col;
                const inside = x2 >= 0 && y2 >= 0 && x2 <= topo.width && y2 <= topo.height;
                const inLattice = row2 >= 0 && row2 < nY && col2 >= 0 && col2 < nX;
                if (!inside || !inLattice || blocked[node] || blocked[row2 * nX + col2]) {
                    continue;
                }

                // A move along an existing road is the road's upgrade
                if (roadNodes[node] && roadNodes[row2 * nX + col2] && isRoadMove(x1, y1, x2, y2)) {
                    roadMoves[node] = 1;
                    costs[node] = length * design.costExisting;
                    continue;
                }

                // Bench section earthwork at the ground line, with walls where the side slope is too steep
                const midX = (x1 + x2) * 0.5;
                const midY = (y1 + y2) * 0.5;
                const [gradientX, gradientY] = groundGradient(topo, midX, midY);
                const sideSlope = -uy * gradientX + ux * gradientY;
                crossSection(0, sideSlope, design.halfWidth, design.cutSlope, design.fillSlope, design.maxSlopeHeight, section);
                const cutCost = pointInPolygons(midX, midY, rocks) ? design.costRock : design.costCut;
                costs[node] = length * (design.costLength + slopeWeight * (
                    section[sectionCut] * cutCost + section[sectionFill] * design.costFill +
                    section[sectionSlopeWidth] * design.costArea + section[sectionWall] * design.costWall
                ));
                grades[node] = Math.abs(groundElevation(topo, x2, y2) - nodeZ[node]) / length;
            }
        }

        // The streams a new road's move crosses - each needs a culvert (an existing road has its own) - and the streams it
        // runs in the channel of: it's within the road's half-width of the stream, and it doesn't cross it
        for (const {points} of streams) {
            const crossing = new Set();
            const near = new Set();
            for (let ixPoint = 1; ixPoint < points.length; ixPoint++) {
                const point1 = points[ixPoint - 1];
                const point2 = points[ixPoint];
                const rowEnd = latticeEnd(point1.y, point2.y, nY);
                const colEnd = latticeEnd(point1.x, point2.x, nX);
                for (let row = latticeFirst(point1.y, point2.y); row < rowEnd; row++) {
                    for (let col = latticeFirst(point1.x, point2.x); col < colEnd; col++) {
                        const node = row * nX + col;
                        if (roadMoves[node]) {
                            continue;
                        }
                        const x1 = col * lattice;
                        const y1 = row * lattice;
                        const x2 = x1 + dx * lattice;
                        const y2 = y1 + dy * lattice;
                        if (segmentIntersect(x1, y1, x2, y2, point1.x, point1.y, point2.x, point2.y) !== null) {
                            culverts[node] += 1;
                            crossing.add(node);
                        } else if (segmentDistance(x1, y1, x2, y2, point1.x, point1.y, point2.x, point2.y) < design.halfWidth) {
                            near.add(node);
                        }
                    }
                }
            }
            for (const node of near) {
                if (!crossing.has(node)) {
                    channels[node] = 1;
                }
            }
        }
        moveLengths.push(length);
        moveCosts.push(costs);
        moveGrades.push(grades);
        moveRoads.push(roadMoves);
        moveCulverts.push(culverts);
        moveChannels.push(channels);
    }
    return {lattice, nX, nY, moveLengths, moveCosts, moveGrades, moveRoads, moveCulverts, moveChannels, blocked, exclusions};
}


// Search a route lattice (routeLattice) for the least-cost horizontal alignment from a start point to an end point
// ([x, y] arrays). The lattice's nodes have heading states, so the alignment's turns have a radius. A move's cost is
// the lattice's and its climb beyond the design grade, weighted by "gradeWeight" - the climb must be absorbed by
// earthwork (soft, up to "softBand" over the design grade, less "gradeMargin") or it makes the end unreachable (hard).
// A turning move is limited to the switchback grade, and a move that crosses a stream has a culvert - a turning move's,
// too. A new road's move doesn't run in a stream's channel, but from the start point or to the end point (a road's
// point may be on a stream). "startHeading" is the heading at the start (the previous leg's final heading), or null.
//
// The lattice's "barrier", if it has one, is its nodes that the route doesn't go through (corridorBarrier).
//
// "endHeading" is the heading at the end, or null for any - the route's last move is in its direction (the route joins
// another route's path at one of its points, with the path's heading there).
//
// Returns the route's "path" (an array of [x, y] points), its points' "existing" flags (the move to the point is along
// an existing road) and "headings" (the heading of the move to the point - the start's is the start heading), the
// "lattice" spacing, and the final "heading" - or null if there's no route.
export function routeSearch(
    routeNodes, design, start, end, gradeWeight, startHeading = null, softBand = 0.03, gradeMargin = 0, endHeading = null
) {
    const {lattice, nX, nY, moveLengths, moveCosts, moveGrades, moveRoads, moveCulverts, moveChannels, barrier = null} = routeNodes;
    const {costLength, costCulvert} = design;
    const moveCount = moves.length;
    const nodeCount = nX * nY;

    // The cost of a move's climb beyond a grade limit
    const gradeLimit = design.grade - gradeMargin;
    const turnLimit = design.switchbackGrade - gradeMargin;
    const excessCost = (groundGrade, limitGrade, length) => {
        const excess = Math.max(0, groundGrade - limitGrade) * length;
        const soft = Math.min(excess, softBand * length);
        return gradeWeight * (soft * costLength * 15 + (excess - soft) * costLength * 300);
    };

    // The start and end points' nodes
    const startNode = routeNode(routeNodes, start);
    const endNode = routeNode(routeNodes, end);

    // Dijkstra over the (node, heading) states - equal-cost states are taken in state order (row, column, heading)
    const best = new Float64Array(nodeCount * headingCount).fill(Infinity);
    const parent = new Int32Array(nodeCount * headingCount).fill(-1);
    const heap = new StateHeap();
    const startState = startNode * headingCount + (startHeading ?? moveCount);
    const turnPenalty = costLength * lattice * 0.15;
    let finalState = null;
    best[startState] = 0;
    heap.push(0, startState);
    while (heap.count > 0) {
        heap.pop();
        const {cost, state} = heap;
        if (cost > best[state]) {
            continue;
        }
        const node = Math.floor(state / headingCount);
        const heading = state % headingCount;
        if (node === endNode && (endHeading === null || heading === endHeading)) {
            finalState = state;
            break;
        }

        // Straight ahead and one direction either side - or from the start, any direction. On an existing road (the
        // move to the node was along it), the next move along it is in any direction - the road turns as it does.
        const noHeading = heading === moveCount;
        const onRoad = !noHeading && moveRoads[heading][node - moves[heading][1] * nX - moves[heading][0]] === 1;
        const anyHeading = noHeading || onRoad;
        const nextCount = anyHeading ? moveCount : 3;
        for (let ixNext = 0; ixNext < nextCount; ixNext++) {
            const nextHeading = anyHeading ? ixNext : (heading + moveCount - 1 + ixNext) % moveCount;
            const turn = noHeading ? 0 : Math.min(
                (nextHeading - heading + moveCount) % moveCount, (heading - nextHeading + moveCount) % moveCount
            );
            const roadMove = moveRoads[nextHeading][node] === 1;
            if (turn > 1 && !roadMove) {
                continue;
            }
            const [dx, dy] = moves[nextHeading];
            const nextNode = node + dy * nX + dx;
            if (!roadMove && moveChannels[nextHeading][node] === 1 && node !== startNode && nextNode !== endNode) {
                continue;
            }
            let moveCost = moveCosts[nextHeading][node];
            if (moveCost === Infinity) {
                continue;
            }
            if (!roadMove) {
                // The climb beyond the design grade - or, for a turning move, the switchback grade
                const length = moveLengths[nextHeading];
                const groundGrade = moveGrades[nextHeading][node];
                if (turn === 0) {
                    moveCost += excessCost(groundGrade, gradeLimit, length);
                } else {
                    moveCost = moveCost + excessCost(groundGrade, turnLimit, length) + turnPenalty;
                }
                for (let culverts = moveCulverts[nextHeading][node]; culverts > 0; culverts--) {
                    moveCost += costCulvert;
                }
            }
            if (barrier !== null && barrier[nextNode] === 1) {
                continue;
            }
            const nextState = nextNode * headingCount + nextHeading;
            const nextCost = cost + moveCost;
            if (nextCost < best[nextState]) {
                best[nextState] = nextCost;
                parent[nextState] = state;
                heap.push(nextCost, nextState);
            }
        }
    }
    if (finalState === null) {
        return null;
    }

    // Trace the path - it starts and ends at the start and end points
    const path = [];
    const existing = [];
    const headings = [];
    for (let state = finalState; state !== -1; state = parent[state]) {
        const node = Math.floor(state / headingCount);
        const heading = state % headingCount;
        path.push([(node % nX) * lattice, Math.floor(node / nX) * lattice]);
        existing.push(parent[state] !== -1 && moveRoads[heading][Math.floor(parent[state] / headingCount)] === 1);
        headings.push(heading === moveCount ? null : heading);
    }
    path.reverse();
    existing.reverse();
    headings.reverse();

    // The start and end points of one node are the path's points, both - the end's heading is the start's
    if (path.length === 1 && (start[0] !== end[0] || start[1] !== end[1])) {
        path.push(path[0]);
        existing.push(false);
        headings.push(headings[0]);
    }
    path[0] = [start[0], start[1]];
    path[path.length - 1] = [end[0], end[1]];
    return {path, existing, headings, lattice, 'heading': finalState % headingCount};
}


// Get a point's node of a route's lattice (routeLattice) - the nearest node. A point beside an exclusion area isn't
// within it, though its nearest node may be: its node is then the nearest of its lattice cell's nodes that isn't
// within an area (if there's one - a point in a gap that's narrower than the lattice has no route).
export function routeNode({lattice, nX, nY, blocked, exclusions}, [pointX, pointY]) {
    const nodeAt = (col, row) => Math.min(nY - 1, Math.max(0, row)) * nX + Math.min(nX - 1, Math.max(0, col));
    let node = nodeAt(pyRound(pointX / lattice), pyRound(pointY / lattice));
    if (blocked[node] === 1 && !pointInPolygons(pointX, pointY, exclusions)) {
        const col = Math.floor(pointX / lattice);
        const row = Math.floor(pointY / lattice);
        let nodeDistance = Infinity;
        for (const cellNode of [nodeAt(col, row), nodeAt(col + 1, row), nodeAt(col, row + 1), nodeAt(col + 1, row + 1)]) {
            const distance = hypot((cellNode % nX) * lattice - pointX, Math.floor(cellNode / nX) * lattice - pointY);
            if (blocked[cellNode] === 0 && distance < nodeDistance) {
                node = cellNode;
                nodeDistance = distance;
            }
        }
    }
    return node;
}


// The distance from an existing road's line that the route search's nodes are on the road within, in lattice spacings
const roadToleranceLattice = 0.75;


// Create a route lattice's barrier (routeSearch) - its nodes within a distance ("halfWidth") of lines (each an object
// of its points' "x" and "y" coordinate arrays), but for the nodes within that distance of the open points ([x, y]
// arrays). Returns the barrier - a Uint8Array of the lattice's nodes, 1 for a node in the barrier.
export function corridorBarrier(routeNodes, lines, halfWidth, openPoints) {
    const {lattice, nX, nY} = routeNodes;
    const barrier = new Uint8Array(nX * nY);
    const nodesNear = (x1, y1, x2, y2, isNear) => {
        const colEnd = Math.min(nX - 1, Math.floor((Math.max(x1, x2) + halfWidth) / lattice));
        const rowEnd = Math.min(nY - 1, Math.floor((Math.max(y1, y2) + halfWidth) / lattice));
        const nodes = [];
        for (let row = Math.max(0, Math.ceil((Math.min(y1, y2) - halfWidth) / lattice)); row <= rowEnd; row++) {
            for (let col = Math.max(0, Math.ceil((Math.min(x1, x2) - halfWidth) / lattice)); col <= colEnd; col++) {
                if (isNear(col * lattice, row * lattice)) {
                    nodes.push(row * nX + col);
                }
            }
        }
        return nodes;
    };
    for (const {'x': xs, 'y': ys} of lines) {
        for (let ix = 1; ix < xs.length; ix++) {
            const segment = {'x1': xs[ix - 1], 'y1': ys[ix - 1], 'x2': xs[ix], 'y2': ys[ix]};
            for (const node of nodesNear(xs[ix - 1], ys[ix - 1], xs[ix], ys[ix], (nodeX, nodeY) => (
                segmentNearest(segment, nodeX, nodeY)[0] <= halfWidth
            ))) {
                barrier[node] = 1;
            }
        }
    }
    for (const [pointX, pointY] of openPoints) {
        for (const node of nodesNear(pointX, pointY, pointX, pointY, (nodeX, nodeY) => (
            Math.hypot(nodeX - pointX, nodeY - pointY) <= halfWidth
        ))) {
            barrier[node] = 0;
        }
    }
    return barrier;
}


// Follow the existing roads of a route search's path (an array of [x, y] points, and its points' "existing" flags) -
// the path's runs along existing roads are moved onto the roads' lines ("roads" is the existing roads' index, and
// "lattice" is the search's lattice spacing). A run's points are moved onto the road, and between two of them on one
// road's line, the road's points between them are the run's, too - so the run is the road's line, not the chords of
// its curves. Where the road's line between them isn't within the lattice spacing of the move between them, though, it
// isn't the road the move follows (it's a hairpin's other leg, say), and the run is the move. A run is an existing
// road where it's "minLength" long, at least, less the "transition" at each end where it joins a new road - the
// junction's curve is new road. Returns the path's "points" and its existing roads' "ranges" ([station, end station]
// arrays, along the points).
export function followRoads(path, existing, roads, lattice, minLength, transition) {
    const points = path.map(([pointX, pointY]) => [pointX, pointY]);
    const nearests = new Array(path.length).fill(null);
    const last = path.length - 1;
    const runs = [];
    for (let ix = 1; ix <= last; ix++) {
        if (existing[ix]) {
            // The run of moves along an existing road - from the point before the first to the last's point
            const ixStart = ix - 1;
            while (ix < last && existing[ix + 1]) {
                ix += 1;
            }
            const run = path.slice(ixStart, ix + 1);
            const runLength = polylineStations(run.map((point) => point[0]), run.map((point) => point[1])).at(-1);
            const trimStart = ixStart === 0 ? 0 : transition;
            const trimEnd = ix === last ? 0 : transition;
            if (runLength - trimStart - trimEnd >= minLength) {
                runs.push([ixStart, ix, trimStart, trimEnd]);

                // The run's points are the road's - but for the path's start and end points, and a point that isn't
                // within the lattice spacing of a road (a via point - it's a search's node's place in the path, and the
                // node is on the road)
                for (let ixPoint = Math.max(1, ixStart); ixPoint <= Math.min(last - 1, ix); ixPoint++) {
                    const nearest = nearestLine(roads, path[ixPoint][0], path[ixPoint][1], lattice);
                    if (nearest !== null) {
                        nearests[ixPoint] = nearest;
                        points[ixPoint] = [nearest.x, nearest.y];
                    }
                }
            }
        }
    }

    // The road's points between two of a run's points on its line - those strictly between their positions along it
    const linePoints = [points[0]];
    const pointIndexes = [0];
    for (let ix = 1; ix <= last; ix++) {
        const near1 = nearests[ix - 1];
        const near2 = nearests[ix];
        if (near1 !== null && near2 !== null && existing[ix] && near1.line === near2.line) {
            const first = Math.min(near1.position, near2.position);
            const end = Math.max(near1.position, near2.position);
            const between = roads.lines[near1.line].slice(Math.floor(first) + 1, Math.ceil(end));
            const move = {'x1': points[ix - 1][0], 'y1': points[ix - 1][1], 'x2': points[ix][0], 'y2': points[ix][1]};
            if (between.every((point) => segmentNearest(move, point.x, point.y)[0] <= lattice)) {
                linePoints.push(...(near1.position < near2.position ? between : between.reverse()).map((point) => [point.x, point.y]));
            }
        }
        pointIndexes.push(linePoints.length);
        linePoints.push(points[ix]);
    }
    const stations = polylineStations(linePoints.map((point) => point[0]), linePoints.map((point) => point[1]));
    return {
        'points': linePoints,
        'ranges': runs.map(([ixStart, ixEnd, trimStart, trimEnd]) => (
            [stations[pointIndexes[ixStart]] + trimStart, stations[pointIndexes[ixEnd]] - trimEnd]
        ))
    };
}


// Find the via points that a road turns back at - "xs", "ys", and "stations" are the road's alignment, "vias" is the via
// points ([x, y] arrays), and "reach" is the distance along the road, before and after a via point, that's compared: the
// road turns back where the straight line between its points that far before and after the via point is less than half
// their distance along the road (a road that only passes a via point gets on with its way). Returns the turn-back
// objects - the via point's index ("via") and its station on the road ("station").
export function viaTurnBacks(xs, ys, stations, vias, reach) {
    const turnBacks = [];
    vias.forEach(([viaX, viaY], via) => {
        // The via point's alignment point, and the points the reach before and after it
        let ixVia = 0;
        for (let ix = 1; ix < xs.length; ix++) {
            if (Math.hypot(xs[ix] - viaX, ys[ix] - viaY) < Math.hypot(xs[ixVia] - viaX, ys[ixVia] - viaY)) {
                ixVia = ix;
            }
        }
        let ixBefore = ixVia;
        while (ixBefore > 0 && stations[ixVia] - stations[ixBefore] < reach) {
            ixBefore -= 1;
        }
        let ixAfter = ixVia;
        while (ixAfter < xs.length - 1 && stations[ixAfter] - stations[ixVia] < reach) {
            ixAfter += 1;
        }
        const chord = Math.hypot(xs[ixAfter] - xs[ixBefore], ys[ixAfter] - ys[ixBefore]);
        if (chord < 0.5 * (stations[ixAfter] - stations[ixBefore])) {
            turnBacks.push({via, 'station': stations[ixVia]});
        }
    });
    return turnBacks;
}


// Find where a road overlaps itself - a road doesn't cross itself, or run along itself. "xs", "ys", and "stations" are the
// road's alignment, and "width" is the road's width: two parts of the road overlap where their center lines are within
// the width of each other (their beds share ground). The parts of a curve are that near each other, so two parts
// overlap only if they're more than "minGap" apart along the road - a half circle of the minimum radius (a road's
// curves are no tighter, so parts that far apart are a full turn's width apart, at least). Returns the alignment
// points' overlaps (an Int32Array - the last point of the last part that overlaps the part that begins at a point, or -1
// if none does), or null if the road doesn't overlap itself.
export function roadOverlaps(xs, ys, stations, width, minGap) {
    // The road's parts are its alignment's segments - each is in its first point's cell, and the first points of two
    // segments that are within the width of each other are within a cell's size
    let maxLength = 0;
    for (let ix = 1; ix < xs.length; ix++) {
        maxLength = Math.max(maxLength, stations[ix] - stations[ix - 1]);
    }
    const cellSize = width + 2 * maxLength;
    const cells = new Map();
    let overlaps = null;
    for (let ix = 0; ix < xs.length - 1; ix++) {
        const row = Math.floor(ys[ix] / cellSize);
        const col = Math.floor(xs[ix] / cellSize);
        for (let cellRow = row - 1; cellRow <= row + 1; cellRow++) {
            for (let cellCol = col - 1; cellCol <= col + 1; cellCol++) {
                for (const ixOther of cells.get(`${cellRow},${cellCol}`) ?? []) {
                    if (stations[ix] - stations[ixOther + 1] > minGap && segmentDistance(
                        xs[ix], ys[ix], xs[ix + 1], ys[ix + 1], xs[ixOther], ys[ixOther], xs[ixOther + 1], ys[ixOther + 1]
                    ) < width) {
                        overlaps ??= new Int32Array(xs.length).fill(-1);
                        overlaps[ixOther] = ix + 1;
                    }
                }
            }
        }
        const key = `${row},${col}`;
        if (!cells.has(key)) {
            cells.set(key, []);
        }
        cells.get(key).push(ix);
    }
    return overlaps;
}


// Get the distance between two segments - zero if they cross
function segmentDistance(x1, y1, x2, y2, x3, y3, x4, y4) {
    if (segmentIntersect(x1, y1, x2, y2, x3, y3, x4, y4) !== null) {
        return 0;
    }
    const first = {x1, y1, x2, y2};
    const second = {'x1': x3, 'y1': y3, 'x2': x4, 'y2': y4};
    return Math.min(
        segmentNearest(second, x1, y1)[0], segmentNearest(second, x2, y2)[0], segmentNearest(first, x3, y3)[0],
        segmentNearest(first, x4, y4)[0]
    );
}


// A binary min-heap of route search states, by cost and then by state - the items are in typed arrays, which grow as
// they fill
export class StateHeap {
    constructor(capacity = 1024) {
        this.costs = new Float64Array(capacity);
        this.states = new Int32Array(capacity);
        this.count = 0;

        // The item that pop removed
        this.cost = 0;
        this.state = 0;
    }

    push(cost, state) {
        if (this.count === this.costs.length) {
            const costs = new Float64Array(this.count * 2);
            const states = new Int32Array(this.count * 2);
            costs.set(this.costs);
            states.set(this.states);
            this.costs = costs;
            this.states = states;
        }

        // Sift the new item up from the end
        const {costs, states} = this;
        let ix = this.count;
        this.count += 1;
        while (ix > 0) {
            const ixParent = (ix - 1) >> 1;
            if (costs[ixParent] < cost || (costs[ixParent] === cost && states[ixParent] < state)) {
                break;
            }
            costs[ix] = costs[ixParent];
            states[ix] = states[ixParent];
            ix = ixParent;
        }
        costs[ix] = cost;
        states[ix] = state;
    }

    // Remove the first item - it's the heap's "cost" and "state"
    pop() {
        // Sift the last item down from the top
        const {costs, states} = this;
        [this.cost] = costs;
        [this.state] = states;
        this.count -= 1;
        const {count} = this;
        const cost = costs[count];
        const state = states[count];
        let ix = 0;
        for (;;) {
            let ixChild = 2 * ix + 1;
            if (ixChild >= count) {
                break;
            }
            const ixRight = ixChild + 1;
            if (ixRight < count &&
                (costs[ixRight] < costs[ixChild] || (costs[ixRight] === costs[ixChild] && states[ixRight] < states[ixChild]))) {
                ixChild = ixRight;
            }
            if (!(costs[ixChild] < cost || (costs[ixChild] === cost && states[ixChild] < state))) {
                break;
            }
            costs[ix] = costs[ixChild];
            states[ix] = states[ixChild];
            ix = ixChild;
        }
        costs[ix] = cost;
        states[ix] = state;
    }
}


// Get the stations (cumulative lengths) of a polyline's points
export function polylineStations(xs, ys) {
    const stations = new Float64Array(xs.length);
    for (let ix = 1; ix < xs.length; ix++) {
        stations[ix] = stations[ix - 1] + hypot(xs[ix] - xs[ix - 1], ys[ix] - ys[ix - 1]);
    }
    return stations;
}


// Resample a polyline (arrays of x and y coordinates) at an even interval - returns its "x" and "y" coordinate arrays
// and their "stations"
export function resamplePolyline(pointsX, pointsY, interval) {
    const pointStations = polylineStations(pointsX, pointsY);
    const length = pointStations[pointStations.length - 1];
    const stations = linspace(length, Math.max(2, Math.ceil(length / interval) + 1));
    return {
        'x': stations.map((stationValue) => interp(stationValue, pointStations, pointsX)),
        'y': stations.map((stationValue) => interp(stationValue, pointStations, pointsY)),
        stations
    };
}


// Compute the circumradius at each polyline point (infinite at the ends and on straight runs)
export function turnRadius(xs, ys) {
    const radius = new Float64Array(xs.length).fill(Infinity);
    for (let ix = 1; ix < xs.length - 1; ix++) {
        const ax = xs[ix - 1];
        const ay = ys[ix - 1];
        const bx = xs[ix];
        const by = ys[ix];
        const cx = xs[ix + 1];
        const cy = ys[ix + 1];
        const cross = Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
        if (cross > 1e-9) {
            radius[ix] = hypot(bx - ax, by - ay) * hypot(cx - bx, cy - by) * hypot(cx - ax, cy - ay) / (2 * cross);
        }
    }
    return radius;
}


// The passes of a polyline's smoothing. The route search's turns are a lattice step at a time, which the "turnPasses"
// smooth - every point of the polyline. A new road joins an existing road at any angle, though, and a sharp junction's
// curve takes many more passes to widen to the minimum radius at a fine station interval (the passes a corner needs
// grow with its angle, and as the interval shrinks). So after the turn passes, up to "smoothPasses" in all smooth only
// the points near the curves that are still too tight - the rest of the polyline stays where the route search found
// it. A junction sharper than about 130 degrees isn't smoothed to the minimum radius - it needs a switchback.
const turnPasses = 400;
const smoothPasses = 5000;


// Resample a polyline (an array of [x, y] points) and smooth it (keeping the endpoints) until its curves meet the
// minimum radius. The polyline's existing roads (the "ranges" of its stations - [station, end station] arrays) are
// kept as they are - an existing road's curves are its own. Where a new road meets an existing road's end at a
// corner, the corner is the junction's curve: the existing road's end is smoothed with the new road, and it's new
// road (up to four of the minimum radius of it). If the existing roads are rebuilt ("rebuild"), they're new road -
// their curves are smoothed to the minimum radius, too, but only near the curves that are too tight, so the road stays
// on the existing roads' lines elsewhere. Returns the smoothed polyline's "x" and "y" coordinate arrays, the existing
// roads' "ranges" of the smoothed polyline's stations, and the polyline as it's resampled, before it's smoothed
// ("resampled" - resamplePolyline's): each smoothed point is one of its points, smoothed.
export function smoothCurves(points, interval, minRadius, ranges = [], rebuild = false) {
    const resampled = resamplePolyline(points.map((point) => point[0]), points.map((point) => point[1]), interval);
    let {'x': xs, 'y': ys} = resampled;

    // The existing roads' points - a range's first and last points, and the points between them. An upgraded road's
    // points are fixed, and a rebuilt road's are held (they're smoothed only near a curve that's too tight).
    const fixed = new Uint8Array(xs.length);
    const held = new Uint8Array(xs.length);
    const roadRanges = [];
    for (const [start, end] of ranges) {
        const ixStart = resampled.stations.findIndex((stationValue) => stationValue >= start - 1e-6);
        const ixEnd = resampled.stations.findLastIndex((stationValue) => stationValue <= end + 1e-6);
        if (ixStart !== -1 && ixStart < ixEnd) {
            (rebuild ? held : fixed).fill(1, ixStart, ixEnd + 1);
            roadRanges.push({'ends': [ixStart, ixEnd], 'junctions': [0, 0]});
        }
    }
    const junctionLimit = Math.ceil(4 * minRadius / interval);

    // The turn passes smooth every point but a rebuilt road's
    const turnSmoothed = held.map((isHeld) => 1 - isHeld);

    for (let ixSmooth = 0; ixSmooth < smoothPasses; ixSmooth++) {
        const radius = turnRadius(xs, ys);

        // An upgraded road's end at a corner with the new road is the junction's curve (a rebuilt road is new road)
        for (const {ends, junctions} of rebuild ? [] : roadRanges) {
            for (const [end, step] of [[0, 1], [1, -1]]) {
                const ix = ends[end];
                if (ends[0] <= ends[1] && ix >= 2 && ix < radius.length - 2 && junctions[end] < junctionLimit &&
                    radius[ix] < minRadius * 1.1) {
                    fixed[ix] = 0;
                    ends[end] += step;
                    junctions[end] += 1;
                }
            }
        }

        let radiusMin = Infinity;
        for (let ix = 2; ix < radius.length - 2; ix++) {
            if (!fixed[ix]) {
                radiusMin = Math.min(radiusMin, radius[ix]);
            }
        }
        if (radiusMin >= minRadius * 1.1) {
            break;
        }

        // After the turn passes (and for a rebuilt road's points, always), only the points near a curve that's still too
        // tight are smoothed
        const smoothed = ixSmooth < turnPasses ? turnSmoothed.slice() : new Uint8Array(xs.length);
        if (ixSmooth >= turnPasses || rebuild) {
            for (let ix = 2; ix < radius.length - 2; ix++) {
                if (!fixed[ix] && radius[ix] < minRadius * 1.1) {
                    smoothed.fill(1, Math.max(0, ix - junctionLimit), ix + junctionLimit + 1);
                }
            }
        }
        const smooth = (values) => values.map((value, ix) => (
            ix === 0 || ix === values.length - 1 || fixed[ix] || !smoothed[ix] ? value :
                (values[ix - 1] + 2 * value + values[ix + 1]) * 0.25
        ));
        xs = smooth(xs);
        ys = smooth(ys);
    }
    const stations = polylineStations(xs, ys);
    return {
        'x': xs,
        'y': ys,
        'ranges': roadRanges.filter(({ends}) => ends[0] < ends[1]).map(({ends}) => [stations[ends[0]], stations[ends[1]]]),
        resampled
    };
}
