import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { randomBytes, randomUUID } from "node:crypto";
import { WebSocketServer } from "ws";
import { startGame, nextRound, applyAction, publicState, MAX_PLAYERS } from "../public/game.js";

const PORT = Number(process.env.PORT ?? 3001);
const rooms = new Map();
const reconnectGrace = 15 * 60 * 1000;
const lobbyGrace = 20000;
const staticRoutes = new Map([
  ["/", ["../index.html", "text/html"]],
  ["/index.html", ["../index.html", "text/html"]],
  ["/client.js", ["../public/client.js", "text/javascript"]],
  ["/table.css", ["../public/table.css", "text/css"]],
  ["/game.js", ["../public/game.js", "text/javascript"]],
  ["/practice.js", ["../public/practice.js", "text/javascript"]]
]);

const server = createServer(async (req, res) => {
  if (req.method !== "GET") return res.writeHead(405, { allow: "GET" }).end();
  const path = req.url.split("?")[0];
  if (path === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ status: "online", rooms: rooms.size }));
  }
  const route = staticRoutes.get(path);
  if (!route) return res.writeHead(404).end();
  try {
    const data = await readFile(new URL(route[0], import.meta.url));
    res.writeHead(200, { "content-type": route[1], "cache-control": "no-cache" });
    res.end(data);
  } catch (error) {
    res.writeHead(error.code === "ENOENT" ? 404 : 500).end();
  }
});
const wss = new WebSocketServer({ server, maxPayload: 4096 });
const heartbeat = setInterval(() => {
  for (const socket of wss.clients) {
    if (!socket.isAlive) socket.terminate();
    else {
      socket.isAlive = false;
      socket.ping();
    }
  }
}, 25000);
heartbeat.unref();

function send(socket, type, payload = {}) {
  if (socket && socket.readyState === socket.OPEN) socket.send(JSON.stringify({ type, ...payload }));
}

function roomSnapshot(room) {
  return {
    code: room.code,
    status: room.game ? "playing" : "lobby",
    hostId: room.players.find((player) => player.socket)?.id,
    players: room.players.map(({ id, name, socket }) => ({ id, name, connected: !!socket })),
    maxPlayers: MAX_PLAYERS
  };
}

function broadcastRoom(room) {
  const snapshot = roomSnapshot(room);
  for (const player of room.players) send(player.socket, "room", { room: snapshot });
}

function broadcastGame(room) {
  for (const player of room.players) {
    send(player.socket, "state", { state: publicState(room.game, player.id) });
  }
}

function join(socket, room, player) {
  clearTimeout(room.expiry);
  clearTimeout(player.expiry);
  player.socket = socket;
  socket.room = room;
  socket.player = player;
  send(socket, "joined", { playerId: player.id, token: player.token, room: roomSnapshot(room) });
  broadcastRoom(room);
  if (room.game) send(socket, "state", { state: publicState(room.game, player.id) });
}

function removeFromLobby(room, player) {
  clearTimeout(player.expiry);
  room.players = room.players.filter((member) => member !== player);
  if (!room.players.length) rooms.delete(room.code);
  else broadcastRoom(room);
}

wss.on("connection", (socket) => {
  socket.isAlive = true;
  socket.on("pong", () => { socket.isAlive = true; });
  socket.on("error", () => socket.terminate());
  socket.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg?.type === "create" || msg?.type === "join" || msg?.type === "resume") {
        if (socket.room) throw new Error("Už jsi v místnosti.");
        if (msg.type === "create") {
          let code;
          do { code = randomBytes(3).toString("hex").toUpperCase(); } while (rooms.has(code));
          rooms.set(code, { code, players: [], game: null });
          msg.code = code;
        }
        const code = String(msg.code || "").trim().toUpperCase();
        const room = rooms.get(code);
        if (msg.type === "resume") {
          const player = room?.players.find((item) => item.token === msg.token);
          if (!player) return send(socket, "resume-failed");
          player.socket?.close(4000, "Session resumed");
          return join(socket, room, player);
        }
        if (!room) throw new Error("Místnost s tímto kódem neexistuje.");
        if (room.game) throw new Error("Hra už začala.");
        if (room.players.length >= MAX_PLAYERS) throw new Error("Místnost je plná.");
        const player = { id: randomUUID(), token: randomUUID(), name: cleanName(msg.name) };
        room.players.push(player);
        return join(socket, room, player);
      }

      const { room, player } = socket;
      if (!room || player.socket !== socket) throw new Error("Nejsi v žádné místnosti.");
      if (msg?.type === "leave") {
        socket.room = socket.player = undefined;
        player.socket = null;
        send(socket, "left");
        if (room.game) {
          room.game = null;
          room.players = room.players.filter((member) => member.socket);
          for (const member of room.players) {
            send(member.socket, "round-abandoned", { name: player.name });
          }
          if (room.players.length) broadcastRoom(room);
          else rooms.delete(room.code);
        } else removeFromLobby(room, player);
        return;
      }
      if (msg?.type === "start" || msg?.type === "next") {
        if (roomSnapshot(room).hostId !== player.id) throw new Error("Kolo spouští hostitel.");
        if (msg.type === "start") {
          if (room.game) throw new Error("Hra už běží.");
          const readyPlayers = room.players.filter((member) => member.socket);
          room.game = startGame(readyPlayers);
          for (const member of room.players) clearTimeout(member.expiry);
          room.players = readyPlayers;
          broadcastRoom(room);
        } else {
          if (!room.game) throw new Error("Hra ještě nezačala.");
          room.game = nextRound(room.game);
        }
        return broadcastGame(room);
      }

      const game = room.game;
      if (!game) throw new Error("Hra ještě nezačala.");
      const outcome = applyAction(game, player.id, msg);
      if (outcome) send(socket, "challenge-result", outcome);
      broadcastGame(room);
    } catch (error) {
      send(socket, "error", { message: error instanceof SyntaxError ? "Neplatná zpráva." : error.message });
    }
  });

  socket.on("close", () => {
    const { room, player } = socket;
    if (!room || player.socket !== socket) return;
    player.socket = null;
    if (!room.game) {
      player.expiry = setTimeout(() => removeFromLobby(room, player), lobbyGrace);
      player.expiry.unref();
    } else if (room.players.every((member) => !member.socket)) {
      room.expiry = setTimeout(() => rooms.delete(room.code), reconnectGrace);
      room.expiry.unref();
    }
    broadcastRoom(room);
  });
});

function cleanName(value) {
  return String(value || "").trim().slice(0, 18) || "Hráč";
}

server.listen(PORT, () => console.log(`UNO multiplayer server listening on :${server.address().port}`));
