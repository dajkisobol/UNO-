import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import WebSocket from "ws";

async function open(url) {
  const socket = new WebSocket(url);
  const unread = [];
  let wake;
  socket.on("message", (raw) => {
    unread.push(JSON.parse(raw.toString()));
    wake?.();
  });
  await once(socket, "open");
  return {
    socket,
    send(type, extra) { socket.send(JSON.stringify({ type, ...extra })); },
    async receive(type) {
      let found;
      while (!(found = unread.find((message) => message.type === type))) {
        await new Promise((resolve) => { wake = resolve; });
      }
      unread.splice(unread.indexOf(found), 1);
      return found;
    }
  };
}

test("online seat survives refresh and leaving returns remaining players to the lobby", { timeout: 6000 }, async (t) => {
  const server = spawn(process.execPath, ["server/index.js"], {
    env: { ...process.env, PORT: "0" },
    stdio: ["ignore", "pipe", "inherit"]
  });
  const sockets = [];
  t.after(() => {
    for (const player of sockets) player.socket.terminate();
    server.kill();
  });
  const [stdout] = await once(server.stdout, "data");
  const url = "ws://127.0.0.1:" + String(stdout).match(/:(\d+)/)[1];
  const a = await open(url);
  sockets.push(a);
  a.send("create", { name: "Anna" });
  const seat = await a.receive("joined");
  await a.receive("room");

  const b = await open(url);
  sockets.push(b);
  b.send("join", { code: seat.room.code, name: "Bára" });
  const guest = await b.receive("joined");
  await a.receive("room");
  a.send("start");
  const game = await a.receive("state");
  assert.ok(game.state.players.find((player) => player.id === seat.playerId).hand);
  assert.equal(game.state.players.find((player) => player.id === guest.playerId).hand, undefined);
  const joinedGame = await b.receive("state");
  const hand = joinedGame.state.players.find((player) => player.id === guest.playerId).hand;

  const refreshed = await open(url);
  sockets.push(refreshed);
  refreshed.send("resume", { code: seat.room.code, token: guest.token });
  assert.equal((await refreshed.receive("joined")).playerId, guest.playerId);
  assert.deepEqual((await refreshed.receive("state")).state.players.find((player) => player.id === guest.playerId).hand, hand);

  refreshed.send("leave");
  assert.equal((await a.receive("round-abandoned")).name, "Bára");
  await refreshed.receive("left");
});
