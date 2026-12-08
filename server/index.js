import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { WebSocketServer } from "ws";
import {
  startGame, playCard, drawOne, passAfterDraw, callUno,
  challengeWild4, acceptWild4, catchUno, publicState
} from "./game.js";

const PORT = Number(process.env.PORT || 3001);
const rooms = new Map();
const server = createServer(async (req, res) => {
  if (req.method !== "GET") {
    res.writeHead(405, { "content-type": "text/plain; charset=utf-8" });
    return res.end("Method not allowed");
  }
  if (req.url === "/" || req.url === "/index.html") {
    try {
      const html = await readFile(new URL("../index.html", import.meta.url));
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      return res.end(html);
    } catch {
      res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      return res.end("UNO client could not be loaded.");
    }
  }
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({ name: "UNO Card Table", status: "online", rooms: rooms.size }));
  }
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("Not found");
});
const wss = new WebSocketServer({ server });

function send(socket, type, payload = {}) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify({ type, ...payload }));
}
function roomSnapshot(room) {
  return {
    code: room.code,
    status: room.game ? "playing" : "lobby",
    players: room.players.map(({ id, name, connected }) => ({ id, name, connected })),
    maxPlayers: 4
  };
}
function broadcastRoom(room) {
  for (const player of room.players) {
    if (player.socket) send(player.socket, "room", { room: roomSnapshot(room) });
  }
}
function broadcastGame(room) {
  for (const player of room.players) {
    if (player.socket && room.game) {
      send(player.socket, "state", { state: publicState(room.game, player.id) });
    }
  }
}
function fail(socket, message) { send(socket, "error", { message }); }

wss.on("connection", (socket) => {
  socket.playerId = randomUUID();
  socket.roomCode = null;
  send(socket, "hello", { playerId: socket.playerId });

  socket.on("message", (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); }
    catch { return fail(socket, "Zpráva nemá platný JSON formát."); }

    try {
      if (msg.type === "create") {
        if (socket.roomCode) throw new Error("Už jsi v místnosti.");
        const code = randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
        const player = { id: socket.playerId, name: cleanName(msg.name), connected: true, socket };
        const room = { code, players: [player], game: null };
        rooms.set(code, room);
        socket.roomCode = code;
        send(socket, "joined", { playerId: player.id, room: roomSnapshot(room) });
        return;
      }

      if (msg.type === "join") {
        if (socket.roomCode) throw new Error("Už jsi v místnosti.");
        const code = String(msg.code || "").trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) throw new Error("Místnost s tímto kódem neexistuje.");
        if (room.game) throw new Error("Hra už začala.");
        if (room.players.length >= 4) throw new Error("Místnost je plná.");
        const player = { id: socket.playerId, name: cleanName(msg.name), connected: true, socket };
        room.players.push(player);
        socket.roomCode = code;
        send(socket, "joined", { playerId: player.id, room: roomSnapshot(room) });
        broadcastRoom(room);
        return;
      }

      const room = rooms.get(socket.roomCode);
      if (!room) throw new Error("Nejsi v žádné místnosti.");
      const player = room.players.find((item) => item.id === socket.playerId);
      if (!player) throw new Error("Hráč nebyl nalezen.");

      if (msg.type === "start") {
        if (room.players[0].id !== player.id) throw new Error("Hru může spustit pouze zakladatel místnosti.");
        if (room.players.length < 2) throw new Error("Pro spuštění potřebujete alespoň dva hráče.");
        if (room.game) throw new Error("Hra už běží.");
        room.game = startGame(room.players);
        broadcastGame(room);
        return;
      }

      if (!room.game) throw new Error("Hra ještě nezačala.");
      const pendingUnoWindow = room.game.unoWindow;
      if (msg.type === "play") playCard(room.game, player.id, msg.cardId, msg.color);
      else if (msg.type === "draw") drawOne(room.game, player.id);
      else if (msg.type === "pass") passAfterDraw(room.game, player.id);
      else if (msg.type === "uno") callUno(room.game, player.id);
      else if (msg.type === "catch") catchUno(room.game, player.id);
      else if (msg.type === "challenge") challengeWild4(room.game, player.id);
      else if (msg.type === "accept") acceptWild4(room.game, player.id);
      else throw new Error("Neznámý typ akce.");
      if (msg.type !== "catch" && msg.type !== "uno" &&
          pendingUnoWindow?.catchBeforePlayerId === player.id &&
          room.game.unoWindow === pendingUnoWindow) {
        room.game.unoWindow = null;
      }
      broadcastGame(room);
    } catch (error) {
      fail(socket, error.message || "Akci se nepodařilo provést.");
    }
  });

  socket.on("close", () => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;
    const player = room.players.find((item) => item.id === socket.playerId);
    if (player) {
      player.connected = false;
      player.socket = null;
    }
    broadcastRoom(room);
    if (room.players.every((item) => !item.connected)) rooms.delete(room.code);
  });
});

function cleanName(value) {
  const name = String(value || "Hráč").trim().replace(/[<>]/g, "").slice(0, 18);
  return name || "Hráč";
}

server.listen(PORT, () => {
  console.log(`UNO multiplayer server listening on :${PORT}`);
});
