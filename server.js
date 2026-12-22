// Сервер «Аукциона Душ».
// Запуск: npm start (порт 2567), для тестов порт задаётся через PORT.
const path = require("node:path");
const express = require("express");
const { Server } = require("colyseus");
const { GameRoom } = require("./rooms/GameRoom");
const registry = require("./rooms/registry");

const PORT = Number(process.env.PORT) || 2567;
// тот же алфавит, что в GameRoom: без I/O и 0/1, чтобы код не перепутали на слух
const CODE_RE = /^[A-HJ-NP-Z2-9]{4}$/;

const gameServer = new Server({
    express: (app) => {
        // клиент Жени может жить на другом порту (Vite 5173) — разрешаем ему читать API
        app.use("/api", (req, res, next) => {
            res.setHeader("Access-Control-Allow-Origin", "*");
            res.setHeader("Access-Control-Allow-Headers", "Content-Type");
            next();
        });

        // список открытых комнат: только публичные, не заблокированные и не заполненные
        app.get("/api/rooms", (req, res) => {
            res.json({ rooms: registry.listPublic() });
        });

        // поиск комнаты по коду: наружу отдаём только roomId, сам код не палим
        app.get("/api/rooms/by-code/:code", (req, res) => {
            const code = String(req.params.code || "").trim().toUpperCase();
            if (!CODE_RE.test(code)) {
                res.status(400).json({ error: "Код комнаты — 4 символа: буквы A-Z без I/O и цифры 2-9." });
                return;
            }
            const room = registry.findByCode(code);
            if (!room) {
                res.status(404).json({ error: "Комната с таким кодом не найдена." });
                return;
            }
            if (room.locked) {
                res.status(409).json({ error: "В этой комнате уже идёт матч." });
                return;
            }
            if (room.players >= room.maxClients) {
                res.status(409).json({ error: "Комната заполнена." });
                return;
            }
            res.json({
                roomId: room.roomId,
                code: room.code,
                public: room.public,
                host: room.host,
                players: room.players,
                maxClients: room.maxClients,
            });
        });

        // статика после API, чтобы маршруты не перекрывались файлами
        app.use(express.static(path.join(__dirname, "public")));
        app.use("/sdk", express.static(path.join(__dirname, "node_modules/@colyseus/sdk/dist")));
    },
});

gameServer.define("game", GameRoom);

gameServer.listen(PORT).then(() => {
    console.log("Сервер запущен: http://localhost:" + PORT);
    console.log("Игровая комната: game (до 4 игроков). Откройте страницу в браузере.");
    console.log("API комнат: /api/rooms и /api/rooms/by-code/КОД");
});