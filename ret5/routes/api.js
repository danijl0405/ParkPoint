const express = require('express');
const {
  SESSION_COOKIE,
  clearCurrentParking,
  getParkingState,
  getSession,
  loginUser,
  registerUser,
  removeSession,
  setCurrentParking,
  syncParkingState
} = require('../lib/data-store');

const router = express.Router();

function sendError(res, status, message) {
  res.status(status).json({ ok: false, message });
}

function requireAuth(req, res, next) {
  const activeSession = getSession(req.cookies[SESSION_COOKIE]);

  if (!activeSession) {
    return sendError(res, 401, 'Necesitas iniciar sesion para acceder a esta funcion.');
  }

  req.user = activeSession.user;
  next();
}

router.post('/auth/register', function (req, res) {
  try {
    const user = registerUser(req.body.username, req.body.password);
    const loginResult = loginUser(req.body.username, req.body.password);

    res.cookie(SESSION_COOKIE, loginResult.token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 24 * 30
    });

    res.json({ ok: true, user });
  } catch (error) {
    sendError(res, 400, error.message);
  }
});

router.post('/auth/login', function (req, res) {
  try {
    const result = loginUser(req.body.username, req.body.password);

    res.cookie(SESSION_COOKIE, result.token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 24 * 30
    });

    res.json({ ok: true, user: result.user });
  } catch (error) {
    sendError(res, 401, error.message);
  }
});

router.post('/auth/logout', function (req, res) {
  removeSession(req.cookies[SESSION_COOKIE]);
  res.clearCookie(SESSION_COOKIE);
  res.json({ ok: true });
});

router.get('/auth/session', function (req, res) {
  const activeSession = getSession(req.cookies[SESSION_COOKIE]);

  if (!activeSession) {
    return res.json({ ok: true, authenticated: false });
  }

  res.json({
    ok: true,
    authenticated: true,
    user: activeSession.user
  });
});

router.get('/parking', requireAuth, function (req, res) {
  res.json({
    ok: true,
    state: getParkingState(req.user.id)
  });
});

router.post('/parking/sync', requireAuth, function (req, res) {
  const state = syncParkingState(req.user.id, req.body || {});
  res.json({ ok: true, state });
});

router.put('/parking/current', requireAuth, function (req, res) {
  const state = setCurrentParking(req.user.id, req.body);
  res.json({ ok: true, state });
});

router.delete('/parking/current', requireAuth, function (req, res) {
  const state = clearCurrentParking(req.user.id);
  res.json({ ok: true, state });
});

module.exports = router;
