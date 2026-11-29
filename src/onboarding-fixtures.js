import { readFileSync } from 'node:fs';

export function onboardingData(scenario = 'verified') {
    const cases = ['verified', 'pending', 'closed', 'wrong-branch'];
    if (!cases.includes(scenario)) {
        throw new Error(`Unknown onboarding case "${scenario}". Choose ${cases.join(', ')}.`);
    }
    const source = new URL('../fixtures/onboarding.json', import.meta.url);
    const { accounts, locations } = JSON.parse(readFileSync(source, 'utf8'));
    const east = locations.find(location => location.storeCode === 'EAST');
    if (scenario === 'closed') east.openInfo.status = 'CLOSED_TEMPORARILY';

    // The flat-file store also serves v4 endpoints and keeps account-qualified names.
    const managed = scenario === 'wrong-branch' ? locations.filter(location => location !== east) : locations;
    const stored = managed.map(location => ({ ...location, name: `${accounts[0].name}/${location.name}` }));
    const verifications = stored.map(location => ({
        name: `${location.name}/verifications/1`,
        method: 'EMAIL',
        state: scenario === 'pending' && location.storeCode === 'EAST' ? 'PENDING' : 'COMPLETED',
        createTime: '2025-01-01T00:00:00Z'
    }));

    return {
        accounts, locations: stored, verifications,
        reviews: [], categories: [], categoryAttributes: [], attributes: [], media: [], localPosts: [], notifications: []
    };
}
