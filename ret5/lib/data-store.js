const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_FILE = path.join(__dirname, '..', 'data', 'parkpoint-db.json');
const SESSION_COOKIE = 'parkpoint_session';

function ensureDatabase() {
  const directory = path.dirname(DATA_FILE);

  if (!fs.existsSync(directory)) {
    fs.mkdirSync(directory, { recursive: true });
  }

  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(
      DATA_FILE,
      JSON.stringify({ users: [], sessions: [], parkingByUser: {} }, null, 2),
      'utf8'
    );
  }
}

function readDatabase() {
  ensureDatabase();
  const raw = fs.readFileSync(DATA_FILE, 'utf8');
  return JSON.parse(raw);
}

function writeDatabase(database) {
  ensureDatabase();
  fs.writeFileSync(DATA_FILE, JSON.stringify(database, null, 2), 'utf8');
}

function createId(prefix) {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, passwordHash) {
  const [salt, storedHash] = passwordHash.split(':');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(storedHash, 'hex'));
}

function sanitizeUser(user) {
  return {
    id: user.id,
    username: user.username
  };
}

function getUserParkingState(database, userId) {
  if (!database.parkingByUser[userId]) {
    database.parkingByUser[userId] = {
      currentParking: null,
      history: []
    };
  }

  return database.parkingByUser[userId];
}

function registerUser(username, password) {
  const database = readDatabase();
  const normalizedUsername = String(username || '').trim().toLowerCase();

  if (!normalizedUsername || !password) {
    throw new Error('Debes indicar un nombre de usuario y una contraseña.');
  }

  const existingUser = database.users.find((user) => user.username === normalizedUsername);

  if (existingUser) {
    throw new Error('Ese nombre de usuario ya está en uso.');
  }

  const user = {
    id: createId('usr'),
    username: normalizedUsername,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString()
  };

  database.users.push(user);
  getUserParkingState(database, user.id);
  writeDatabase(database);

  return sanitizeUser(user);
}

function loginUser(username, password) {
  const database = readDatabase();
  const normalizedUsername = String(username || '').trim().toLowerCase();
  const user = database.users.find((item) => item.username === normalizedUsername);

  if (!user || !verifyPassword(password, user.passwordHash)) {
    throw new Error('Usuario o contraseña incorrectos.');
  }

  const token = createId('sess');

  database.sessions = database.sessions.filter((session) => session.userId !== user.id);
  database.sessions.push({
    token,
    userId: user.id,
    createdAt: new Date().toISOString()
  });
  writeDatabase(database);

  return {
    token,
    user: sanitizeUser(user)
  };
}

function getSession(token) {
  if (!token) {
    return null;
  }

  const database = readDatabase();
  const session = database.sessions.find((item) => item.token === token);

  if (!session) {
    return null;
  }

  const user = database.users.find((item) => item.id === session.userId);

  if (!user) {
    return null;
  }

  return {
    session,
    user: sanitizeUser(user)
  };
}

function removeSession(token) {
  if (!token) {
    return;
  }

  const database = readDatabase();
  const previousLength = database.sessions.length;
  database.sessions = database.sessions.filter((session) => session.token !== token);

  if (database.sessions.length !== previousLength) {
    writeDatabase(database);
  }
}

function normalizeParkingEntry(entry) {
  if (!entry) {
    return null;
  }

  return {
    id: entry.id || createId('pk'),
    latitude: Number(entry.latitude),
    longitude: Number(entry.longitude),
    timestamp: entry.timestamp || new Date().toISOString(),
    label: entry.label || 'Vehiculo aparcado'
  };
}

function dedupeHistory(history) {
  const seen = new Set();

  return history.filter((entry) => {
    const key = entry.id || `${entry.latitude}:${entry.longitude}:${entry.timestamp}`;

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  }).sort((first, second) => new Date(second.timestamp) - new Date(first.timestamp));
}

function getParkingState(userId) {
  const database = readDatabase();
  const parkingState = getUserParkingState(database, userId);
  writeDatabase(database);
  return parkingState;
}

function syncParkingState(userId, localState) {
  const database = readDatabase();
  const parkingState = getUserParkingState(database, userId);
  const localCurrent = normalizeParkingEntry(localState.currentParking);
  const remoteCurrent = normalizeParkingEntry(parkingState.currentParking);

  let currentParking = remoteCurrent;

  if (localCurrent && !remoteCurrent) {
    currentParking = localCurrent;
  } else if (localCurrent && remoteCurrent) {
    currentParking = new Date(localCurrent.timestamp) > new Date(remoteCurrent.timestamp)
      ? localCurrent
      : remoteCurrent;
  }

  const mergedHistory = dedupeHistory([
    ...(Array.isArray(localState.history) ? localState.history.map(normalizeParkingEntry).filter(Boolean) : []),
    ...(Array.isArray(parkingState.history) ? parkingState.history.map(normalizeParkingEntry).filter(Boolean) : []),
    ...(currentParking ? [currentParking] : [])
  ]);

  database.parkingByUser[userId] = {
    currentParking,
    history: mergedHistory
  };
  writeDatabase(database);

  return database.parkingByUser[userId];
}

function setCurrentParking(userId, parkingEntry) {
  const database = readDatabase();
  const parkingState = getUserParkingState(database, userId);
  const normalizedEntry = normalizeParkingEntry(parkingEntry);

  parkingState.currentParking = normalizedEntry;
  parkingState.history = dedupeHistory([normalizedEntry, ...parkingState.history]);
  writeDatabase(database);

  return parkingState;
}

function clearCurrentParking(userId) {
  const database = readDatabase();
  const parkingState = getUserParkingState(database, userId);

  parkingState.currentParking = null;
  writeDatabase(database);

  return parkingState;
}

module.exports = {
  SESSION_COOKIE,
  clearCurrentParking,
  getParkingState,
  getSession,
  loginUser,
  registerUser,
  removeSession,
  setCurrentParking,
  syncParkingState
};
