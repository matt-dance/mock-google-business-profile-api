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

export function rejectRevokedToken(req, res, next) {
    const bearer = /^Bearer\s+(\S+)$/i.exec(req.get('Authorization') || '');
    if (bearer?.[1] !== 'mock-revoked-access') return next();
    res.set('WWW-Authenticate', 'Bearer error="invalid_token"');
    return res.status(401).json({
        error: { code: 401, status: 'UNAUTHENTICATED', message: 'The mock access token has been revoked.' }
    });
}
