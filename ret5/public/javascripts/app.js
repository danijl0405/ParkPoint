const STORAGE_KEY = 'parkpoint_local_state';
const DEFAULT_CENTER = [40.4168, -3.7038];

const state = {
  authUser: null,
  currentPosition: null,
  watchId: null,
  timerId: null,
  map: null,
  userMarker: null,
  carMarker: null,
  localState: loadLocalState()
};

const elements = {
  authForm: document.getElementById('authForm'),
  authStatePill: document.getElementById('authStatePill'),
  currentUser: document.getElementById('currentUser'),
  distanceValue: document.getElementById('distanceValue'),
  distanceHint: document.getElementById('distanceHint'),
  elapsedValue: document.getElementById('elapsedValue'),
  elapsedHint: document.getElementById('elapsedHint'),
  endParkingButton: document.getElementById('endParkingButton'),
  elapsedTimestamp: document.getElementById('parkingTimestampValue'),
  gpsStatus: document.getElementById('gpsStatus'),
  historyList: document.getElementById('historyList'),
  historySummary: document.getElementById('historySummary'),
  logoutButton: document.getElementById('logoutButton'),
  parkingLocationValue: document.getElementById('parkingLocationValue'),
  passwordInput: document.getElementById('passwordInput'),
  registerButton: document.getElementById('registerButton'),
  reloadHistoryButton: document.getElementById('reloadHistoryButton'),
  saveParkingButton: document.getElementById('saveParkingButton'),
  sessionBadge: document.getElementById('sessionBadge'),
  statusDescription: document.getElementById('statusDescription'),
  statusHeadline: document.getElementById('statusHeadline'),
  syncHint: document.getElementById('syncHint'),
  toast: document.getElementById('toast'),
  userLocationValue: document.getElementById('userLocationValue'),
  usernameInput: document.getElementById('usernameInput')
};

function loadLocalState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) {
      return { currentParking: null, history: [] };
    }

    const parsed = JSON.parse(raw);
    return {
      currentParking: parsed.currentParking || null,
      history: Array.isArray(parsed.history) ? parsed.history : []
    };
  } catch (error) {
    return { currentParking: null, history: [] };
  }
}

function saveLocalState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.localState));
}

function setLocalState(nextState) {
  state.localState = {
    currentParking: nextState.currentParking || null,
    history: Array.isArray(nextState.history) ? nextState.history : []
  };
  saveLocalState();
}

function createMarkerIcon(type, label) {
  return L.divIcon({
    className: '',
    html: `<div class="marker-badge marker-badge-${type}" aria-label="${label}">${type === 'user' ? 'U' : 'P'}</div>`,
    iconSize: [42, 42],
    iconAnchor: [21, 21],
    popupAnchor: [0, -18]
  });
}

function initMap() {
  state.map = L.map('map', {
    zoomControl: true
  }).setView(DEFAULT_CENTER, 13);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap'
  }).addTo(state.map);
}

function updateMap() {
  if (!state.map) {
    return;
  }

  const { currentParking } = state.localState;
  const userPosition = state.currentPosition;
  const bounds = [];

  if (userPosition) {
    const latLng = [userPosition.latitude, userPosition.longitude];
    bounds.push(latLng);

    if (!state.userMarker) {
      state.userMarker = L.marker(latLng, {
        icon: createMarkerIcon('user', 'Tu posicion actual')
      }).addTo(state.map);
    } else {
      state.userMarker.setLatLng(latLng);
    }

    state.userMarker.bindPopup('Tu posicion actual');
  } else if (state.userMarker) {
    state.map.removeLayer(state.userMarker);
    state.userMarker = null;
  }

  if (currentParking) {
    const latLng = [currentParking.latitude, currentParking.longitude];
    bounds.push(latLng);

    if (!state.carMarker) {
      state.carMarker = L.marker(latLng, {
        icon: createMarkerIcon('car', 'Vehiculo aparcado')
      }).addTo(state.map);
    } else {
      state.carMarker.setLatLng(latLng);
    }

    state.carMarker.bindPopup('Vehiculo aparcado');
  } else if (state.carMarker) {
    state.map.removeLayer(state.carMarker);
    state.carMarker = null;
  }

  if (bounds.length === 2) {
    state.map.fitBounds(bounds, { padding: [40, 40] });
  } else if (bounds.length === 1) {
    state.map.setView(bounds[0], 17);
  } else {
    state.map.setView(DEFAULT_CENTER, 13);
  }
}

function formatDistance(distance) {
  if (distance == null || Number.isNaN(distance)) {
    return '-';
  }

  if (distance < 1000) {
    return `${Math.round(distance)} m`;
  }

  return `${(distance / 1000).toFixed(2)} km`;
}

function formatElapsed(timestamp) {
  if (!timestamp) {
    return '-';
  }

  const diffMs = Math.max(0, Date.now() - new Date(timestamp).getTime());
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return `${days} d ${hours} h ${minutes} min`;
  }

  if (hours > 0) {
    return `${hours} h ${minutes} min`;
  }

  return `${minutes} min`;
}

function formatDate(timestamp) {
  if (!timestamp) {
    return 'Sin fecha';
  }

  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(timestamp));
}

function calculateDistanceMeters(first, second) {
  if (!first || !second) {
    return null;
  }

  const toRadians = (value) => (value * Math.PI) / 180;
  const earthRadius = 6371000;
  const deltaLatitude = toRadians(second.latitude - first.latitude);
  const deltaLongitude = toRadians(second.longitude - first.longitude);
  const latitude1 = toRadians(first.latitude);
  const latitude2 = toRadians(second.latitude);

  const a =
    Math.sin(deltaLatitude / 2) * Math.sin(deltaLatitude / 2) +
    Math.cos(latitude1) * Math.cos(latitude2) *
    Math.sin(deltaLongitude / 2) * Math.sin(deltaLongitude / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadius * c;
}

function renderHistory() {
  const history = state.localState.history || [];
  elements.historyList.innerHTML = '';

  if (!history.length) {
    const empty = document.createElement('li');
    empty.className = 'history-empty';
    empty.textContent = 'Cuando guardes una ubicacion de aparcamiento apareceran aqui la fecha y las coordenadas.';
    elements.historyList.appendChild(empty);
    elements.historySummary.textContent = 'Todavia no hay aparcamientos registrados.';
    return;
  }

  elements.historySummary.textContent = `Se han registrado ${history.length} aparcamiento${history.length === 1 ? '' : 's'}.`;

  history.slice(0, 12).forEach((entry, index) => {
    const item = document.createElement('li');
    item.className = 'history-item';

    item.innerHTML = `
      <div class="history-item-top">
        <p class="history-item-title">Aparcamiento ${history.length - index}</p>
        <p class="history-item-meta">${formatDate(entry.timestamp)}</p>
      </div>
      <p class="history-item-meta">Latitud: ${Number(entry.latitude).toFixed(6)} | Longitud: ${Number(entry.longitude).toFixed(6)}</p>
    `;

    elements.historyList.appendChild(item);
  });
}

function updateStatusTexts() {
  const { currentParking } = state.localState;

  if (!currentParking) {
    elements.sessionBadge.textContent = 'Sin aparcamiento activo';
    elements.statusHeadline.textContent = 'Esperando una nueva ubicacion';
    elements.statusDescription.textContent = 'Pulsa en guardar ubicacion para registrar donde has dejado el vehiculo.';
    elements.parkingLocationValue.textContent = 'No guardado';
    elements.elapsedTimestamp.textContent = 'Sin registro actual.';
    elements.distanceValue.textContent = '-';
    elements.distanceHint.textContent = 'Activa un aparcamiento para calcular la distancia.';
    elements.elapsedValue.textContent = '-';
    elements.elapsedHint.textContent = 'Se mostrara desde el momento en el que aparques.';
    return;
  }

  const distance = calculateDistanceMeters(state.currentPosition, currentParking);
  elements.sessionBadge.textContent = 'Aparcamiento activo';
  elements.statusHeadline.textContent = formatDistance(distance);
  elements.statusDescription.textContent = 'La aplicacion esta siguiendo tu posicion para ayudarte a volver hasta el vehiculo.';
  elements.parkingLocationValue.textContent = `${Number(currentParking.latitude).toFixed(6)}, ${Number(currentParking.longitude).toFixed(6)}`;
  elements.elapsedTimestamp.textContent = `Guardado el ${formatDate(currentParking.timestamp)}`;
  elements.distanceValue.textContent = formatDistance(distance);
  elements.distanceHint.textContent = state.currentPosition
    ? 'Distancia calculada entre tu posicion actual y el punto de aparcamiento.'
    : 'En cuanto se obtenga tu posicion actual se mostrara la distancia.';
  elements.elapsedValue.textContent = formatElapsed(currentParking.timestamp);
  elements.elapsedHint.textContent = `Inicio del aparcamiento: ${formatDate(currentParking.timestamp)}`;
}

function updateUserLocationCard() {
  if (!state.currentPosition) {
    elements.userLocationValue.textContent = 'No disponible';
    return;
  }

  elements.userLocationValue.textContent = `${state.currentPosition.latitude.toFixed(6)}, ${state.currentPosition.longitude.toFixed(6)}`;
}

function refreshAuthUi() {
  if (state.authUser) {
    elements.authStatePill.textContent = 'Sincronizacion activa';
    elements.currentUser.textContent = state.authUser.username;
    elements.syncHint.textContent = 'Tus aparcamientos se guardan en local y tambien se sincronizan para poder recuperarlos en otros dispositivos.';
    elements.logoutButton.classList.remove('hidden');
  } else {
    elements.authStatePill.textContent = 'Modo local';
    elements.currentUser.textContent = 'Sin iniciar sesion';
    elements.syncHint.textContent = 'Tus datos se guardan en este dispositivo. Si accedes con tu cuenta tambien se sincronizaran con el servidor.';
    elements.logoutButton.classList.add('hidden');
  }
}

function refreshUi() {
  refreshAuthUi();
  updateUserLocationCard();
  updateStatusTexts();
  renderHistory();
  updateMap();
}

function showToast(message, isError = false) {
  elements.toast.textContent = message;
  elements.toast.classList.remove('hidden');
  elements.toast.style.borderColor = isError ? 'rgba(248, 113, 113, 0.5)' : 'rgba(148, 163, 184, 0.24)';

  window.clearTimeout(showToast.timeoutId);
  showToast.timeoutId = window.setTimeout(() => {
    elements.toast.classList.add('hidden');
  }, 3200);
}

async function apiFetch(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  });

  const data = await response.json().catch(() => ({ ok: false, message: 'Respuesta no valida del servidor.' }));

  if (!response.ok || data.ok === false) {
    throw new Error(data.message || 'No se pudo completar la solicitud.');
  }

  return data;
}

function startElapsedTimer() {
  if (state.timerId) {
    window.clearInterval(state.timerId);
  }

  state.timerId = window.setInterval(updateStatusTexts, 30000);
}

function stopElapsedTimer() {
  if (state.timerId) {
    window.clearInterval(state.timerId);
    state.timerId = null;
  }
}

function stopWatchingPosition() {
  if (state.watchId != null) {
    navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
  }
}

function handlePosition(position) {
  state.currentPosition = {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracy: position.coords.accuracy
  };
  elements.gpsStatus.textContent = `Precision aproximada: ${Math.round(position.coords.accuracy)} m`;
  refreshUi();
}

function handleGeolocationError(error) {
  const message = error && error.message ? error.message : 'No se pudo obtener la geolocalizacion.';
  elements.gpsStatus.textContent = message;
  showToast(message, true);
}

function requestCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Tu navegador no permite acceder a la geolocalizacion.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 10000
    });
  });
}

function ensureGeolocationWatch() {
  stopWatchingPosition();

  if (!state.localState.currentParking || !navigator.geolocation) {
    return;
  }

  state.watchId = navigator.geolocation.watchPosition(handlePosition, handleGeolocationError, {
    enableHighAccuracy: true,
    timeout: 15000,
    maximumAge: 5000
  });
}

async function syncRemoteState() {
  if (!state.authUser) {
    return;
  }

  const response = await apiFetch('/api/parking/sync', {
    method: 'POST',
    body: JSON.stringify(state.localState)
  });

  setLocalState(response.state);
}

async function saveParking() {
  try {
    elements.saveParkingButton.disabled = true;
    const position = await requestCurrentPosition();
    handlePosition(position);

    const parkingEntry = {
      id: `pk_${Date.now()}`,
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      timestamp: new Date().toISOString(),
      label: 'Vehiculo aparcado'
    };

    setLocalState({
      currentParking: parkingEntry,
      history: [parkingEntry, ...(state.localState.history || [])].filter(
        (entry, index, list) => list.findIndex((item) => item.id === entry.id) === index
      )
    });

    if (state.authUser) {
      const response = await apiFetch('/api/parking/current', {
        method: 'PUT',
        body: JSON.stringify(parkingEntry)
      });
      setLocalState(response.state);
    }

    ensureGeolocationWatch();
    startElapsedTimer();
    refreshUi();
    showToast('Ubicacion del vehiculo guardada correctamente.');
  } catch (error) {
    showToast(error.message || 'No se pudo guardar la ubicacion.', true);
  } finally {
    elements.saveParkingButton.disabled = false;
  }
}

async function endParking() {
  if (!state.localState.currentParking) {
    showToast('No hay ningun aparcamiento activo en este momento.', true);
    return;
  }

  try {
    if (state.authUser) {
      const response = await apiFetch('/api/parking/current', {
        method: 'DELETE'
      });
      setLocalState(response.state);
    } else {
      setLocalState({
        ...state.localState,
        currentParking: null
      });
    }

    stopWatchingPosition();
    stopElapsedTimer();
    refreshUi();
    showToast('Sesion de aparcamiento finalizada.');
  } catch (error) {
    showToast(error.message || 'No se pudo finalizar el aparcamiento.', true);
  }
}

async function loadServerSession() {
  try {
    const data = await apiFetch('/api/auth/session');
    state.authUser = data.authenticated ? data.user : null;

    if (state.authUser) {
      await syncRemoteState();
    }
  } catch (error) {
    state.authUser = null;
  }
}

async function authenticate(mode) {
  const username = elements.usernameInput.value.trim();
  const password = elements.passwordInput.value.trim();

  if (!username || !password) {
    showToast('Completa usuario y contrasena para continuar.', true);
    return;
  }

  try {
    const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
    const response = await apiFetch(endpoint, {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });

    state.authUser = response.user;
    await syncRemoteState();
    refreshUi();
    showToast(mode === 'register' ? 'Cuenta creada y sincronizacion activada.' : 'Sesion iniciada correctamente.');
    elements.passwordInput.value = '';
  } catch (error) {
    showToast(error.message || 'No se pudo completar el acceso.', true);
  }
}

async function logout() {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    state.authUser = null;
    refreshUi();
    showToast('Sesion cerrada. Los datos siguen disponibles en este dispositivo.');
  } catch (error) {
    showToast(error.message || 'No se pudo cerrar la sesion.', true);
  }
}

async function reloadHistory() {
  try {
    if (!state.authUser) {
      refreshUi();
      showToast('Historial local actualizado.');
      return;
    }

    const response = await apiFetch('/api/parking');
    setLocalState(response.state);
    refreshUi();
    showToast('Historial sincronizado con el servidor.');
  } catch (error) {
    showToast(error.message || 'No se pudo actualizar el historial.', true);
  }
}

function bindEvents() {
  elements.authForm.addEventListener('submit', function (event) {
    event.preventDefault();
    authenticate('login');
  });

  elements.registerButton.addEventListener('click', function () {
    authenticate('register');
  });

  elements.logoutButton.addEventListener('click', logout);
  elements.saveParkingButton.addEventListener('click', saveParking);
  elements.endParkingButton.addEventListener('click', endParking);
  elements.reloadHistoryButton.addEventListener('click', reloadHistory);
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/service-worker.js').catch(() => {});
  }
}

async function bootstrap() {
  initMap();
  bindEvents();
  refreshUi();
  registerServiceWorker();

  await loadServerSession();

  try {
    const position = await requestCurrentPosition();
    handlePosition(position);
  } catch (error) {
    handleGeolocationError(error);
  }

  if (state.localState.currentParking) {
    ensureGeolocationWatch();
    startElapsedTimer();
  }

  refreshUi();
}

bootstrap();
