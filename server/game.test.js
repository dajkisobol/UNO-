import test from "node:test";
import assert from "node:assert/strict";
import { startGame, canPlay, drawOne, passAfterDraw, playCard, publicState, acceptWild4, challengeWild4, callUno, catchUno, chooseOpeningColor, nextRound, applyAction } from "../public/game.js";

function fixture() {
  const game = startGame([{ id: "a", name: "A" }, { id: "b", name: "B" }]);
  game.drawPile = Array.from({ length: 10 }, (_, i) => ({ id: "fixture-draw-" + i, color: "yellow", value: String(i % 10) }));
  game.discardPile = [{ id: "top", color: "red", value: "5" }];
  game.activeColor = "red";
  game.turn = 0;
  game.phase = "playing";
  game.direction = 1;
  game.players[0].hand = [
    { id: "red6", color: "red", value: "6" },
    { id: "blue5", color: "blue", value: "5" },
    { id: "wild", color: "wild", value: "wild" }
  ];
  game.players[1].hand = [{ id: "green1", color: "green", value: "1" }];
  return game;
}

test("classic deck contains 108 cards", () => {
  const game = startGame([{ id: "a", name: "A" }, { id: "b", name: "B" }]);
  const total = game.drawPile.length + game.discardPile.length + game.players.reduce((n, p) => n + p.hand.length, 0);
  assert.equal(total, 108);
});

test("matching color, value, and wild cards are playable", () => {
  const game = fixture();
  const player = game.players[0];
  assert.equal(canPlay(game, player, player.hand[0]), true);
  assert.equal(canPlay(game, player, player.hand[1]), true);
  assert.equal(canPlay(game, player, player.hand[2]), true);
});

test("drawing allows only the drawn card to be played", () => {
  const game = fixture();
  game.drawPile.at(-1).color = "red";
  const drawn = drawOne(game, "a");
  assert.ok(drawn);
  assert.equal(game.drawnCardId, drawn.id);
  assert.throws(() => playCard(game, "a", "red6"), /právě dobranou/);
  passAfterDraw(game, "a");
  assert.equal(game.turn, 1);
});

test("Wild Draw Four is illegal when the player has the active color", () => {
  const game = fixture();
  const player = game.players[0];
  const wild4 = { id: "w4", color: "wild", value: "wild4" };
  player.hand.push(wild4);
  assert.equal(canPlay(game, player, wild4), false);
});

test("public state never reveals another player's hand", () => {
  const game = fixture();
  const view = publicState(game, "a");
  assert.ok(Array.isArray(view.players[0].hand));
  assert.equal(view.players[1].hand, undefined);
});


test("accepting a final Wild Draw Four skips the target and ends the round", () => {
  const game = fixture();
  game.drawPile = Array.from({ length: 10 }, (_, i) => ({ id: "draw-" + i, color: "green", value: "1" }));
  game.players[0].hand = [{ id: "last-wild4", color: "wild", value: "wild4" }];
  game.players[1].hand = [{ id: "blue1", color: "blue", value: "1" }];
  playCard(game, "a", "last-wild4", "green");
  assert.equal(game.phase, "challenge");
  acceptWild4(game, "b");
  assert.equal(game.phase, "finished");
  assert.equal(game.winnerId, "a");
  assert.equal(game.players[1].hand.length, 5);
});

test("a failed challenge to a final Wild Draw Four ends the round", () => {
  const game = fixture();
  game.players[0].hand = [{ id: "last-wild4", color: "wild", value: "wild4" }];
  game.players[1].hand = [{ id: "blue1", color: "blue", value: "1" }];
  playCard(game, "a", "last-wild4", "green");
  challengeWild4(game, "b");
  assert.equal(game.phase, "finished");
  assert.equal(game.winnerId, "a");
  assert.equal(game.players[1].hand.length, 7);
});


test("a player can call UNO during the response window", () => {
  const game = fixture();
  game.players[0].hand = [
    { id: "red6", color: "red", value: "6" },
    { id: "blue5", color: "blue", value: "5" }
  ];
  playCard(game, "a", "red6");
  assert.deepEqual(game.unoWindow, { playerId: "a", catchBeforePlayerId: "b" });
  callUno(game, "a");
  assert.equal(game.players[0].saidUno, true);
  assert.equal(game.unoWindow, null);
});

test("another player can catch a missed UNO and make the player draw two", () => {
  const game = fixture();
  game.players[0].hand = [
    { id: "red6", color: "red", value: "6" },
    { id: "blue5", color: "blue", value: "5" }
  ];
  playCard(game, "a", "red6");
  catchUno(game, "b");
  assert.equal(game.players[0].hand.length, 3);
  assert.equal(game.unoWindow, null);
  assert.equal(game.players[0].saidUno, false);
});

test("an unplayable draw advances the turn without exposing the card", () => {
  const game = fixture();
  const card = drawOne(game, "a");
  assert.equal(card.color, "yellow");
  assert.equal(game.turn, 1);
  assert.equal(game.drawnCardId, null);
  assert.equal(publicState(game, "b").players[0].hand, undefined);
});

test("in a duel a Reverse lets the same player go again", () => {
  const game = fixture();
  game.players[0].hand.push({ id: "rev", color: "red", value: "reverse" });
  playCard(game, "a", "rev");
  assert.equal(game.turn, 0);
});

test("challenging an illegal +4 hands four cards to the offender", () => {
  const game = fixture();
  game.players[0].hand.push({ id: "bluff", color: "wild", value: "wild4" });
  playCard(game, "a", "bluff", "blue");
  assert.equal(publicState(game, "b").pendingWild4.illegal, undefined);
  const proof = challengeWild4(game, "b");
  assert.equal(proof.illegal, true);
  assert.ok(proof.hand.some((card) => card.color === "red"));
  assert.equal(game.players[0].hand.length, 7);
  assert.equal(game.turn, 1);
});

test("UNO can be declared atomically with the penultimate card", () => {
  const game = fixture();
  game.players[0].hand.length = 2;
  playCard(game, "a", "red6", undefined, true);
  assert.equal(game.players[0].saidUno, true);
  assert.equal(game.unoWindow, null);
});

test("the first player chooses the color of an opening wild", () => {
  const game = fixture();
  game.phase = "opening-color";
  game.activeColor = null;
  assert.throws(() => chooseOpeningColor(game, "b", "blue"));
  chooseOpeningColor(game, "a", "blue");
  assert.equal(game.phase, "playing");
  assert.equal(game.activeColor, "blue");
});

test("next round preserves points and rotates the dealer before 500", () => {
  const game = fixture();
  game.players[0].hand.length = 1;
  game.players[0].score = 493;
  playCard(game, "a", "red6");
  assert.equal(game.players[0].score, 494);
  const next = nextRound(game);
  assert.equal(next.players[0].score, 494);
  assert.equal(next.round, 2);
  assert.notEqual(next.dealer, game.dealer);
});

test("a last +2 counts the new cards and can end a 500-point match", () => {
  const game = fixture();
  game.players[0].hand = [{ id: "draw2", color: "red", value: "draw2" }];
  game.players[0].score = 499;
  playCard(game, "a", "draw2");
  assert.equal(game.players[1].hand.length, 3);
  assert.equal(game.pointsAwarded, 18);
  assert.equal(game.matchWinnerId, "a");
  assert.equal(nextRound(game).players[0].score, 0);
});

test("the classic deck supports ten seats", () => {
  const players = Array.from({ length: 10 }, (_, id) => ({ id, name: String(id) }));
  const game = startGame(players);
  assert.equal(game.players.length, 10);
  assert.ok(game.players.every((player) => player.hand.length >= 7));
});

test("only the viewer's cards and playable IDs appear in their state", () => {
  const game = fixture();
  const a = publicState(game, "a");
  const b = publicState(game, "b");
  assert.deepEqual(a.playable, ["red6", "blue5", "wild"]);
  assert.deepEqual(b.playable, []);
  assert.equal(b.players[0].hand, undefined);
});

test("a missed UNO window closes on the next accepted action", () => {
  const game = fixture();
  game.players[0].hand.length = 2;
  applyAction(game, "a", { type: "play", cardId: "red6" });
  assert.throws(() => applyAction(game, "b", { type: "play", cardId: "invalid" }));
  assert.equal(game.unoWindow.playerId, "a");
  assert.equal(game.revision, 1);
  applyAction(game, "b", { type: "draw" });
  assert.equal(game.unoWindow, null);
  assert.equal(game.revision, 2);
});
