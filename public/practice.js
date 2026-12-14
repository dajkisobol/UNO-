import { applyAction, canPlay, nextRound, publicState, startGame, UNO_COLORS } from "./game.js";

const human = "local-player";
const computer = "local-bot";

function chooseColor(hand) {
  const count = (color) => hand.filter((card) => card.color === color).length;
  return UNO_COLORS.reduce((best, color) => count(color) > count(best) ? color : best);
}

function chooseMove(game) {
  const bot = game.players.find((player) => player.id === computer);
  if (game.unoWindow && game.unoWindow.playerId === human) return { type: "catch" };
  if (game.phase === "opening-color") return { type: "opening-color", color: chooseColor(bot.hand) };
  if (game.phase === "challenge") {
    return { type: Math.random() < .23 ? "challenge" : "accept" };
  }

  const available = bot.hand.filter((card) =>
    (!game.drawnCardId || card.id === game.drawnCardId) && canPlay(game, bot, card)
  );
  const chosen = available.find((card) => card.value === "draw2")
    ?? available.find((card) => card.value === "skip" || card.value === "reverse")
    ?? available.find((card) => card.color !== "wild")
    ?? available[0];
  if (!chosen) return { type: game.drawnCardId ? "pass" : "draw" };
  return {
    type: "play", cardId: chosen.id, uno: true,
    color: chosen.color === "wild" ? chooseColor(bot.hand) : undefined
  };
}

export function startPractice(name, receive) {
  const players = [{ id: human, name: name.trim() || "Hráč" }, { id: computer, name: "Počítač" }];
  let game = startGame(players);
  let timer;

  function publish() {
    clearTimeout(timer);
    const state = publicState(game, human);
    receive({ type: "state", state });
    if (state.phase !== "finished" && state.turnPlayerId === computer) {
      // Leave time to announce UNO and make the opposing turn easy to follow.
      timer = setTimeout(() => {
        applyAction(game, computer, chooseMove(game));
        publish();
      }, game.unoWindow?.playerId === human ? 2100 : 680);
    }
  }

  receive({
    type: "joined",
    playerId: human,
    room: { code: "", hostId: human, status: "playing", players: players.map((player) => ({ ...player, connected: true })) }
  });
  publish();

  return {
    send(action) {
      try {
        if (action.type === "next") game = nextRound(game);
        else {
          const outcome = applyAction(game, human, action);
          if (outcome) receive({ type: "challenge-result", ...outcome });
        }
        publish();
      } catch (error) {
        receive({ type: "error", message: error.message });
      }
    },
    close() { clearTimeout(timer); }
  };
}
