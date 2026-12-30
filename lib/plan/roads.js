// roads.js - a plan's existing roads and streams - its line features, indexed to find the line nearest a point


// Create an index of line features' segments - "features" are the topography's features, "type" is the lines' feature
// type ("road" or "stream"), and "cellSize" is the size of the index's cells (about the distance of its searches). The
// index's "lines" are the lines' points, and a segment's "line" is its line's index, and its "index" is its first
// point's index of the line's points.
export function lineIndex(features, type, cellSize) {
    const segments = [];
    const cells = new Map();
    const lines = [];
    for (const feature of features) {
        if (feature.type === type) {
            const name = feature.name ?? null;
            const line = lines.length;
            lines.push(feature.points);
            for (let ix = 1; ix < feature.points.length; ix++) {
                const {'x': x1, 'y': y1} = feature.points[ix - 1];
                const {'x': x2, 'y': y2} = feature.points[ix];
                const segment = {name, x1, y1, x2, y2, line, 'index': ix - 1};
                segments.push(segment);
                const colEnd = Math.floor(Math.max(x1, x2) / cellSize);
                const rowEnd = Math.floor(Math.max(y1, y2) / cellSize);
                for (let row = Math.floor(Math.min(y1, y2) / cellSize); row <= rowEnd; row++) {
                    for (let col = Math.floor(Math.min(x1, x2) / cellSize); col <= colEnd; col++) {
                        const key = cellKey(col, row);
                        if (!cells.has(key)) {
                            cells.set(key, []);
                        }
                        cells.get(key).push(segment);
                    }
                }
            }
        }
    }
    return {segments, cells, cellSize, lines};
}


// An index cell's key
function cellKey(col, row) {
    return `${col},${row}`;
}


// Find the point of a segment nearest a point - returns the distance, the point's x and y coordinates, and its fraction
// of the segment's length from its first point
export function segmentNearest(segment, pointX, pointY) {
    const {x1, y1, x2, y2} = segment;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lengthSquared = dx * dx + dy * dy;
    const fraction = lengthSquared > 0 ? Math.max(0, Math.min(1, ((pointX - x1) * dx + (pointY - y1) * dy) / lengthSquared)) : 0;
    const nearX = x1 + fraction * dx;
    const nearY = y1 + fraction * dy;
    return [Math.hypot(pointX - nearX, pointY - nearY), nearX, nearY, fraction];
}


// Find the indexed line nearest a point, within a distance (the whole index, if it's null) - returns the line's
// "name" (or null), the "distance" to it, its nearest point's "x" and "y" coordinates, and the "line" (its index of the
// index's lines) and the nearest point's "position" along it (its segment's index, and its fraction of the segment) - or
// null if there is none
export function nearestLine(index, pointX, pointY, maxDistance = null) {
    let candidates = index.segments;
    if (maxDistance !== null) {
        candidates = [];
        const {cells, cellSize} = index;
        const colEnd = Math.floor((pointX + maxDistance) / cellSize);
        const rowEnd = Math.floor((pointY + maxDistance) / cellSize);
        for (let row = Math.floor((pointY - maxDistance) / cellSize); row <= rowEnd; row++) {
            for (let col = Math.floor((pointX - maxDistance) / cellSize); col <= colEnd; col++) {
                candidates.push(...cells.get(cellKey(col, row)) ?? []);
            }
        }
    }
    let nearest = null;
    for (const segment of candidates) {
        const [distance, nearX, nearY, fraction] = segmentNearest(segment, pointX, pointY);
        if ((maxDistance === null || distance <= maxDistance) && (nearest === null || distance < nearest.distance)) {
            nearest = {'name': segment.name, distance, 'x': nearX, 'y': nearY, 'line': segment.line, 'position': segment.index + fraction};
        }
    }
    return nearest;
}


// Describe the road and the stream nearest a point, for a report - "" if the features have neither
export function nearestText(features, units, pointX, pointY) {
    let text = '';
    for (const type of ['road', 'stream']) {
        const nearest = nearestLine(lineIndex(features, type, Infinity), pointX, pointY);
        if (nearest !== null) {
            text += `, nearest ${type} ${nearest.name !== null ? `"${nearest.name}" ` : ''}${Math.round(nearest.distance)} ${units} away`;
        }
    }
    return text;
}
