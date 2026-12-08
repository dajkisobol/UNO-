# UNO — The Card Table

Původní projekt je postupně přestavován na vlastní 3D karetní hru s online multiplayerem.

## Architektura

- `server/game.js` — autoritativní herní pravidla a stav partie
- `server/index.js` — WebSocket server, místnosti a synchronizace hráčů
- `server/game.test.js` — automatické testy základních pravidel
- `index.html` — původní klient; nový 3D klient je další fáze

Server je autoritou pro tahy. Klient neposílá vlastní stav ruky ani skóre; posílá pouze požadovanou akci. Server kontroluje, zda je akce legální, a každému hráči posílá pouze jeho vlastní karty.

## Spuštění multiplayer serveru

Vyžaduje Node.js 20 nebo novější.

```bash
npm install
npm start
```

Server běží standardně na portu 3001. WebSocket klient se připojí na stejný host přes cestu `/`.

Základní zprávy klienta:
- `{ "type": "create", "name": "Jméno" }`
- `{ "type": "join", "code": "ABC123", "name": "Jméno" }`
- `{ "type": "start" }`
- `{ "type": "play", "cardId": "…", "color": "red" }`
- `{ "type": "draw" }`, `{ "type": "pass" }`, `{ "type": "uno" }`
- `{ "type": "challenge" }` nebo `{ "type": "accept" }`

## Testy

```bash
npm test
```

## Pravidla

Výchozí režim je klasické UNO: 108 karet, 7 karet na hráče, bez skládání +2/+4. Pravidla vycházejí z oficiálního návodu Mattelu pro balíček W2085. Některá novější vydání UNO používají jiný počet karet a další speciální karty, proto bude přesná edice v nastavení hry výslovně uvedena.

Oficiální návod: https://service.mattel.com/instruction_sheets/W2085-UNO.pdf

## Nasazení

GitHub Pages umí hostovat statický klient, nikoli tento Node.js WebSocket server. Pro online multiplayer je nutné server nasadit na hosting podporující dlouho běžící Node.js procesy a WebSockety. Samotné vytvoření místnosti v lokálním serveru ještě neznamená, že je hra dostupná přes internet.
