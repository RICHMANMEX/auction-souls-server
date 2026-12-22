/* Тестовый клиент Стадии 5: лобби со списком комнат, вход по коду, полный матч. */
const { Client } = window.Colyseus;
const $ = (id) => document.getElementById(id);

const PHASE_LABELS = {
    waiting: "Ожидание игроков",
    item_reveal: "Показ предмета",
    betting: "Приём ставок",
    result: "Результат аукциона",
    item_action: "Выбор цели",
    resolution: "Подведение итогов",
    game_over: "Игра окончена",
};

let client = null;
let room = null;
let refreshTimer = null;

function playerName() {
    return $("name-input").value.trim() || "Игрок";
}

function lobbyMsg(text, isError) {
    const el = $("lobby-msg");
    el.textContent = text || "";
    el.className = isError ? "msg error" : "msg";
}

/* ---------- Лобби: список, создание, вход ---------- */

async function refreshRooms() {
    try {
        const res = await fetch("/api/rooms");
        const data = await res.json();
        renderRoomList(data.rooms || []);
    } catch (e) {
        lobbyMsg("Не удалось получить список комнат: " + e.message, true);
    }
}

function renderRoomList(rooms) {
    const tbody = $("rooms-table");
    tbody.innerHTML = "";
    if (!rooms.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 4;
        td.className = "hint";
        td.textContent = "Открытых комнат пока нет — создайте свою.";
        tr.appendChild(td);
        tbody.appendChild(tr);
        return;
    }
    rooms.forEach((r) => {
        const tr = document.createElement("tr");
        tr.innerHTML =
            "<td>" + escapeHtml(r.host) + "</td>" +
            "<td>" + r.players + "/" + r.maxClients + "</td>" +
            '<td class="code">' + escapeHtml(r.code) + "</td>";
        const td = document.createElement("td");
        const btn = document.createElement("button");
        btn.textContent = "Войти";
        btn.className = "small";
        btn.onclick = () => joinById(r.roomId, null);
        td.appendChild(btn);
        tr.appendChild(td);
        tbody.appendChild(tr);
    });
}

async function createRoom(isPublic) {
    lobbyMsg("Создаём комнату...");
    let connected = false;
    try {
        client = new Client(location.origin);
        room = await client.create("game", { name: playerName(), isPublic: isPublic });
        connected = true;
    } catch (e) {
        lobbyMsg("Не удалось создать комнату: " + (e.message || e), true);
    }
    // переход в игру вне try: ошибка отрисовки не должна выглядеть как обрыв связи
    if (connected) enterGame();
}

async function quickJoin() {
    lobbyMsg("Ищем свободную комнату...");
    try {
        const res = await fetch("/api/rooms");
        const data = await res.json();
        const rooms = data.rooms || [];
        if (rooms.length) {
            await joinById(rooms[0].roomId, null);
        } else {
            await createRoom(true);
        }
    } catch (e) {
        lobbyMsg("Ошибка: " + (e.message || e), true);
    }
}

async function joinByCode() {
    const code = $("code-input").value.trim().toUpperCase();
    if (!/^[A-HJ-NP-Z2-9]{4}$/.test(code)) {
        lobbyMsg("Код — 4 символа: буквы A-Z без I/O и цифры 2-9.", true);
        return;
    }
    lobbyMsg("Ищем комнату " + code + "...");
    try {
        const res = await fetch("/api/rooms/by-code/" + encodeURIComponent(code));
        const data = await res.json();
        if (!res.ok) {
            lobbyMsg(data.error || "Комната не найдена.", true);
            return;
        }
        await joinById(data.roomId, code);
    } catch (e) {
        lobbyMsg("Ошибка: " + (e.message || e), true);
    }
}

async function joinById(roomId, code) {
    lobbyMsg("Подключаемся...");
    let connected = false;
    try {
        client = new Client(location.origin);
        const opts = { name: playerName() };
        if (code) opts.code = code;
        room = await client.joinById(roomId, opts);
        connected = true;
    } catch (e) {
        lobbyMsg("Не удалось войти: " + (e.message || e), true);
    }
    if (connected) enterGame();
}

function enterGame() {
    $("lobby-screen").hidden = true;
    $("game-screen").hidden = false;
    $("log").innerHTML = "";
    lobbyMsg("");
    if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
    setupRoom();
}

function backToLobby() {
    if (room) {
        try { room.leave(); } catch (e) { /* уже закрыто */ }
        room = null;
    }
    $("game-screen").hidden = true;
    $("lobby-screen").hidden = false;
    $("log").innerHTML = "";
    $("room-code").textContent = "—";
    $("round-label").textContent = "Раунд: —";
    $("phase-label").textContent = "Фаза: —";
    $("players-table").innerHTML = "";
    $("bet-msg").textContent = "";
    lobbyMsg("");
    refreshRooms();
    refreshTimer = setInterval(refreshRooms, 4000);
}

/* ---------- Комната ---------- */

function setupRoom() {
    room.onStateChange(() => render());
    room.onMessage("event", (msg) => addLog(msg.text));
    room.onMessage("auction_result", (msg) => {
        const parts = Object.entries(msg.bets).map(([id, bet]) => {
            const p = room.state.players.get(id);
            return (p ? p.name : id) + ": " + bet;
        });
        addLog("— Ставки раскрыты [" + parts.join(", ") + "]. Победитель: " +
            msg.winnerName + " (" + msg.winnerBet + " душ)");
    });
    room.onMessage("error", (msg) => {
        $("bet-msg").textContent = msg.text;
        addLog("⚠ " + msg.text);
    });
    room.onLeave(() => addLog("Соединение с комнатой закрыто."));

    $("ready-btn").onclick = () => {
        if (!room || !room.state || !room.state.players) return;
        const me = room.state.players.get(room.sessionId);
        room.send("ready", { value: !(me && me.ready) });
    };
    $("bet-btn").onclick = submitBet;
    $("bet-range").oninput = (e) => { $("bet-input").value = e.target.value; };
    $("bet-input").oninput = (e) => { $("bet-range").value = e.target.value; };
    $("restart-btn").onclick = () => room.send("restart");
    render();
}

function submitBet() {
    if (!room || !room.state || !room.state.players) return;
    const me = room.state.players.get(room.sessionId);
    const amount = Number($("bet-input").value);
    if (!me || !me.alive) return;
    if (!Number.isInteger(amount) || amount < 0 || amount > me.souls) {
        $("bet-msg").textContent = "Ставка — целое число от 0 до " + me.souls + ".";
        return;
    }
    $("bet-msg").textContent = "";
    room.send("bet", { amount: amount });
}

/* ---------- Отрисовка ---------- */

function render() {
    // первый патч состояния может ещё не прийти — просто ждём следующий onStateChange
    if (!room || !room.state || !room.state.players) return;

    const st = room.state;
    const me = st.players.get(room.sessionId);

    $("room-code").textContent = st.roomCode || "—";
    $("round-label").textContent = st.phase === "waiting" ? "Раунд: —" : "Раунд: " + st.round;
    $("phase-label").textContent = "Фаза: " + (PHASE_LABELS[st.phase] || st.phase);
    renderPlayers(st);

    const showItem = ["item_reveal", "betting", "result", "item_action", "resolution"].includes(st.phase);
    $("item-card").classList.toggle("hidden", !showItem);
    if (showItem) {
        $("item-name").textContent = st.itemName;
        $("item-desc").textContent = st.itemDesc;
    }

    const myChoice = st.phase === "item_action" && st.auctionWinnerId === room.sessionId;
    $("action-panel").classList.toggle("hidden", !myChoice);
    if (myChoice) {
        $("action-title").textContent = "Выберите цель для «" + st.itemName + "»:";
        renderTargets(st);
    }

    $("lobby-controls").classList.toggle("hidden", st.phase !== "waiting");
    if (st.phase === "waiting") {
        $("ready-btn").textContent = me && me.ready ? "Не готов" : "Я готов";
        const total = st.players.size;
        const ready = [...st.players.values()].filter((p) => p.ready).length;
        $("lobby-hint").textContent = total < 2
            ? "Ждём игроков (" + total + "/2 минимум). Продиктуйте код: " + st.roomCode
            : "Готовы: " + ready + " из " + total + ". Матч начнётся, когда будут готовы все.";
    }

    const canBet = st.phase === "betting" && me && me.alive && !me.hasBet;
    $("bet-panel").classList.toggle("hidden", !["betting", "result", "resolution"].includes(st.phase));
    $("bet-btn").disabled = !canBet;
    $("bet-range").disabled = !canBet;
    $("bet-input").disabled = !canBet;
    if (me) {
        $("bet-range").max = me.souls;
        $("bet-input").max = me.souls;
    }
    if (st.phase === "betting" && me && me.hasBet) {
        $("bet-msg").textContent = "Ставка принята. Ждём остальных...";
    } else if (st.phase !== "betting") {
        $("bet-msg").textContent = "";
    }

    $("gameover-panel").classList.toggle("hidden", st.phase !== "game_over");
    if (st.phase === "game_over") {
        if (st.gameWinnerId === "") {
            $("gameover-title").textContent = "Партия окончена. Все погибли — ничья";
        } else {
            const w = st.players.get(st.gameWinnerId);
            const winnerName = w ? w.name : "?";
            $("gameover-title").textContent = st.gameWinnerId === room.sessionId
                ? "Вы победили!"
                : "Партия окончена. Победитель: " + winnerName;
        }
    }
}

function renderPlayers(st) {
    const tbody = $("players-table");
    tbody.innerHTML = "";
    st.players.forEach((p, id) => {
        const tr = document.createElement("tr");
        if (id === room.sessionId) tr.className = "me";
        if (!p.alive) tr.className = "dead";
        const hearts = "♥".repeat(p.hp) + "♡".repeat(Math.max(0, p.maxHp - p.hp));
        const armor = p.armor > 0 ? "🛡 " + p.armor : "—";
        tr.innerHTML =
            "<td>" + escapeHtml(p.name) + "</td>" +
            "<td>" + hearts + " (" + p.hp + "/" + p.maxHp + ")</td>" +
            "<td>" + p.souls + "</td>" +
            "<td>" + armor + "</td>" +
            "<td>" + statusText(p, st, id) + "</td>";
        tbody.appendChild(tr);
    });
}

function statusText(p, st, id) {
    if (!p.alive) return "погиб";
    if (st.phase === "waiting") return p.ready ? "готов" : "не готов";
    if (st.phase === "betting" && p.hasBet) return "ставка сделана";
    if (st.auctionWinnerId !== "" && st.auctionWinnerId === id) return "выиграл аукцион";
    return "в раунде";
}

function renderTargets(st) {
    const list = $("target-list");
    list.innerHTML = "";
    st.players.forEach((p, id) => {
        if (id === room.sessionId || !p.alive) return;
        const btn = document.createElement("button");
        btn.textContent = p.name;
        btn.onclick = () => room.send("choose_target", { targetId: id });
        list.appendChild(btn);
    });
}

function addLog(text) {
    const li = document.createElement("li");
    li.textContent = text;
    const log = $("log");
    log.prepend(li);
    while (log.children.length > 60) log.removeChild(log.lastChild);
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[c]));
}

/* ---------- Старт ---------- */

$("create-public-btn").onclick = () => createRoom(true);
$("create-private-btn").onclick = () => createRoom(false);
$("quick-join-btn").onclick = quickJoin;
$("join-code-btn").onclick = joinByCode;
$("refresh-btn").onclick = refreshRooms;
$("leave-btn").onclick = backToLobby;
$("code-input").addEventListener("keydown", (e) => { if (e.key === "Enter") joinByCode(); });
$("name-input").addEventListener("keydown", (e) => { if (e.key === "Enter") quickJoin(); });

refreshRooms();
refreshTimer = setInterval(refreshRooms, 4000);