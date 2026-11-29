import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { onboardingData } from '../src/onboarding-fixtures.js';
import { createMockApp } from '../src/server.js';
import { getAgent, resetData } from './helpers.js';

const api = getAgent();
const credentialApi = getAgent(createMockApp({ fixtureCredentials: true }));
const list = '/v1/accounts/700/locations';
const east = '/v1/locations/701';
const west = '/v1/locations/702';
const voice = '/VoiceOfMerchantState';
const verified = { hasVoiceOfMerchant: true, hasBusinessAuthority: true };

describe('Merchant onboarding', () => {
    beforeEach(() => resetData(onboardingData()));

    it('discovers same-name branches by Place ID, even when the target comes second', async () => {
        const accounts = await api.get('/v1/accounts').expect(200);
        assert.equal(accounts.body.accounts[0].name, 'accounts/700');
        const fields = 'name,title,metadata.placeId,storefrontAddress.addressLines';
        const { body } = await api.get(list).query({ readMask: fields }).expect(200);
        assert.deepEqual(body.locations, [
            { name: 'locations/702', title: 'Example Bicycle Repair', metadata: { placeId: 'mock-place-west' },
                storefrontAddress: { addressLines: ['2 West Example Way'] } },
            { name: 'locations/701', title: 'Example Bicycle Repair', metadata: { placeId: 'mock-place-east' },
                storefrontAddress: { addressLines: ['1 East Example Way'] } }
        ]);
    });

    it('returns an open, verified location at the Google resource paths', async () => {
        const { body } = await api.get(east).query({ readMask: 'name,metadata,openInfo,websiteUri' }).expect(200);
        assert.deepEqual(body, { name: 'locations/701', metadata: { placeId: 'mock-place-east' },
            openInfo: { status: 'OPEN' }, websiteUri: 'https://east.bicycle.example' });
        assert.deepEqual((await api.get(east + voice).expect(200)).body, verified);
    });

    it('retains the maskless response and the snake-case alias for existing callers', async () => {
        assert.equal((await api.get(east).expect(200)).body.name, 'accounts/700/locations/701');
        assert.equal((await api.get(east).query({ readMask: '*' }).expect(200)).body.name, 'locations/701');
        const { body } = await api.get(east + '/voice_of_merchant_state').expect(200);
        assert.deepEqual(body, { ...verified, name: 'locations/701/voiceOfMerchantState' });
    });

    it('keeps a pending attempt scoped to its branch and updates voice after completion', async () => {
        resetData(onboardingData('pending'));
        const { body } = await api.get(east + voice).expect(200);
        assert.deepEqual(body, { hasVoiceOfMerchant: false, hasBusinessAuthority: false,
            verify: { hasPendingVerification: true } });
        assert.deepEqual((await api.get(west + voice).expect(200)).body, verified);
        await api.post(east + '/verifications/1:complete').send({ pin: '123456' }).expect(200);
        assert.deepEqual((await api.get(east + voice).expect(200)).body, verified);
    });

    it('reports a new or failed verification without a pending attempt', async () => {
        const data = onboardingData('pending');
        data.verifications.find(item => item.name.includes('/701/')).state = 'FAILED';
        resetData(data);
        const { body } = await api.get(east + voice).expect(200);
        assert.deepEqual(body, { hasVoiceOfMerchant: false, hasBusinessAuthority: false,
            verify: { hasPendingVerification: false } });
    });

    it('reports an independent opening status for a temporarily closed, verified shop', async () => {
        resetData(onboardingData('closed'));
        const { body } = await api.get(east).query({ readMask: 'openInfo.status' }).expect(200);
        assert.deepEqual(body, { openInfo: { status: 'CLOSED_TEMPORARILY' } });
        assert.deepEqual((await api.get(east + voice).expect(200)).body, verified);
    });

    it('lists only the other branch and returns 404 for the target when access is missing', async () => {
        resetData(onboardingData('wrong-branch'));
        const { body } = await api.get(list).query({ readMask: 'title,metadata' }).expect(200);
        assert.deepEqual(body.locations, [{ title: 'Example Bicycle Repair', metadata: { placeId: 'mock-place-west' } }]);
        await api.get(east).query({ readMask: 'name' }).expect(404);
        assert.equal((await api.get(east + voice).expect(404)).body.error.status, 'NOT_FOUND');
    });

    it('rejects a revoked bearer on protected routes without changing the location', async () => {
        for (const path of ['/v1/accounts', list, east, east + voice]) {
            const { body, headers } = await credentialApi.get(path).set('Authorization', 'Bearer mock-revoked-access').expect(401);
            assert.equal(body.error.status, 'UNAUTHENTICATED');
            assert.equal(headers['www-authenticate'], 'Bearer error="invalid_token"');
        }
        const active = await credentialApi.get(east + voice).set('Authorization', 'Bearer mock-active-access').expect(200);
        assert.deepEqual(active.body, verified);
    });

    it('refreshes the local active token and reports revocation as invalid_grant', async () => {
        const refresh = token => credentialApi.post('/token').send({ grant_type: 'refresh_token', refresh_token: token });
        const { body, headers } = await refresh('mock-active-refresh').expect(200);
        assert.equal(body.access_token, 'mock-active-access');
        assert.equal(headers['cache-control'], 'no-store');
        assert.deepEqual((await refresh('mock-revoked-refresh').expect(400)).body, { error: 'invalid_grant' });
        const unsupported = await credentialApi.post('/token').send({ grant_type: 'authorization_code' }).expect(400);
        assert.equal(unsupported.body.error, 'unsupported_grant_type');
    });

    it('exposes the credential exchange only when the onboarding mode was selected', async () => {
        await api.post('/token').send({ grant_type: 'refresh_token', refresh_token: 'mock-active-refresh' }).expect(404);
        await api.get('/v1/accounts').expect(200);
        await credentialApi.get('/v1/accounts').expect(401);
        await credentialApi.get('/v1/accounts').set('Authorization', 'Bearer unknown-fixture').expect(401);
        await credentialApi.get('/v1/accounts').set('Authorization', 'Bearer mock-active-access').expect(200);
    });

    it('refuses to enable fixture credentials in a production environment', () => {
        const original = process.env.NODE_ENV;
        try {
            process.env.NODE_ENV = 'production';
            assert.throws(() => createMockApp({ fixtureCredentials: true }), /disabled in production/);
            assert.doesNotThrow(() => createMockApp());
        } finally {
            if (original === undefined) delete process.env.NODE_ENV;
            else process.env.NODE_ENV = original;
        }
    });

    it('accepts a local browser and rejects non-local hosts and origins in credential mode', async () => {
        const accounts = () => credentialApi.get('/v1/accounts').set('Authorization', 'Bearer mock-active-access');
        await accounts().set('Host', '127.0.0.1:8080').set('Origin', 'http://localhost:3000').expect(200);
        await accounts().set('Host', 'other.example').expect(403);
        await accounts().set('Origin', 'https://other.example').expect(403);
        await accounts().set('Origin', 'null').expect(403);
        await accounts().set('Sec-Fetch-Site', 'cross-site').expect(403);
    });

    it('rejects unknown scenario names and seeds fresh copies on each run', () => {
        assert.throws(() => onboardingData('clsoed'), /Unknown onboarding case/);
        onboardingData('closed');
        assert.deepEqual(onboardingData(), onboardingData('verified'));
        assert.ok(onboardingData().locations.every(item => item.openInfo.status === 'OPEN'));
    });
});
