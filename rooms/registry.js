// Реестр комнат в памяти процесса.
// Нужен потому, что приватные комнаты (setPrivate) не отдаются в getAvailableRooms,
// а найти комнату по коду и показать список открытых надо.
const rooms = new Map();

function register(info) {
    rooms.set(info.roomId, { ...info });
}

function update(roomId, patch) {
    const room = rooms.get(roomId);
    if (room) Object.assign(room, patch);
}

function unregister(roomId) {
    rooms.delete(roomId);
}

function hasCode(code) {
    for (const room of rooms.values()) {
        if (room.code === code) return true;
    }
    return false;
}

function findByCode(code) {
    for (const room of rooms.values()) {
        if (room.code === code) return room;
    }
    return null;
}

// в список отдаём только открытые, незапертые и незаполненные
function listPublic() {
    return [...rooms.values()].filter(
        (r) => r.public && !r.locked && r.players < r.maxClients
    );
}

module.exports = { register, update, unregister, hasCode, findByCode, listPublic };