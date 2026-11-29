import express from 'express';
import { readData, writeData } from '../data.js';

const router = express.Router();

// POST /v1/locations/:locationId:verify
router.post(/^\/locations\/(.+):verify$/, (req, res) => {
    const data = readData();
    const locationId = req.params[0];
    const location = data.locations.find(l => l.name.endsWith(`/locations/${locationId}`));

    if (!location) {
        return res.status(404).json({ error: { code: 404, message: "Location not found.", status: "NOT_FOUND" } });
    }

    const verification = {
        name: `${location.name}/verifications/mock-verification`,
        method: req.body.method || "SMS",
        state: "PENDING",
        createTime: new Date().toISOString()
    };

    if (!data.verifications) data.verifications = [];
    data.verifications.push(verification);
    writeData(data);

    res.json({ verification });
});

// GET /v1/locations/:locationId/verifications
router.get('/locations/:locationId/verifications', (req, res) => {
    const data = readData();
    const locationId = req.params.locationId;

    const verifications = (data.verifications || []).filter(v =>
        v.name.includes(`/locations/${locationId}/verifications/`)
    );

    res.json({ verifications });
});

// POST /v1/locations/:locationId/verifications/:verificationId:complete
router.post(/^\/locations\/([^/]+)\/verifications\/(.+):complete$/, (req, res) => {
    const data = readData();
    const locationId = req.params[0];
    const verificationId = req.params[1];

    const resource = `locations/${locationId}/verifications/${verificationId}`;
    const index = (data.verifications || []).findIndex(v => v.name === resource || v.name.endsWith('/' + resource));

    if (index !== -1) {
        // Accept any PIN for mock purposes
        data.verifications[index].state = "COMPLETED";
        writeData(data);
        res.json({ verification: data.verifications[index] });
    } else {
        res.status(404).json({ error: { code: 404, message: "Verification not found.", status: "NOT_FOUND" } });
    }
});

// POST /v1/locations/:locationId:fetchVerificationOptions
router.post(/^\/locations\/(.+):fetchVerificationOptions$/, (req, res) => {
    res.json({
        options: [
            { verificationMethod: "SMS" },
            { verificationMethod: "PHONE_CALL" },
            { verificationMethod: "EMAIL", emailData: { domainName: "example.com", userName: "owner", isUserNameEditable: false } },
            { verificationMethod: "POSTCARD", addressData: { businessName: "Mock Business" } }
        ]
    });
});

// Verification and opening hours/status are independent. A closed, verified branch can still have voice.
router.get(['/locations/:locationId/VoiceOfMerchantState', '/locations/:locationId/voice_of_merchant_state'], (req, res) => {
    const data = readData();
    const resource = `locations/${req.params.locationId}`;
    const location = data.locations.find(item => item.name === resource || item.name.endsWith('/' + resource));
    if (!location) {
        return res.status(404).json({ error: { code: 404, status: 'NOT_FOUND', message: 'Location not found.' } });
    }

    const attempts = (data.verifications || []).filter(item =>
        item.name.startsWith(location.name + '/verifications/') || item.name.startsWith(resource + '/verifications/')
    );
    const verified = attempts.some(item => item.state === 'COMPLETED');
    const state = { hasVoiceOfMerchant: verified, hasBusinessAuthority: verified };
    if (!verified) state.verify = { hasPendingVerification: attempts.some(item => item.state === 'PENDING') };
    if (req.path.endsWith('/voice_of_merchant_state')) state.name = resource + '/voiceOfMerchantState';
    res.json(state);
});

export default router;
