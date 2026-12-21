// tables.js - an option's cost breakdown and structures tables, for the report and the command line
//
// A table is an object with "fields", an array of [name, align], and "rows", arrays of cells - a cell is its text, or
// an object with a "strong" text member.

import {culvertDiameter, planCriteria, structureNames} from './model.js';
import {displayQuantity, fixed, station as formatStation, number, round, unitLabel} from './format.js';


// Create an option's cost breakdown table
export function costTable(units, analysis) {
    const {total} = analysis;
    const rows = [];
    for (const cost of analysis.costs) {
        if (cost.cost > 0) {
            const {type} = cost;
            rows.push([
                cost.name,
                type !== null ? `${number(displayQuantity(units, type, cost.quantity), 0)} ${unitLabel(units, type)}` : '',
                number(cost.cost / 1000, 1),
                `${fixed(100 * cost.cost / total, 1)}%`
            ]);
        }
    }
    rows.push([{'strong': 'Total'}, '', {'strong': number(total / 1000, 1)}, '']);
    return {'fields': [['Item', 'left'], ['Quantity', 'right'], ['Cost Score', 'right'], ['Share', 'right']], rows};
}


// Create a plan's option's structures table - a retaining wall's height is its side's, and an existing road is upgraded,
// or rebuilt, as the plan's design criteria have it
export function structuresTable(plan, option, analysis) {
    const {units} = plan;
    const existingVerb = planCriteria(plan).existingRoads === 'rebuild' ? 'Rebuild' : 'Upgrade';
    const {samples} = analysis;
    const lengthUnit = unitLabel(units, 'length');
    const rows = [];
    for (const structure of option.structures) {
        const {type} = structure;
        const stationValue = structure.station;
        const endStation = structure.endStation ?? null;
        let detail = '';
        let side = '';
        if (type === 'retainingWall') {
            side = structure.side ?? 'both';
            let maxHeight = 0;
            for (const sample of samples) {
                if (sample.station >= stationValue && sample.station <= endStation) {
                    maxHeight = Math.max(maxHeight, side !== 'right' ? sample.left.wall : 0, side !== 'left' ? sample.right.wall : 0);
                }
            }
            detail = `Maximum height ${fixed(maxHeight, 1)} ${lengthUnit}`;
        } else if (type === 'culvert') {
            detail = `Diameter ${round(culvertDiameter(units, structure), 2)} ${lengthUnit}`;
        } else if (type === 'bridge') {
            detail = `Span ${fixed(endStation - stationValue, 0)} ${lengthUnit}`;
        } else if (type === 'existingRoad') {
            detail = `${existingVerb} ${number(endStation - stationValue, 0)} ${lengthUnit}`;
        } else {
            side = 'right';
        }
        rows.push([
            structureNames[type],
            structure.name ?? '',
            formatStation(stationValue, units) + (endStation !== null ? ` to ${formatStation(endStation, units)}` : ''),
            structure.side ?? side,
            detail
        ]);
    }
    return {'fields': [['Type', 'left'], ['Name', 'left'], ['Station', 'left'], ['Side', 'left'], ['Detail', 'left']], rows};
}
