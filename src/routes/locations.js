import express from 'express';
import { readData, writeData } from '../data.js';

const router = express.Router();

function selectFields(value, paths) {
    if (Array.isArray(value)) return value.map(item => selectFields(item, paths));
    if (!value || typeof value !== 'object') return value;
    const fields = [];
    for (const [key, child] of Object.entries(value)) {
        if (paths.includes(key)) {
            fields.push([key, child]);
        } else {
            const nested = paths.filter(path => path.startsWith(key + '.')).map(path => path.slice(key.length + 1));
            if (nested.length) fields.push([key, selectFields(child, nested)]);
        }
    }
    return Object.fromEntries(fields);
}

// Real Business Information reads require a readMask and use locations/{id}.
// Keep the original account-qualified response for existing callers that omit it.
function locationForRead(location, readMask) {
    if (typeof readMask !== 'string' || !readMask.trim()) return location;
    const resource = { ...location, name: 'locations/' + location.name.split('/').pop() };
    const paths = readMask.split(',').map(path => path.trim());
    return paths.includes('*') ? resource : selectFields(resource, paths);
}

// GET /v1/accounts/:accountId/locations (List Locations)
router.get('/accounts/:accountId/locations', (req, res) => {
    const data = readData();
    const accountName = `accounts/${req.params.accountId}`;

    const locations = data.locations.filter(l => l.name.startsWith(`${accountName}/locations/`));

    res.json({ locations: locations.map(location => locationForRead(location, req.query.readMask)) });
});

// GET /v1/locations/:locationId (Get Location)
router.get('/locations/:locationId', (req, res) => {
    const data = readData();
    const locationId = req.params.locationId;
    const location = data.locations.find(l => l.name.endsWith(`/locations/${locationId}`));

    if (location) {
        res.json(locationForRead(location, req.query.readMask));
    } else {
        res.status(404).json({ error: { code: 404, message: "Location not found.", status: "NOT_FOUND" } });
    }
});

// PATCH /v1/locations/:locationId (Update Location)
router.patch('/locations/:locationId', (req, res) => {
    const data = readData();
    const locationId = req.params.locationId;
    const locationIndex = data.locations.findIndex(l => l.name.endsWith(`/locations/${locationId}`));

    if (locationIndex !== -1) {
        data.locations[locationIndex] = { ...data.locations[locationIndex], ...req.body };
        writeData(data);
        res.json(data.locations[locationIndex]);
    } else {
        res.status(404).json({ error: { code: 404, message: "Location not found." } });
    }
});

export default router;
