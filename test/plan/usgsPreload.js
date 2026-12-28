// usgsPreload.js - replace a process's fetch function with one of fake USGS services (node --import) - a site's elevation
// model, no streams or roads, and a topographic map image

import {plane, siteEast, siteNorth, testItem, testPages} from './terrainHelpers.js';
import {testFetch, testTiff} from './tiffHelpers.js';


// The services' JSON responses, and the elevation model's file (a 500 meter square, around the test site)
const item = testItem('CO_New_2020', 'x47y443', '2022-02-10');
const pages = testPages({'items': [item]});
const [west, north] = [siteEast - 250, siteNorth + 250];
const fetchFile = testFetch({
    [item.downloadURL]: testTiff({
        'width': 500, 'height': 500, 'tileWidth': 128, 'tileHeight': 128, 'east': west, north,
        'elevation': (col, row) => plane(west + col + 0.5, north - row - 0.5)
    })
});


globalThis.fetch = (url, options) => {
    if (url === item.downloadURL) {
        return fetchFile(url, options);
    } else if (url.startsWith('https://basemap.nationalmap.gov/')) {
        return Promise.resolve(new Response(Uint8Array.from([137, 80, 78, 71]), {'headers': {'Content-Type': 'image/png'}}));
    }
    return Promise.resolve(Response.json(pages(url)));
};
