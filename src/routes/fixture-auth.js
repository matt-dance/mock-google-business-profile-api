const loopbackPeers = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
const localOrigin = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

// Check the socket directly. Forwarding headers do not establish a local connection.
export function requireLocalFixtureClient(req, res, next) {
    const origin = req.get('Origin');
    if (!loopbackPeers.has(req.socket.remoteAddress) || !localHost.test(req.get('Host') || '') ||
        (origin && !localOrigin.test(origin)) || (!origin && req.get('Sec-Fetch-Site') === 'cross-site')) {
        return res.sendStatus(403);
    }
    next();
}

// Only the synthetic active refresh token can be exchanged here.
export function exchangeFixtureToken(req, res) {
    res.set('Cache-Control', 'no-store');
    if (req.body?.grant_type !== 'refresh_token') {
        return res.status(400).json({ error: 'unsupported_grant_type' });
    }
    if (req.body.refresh_token !== 'mock-active-refresh') {
        return res.status(400).json({ error: 'invalid_grant' });
    }
    return res.json({
        access_token: 'mock-active-access',
        token_type: 'Bearer',
        expires_in: 3600,
        scope: 'https://www.googleapis.com/auth/business.manage'
    });
}

export function requireFixtureToken(req, res, next) {
    const bearer = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '');
    if (bearer?.[1] === 'mock-active-access') return next();
    res.set('WWW-Authenticate', 'Bearer error="invalid_token"');
    res.set('Cache-Control', 'no-store');
    return res.status(401).json({
        error: { code: 401, status: 'UNAUTHENTICATED', message: 'An active fixture access token is required.' }
    });
}
