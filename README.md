# UNO · Karty na stůl

Česká karetní hra z pohledu první osoby. Vějíř karet máš před sebou, balíčky proti sobě na stole. Zvýrazněnou kartu zahraješ kliknutím, dotykem nebo klávesnicí. Kliknutí na balíček dobírá kartu.

## Jak hrát

- **Bez instalace:** [GitHub Pages](https://dajkisobol.github.io/UNO-/) nabízí partii proti počítači, která běží přímo v prohlížeči.
- **S kamarády:** Node.js 20+ spustí stejný web s online místnostmi pro 2–10 lidí.

```bash
npm install
npm test
npm start
```

Otevři <http://localhost:3001>. Jeden hráč založí místnost a pošle ostatním šestimístný kód. Pro hraní mimo místní síť nasazuj Node server na stejnou HTTPS adresu jako web. Konfigurace pro Render je v `render.yaml`.

## Pravidla

Klasická bodovaná varianta Mattel se 108 kartami, sedmi kartami na hráče a cílem 500 bodů. Začíná hráč vedle rozdávajícího a první akční karta se vyhodnotí podle svého efektu. Hra podporuje skládání podle barvy, symbolu či čísla, volitelné líznutí, výzvu proti +4, zahlášení UNO a postih za opomenutí. V duelu funguje změna směru jako Stop. Karty +2 a +4 se nesčítají.

- [Klasická pravidla Mattel W2085](https://service.mattel.com/instruction_sheets/W2085.pdf)
- [Pravidla duelu Mattel 42001](https://service.mattel.com/instruction_sheets/42001.pdf#page=4)

## Struktura

`public/game.js` řídí pravidla pro oba režimy. `public/practice.js` vybírá tahy počítače podle jeho vlastních karet a veřejného stavu. `server/index.js` ověřuje tahy online a každému hráči posílá pouze jeho vlastní karty. Při výpadku spojení se otevřená karta snaží obnovit své místo. Pokud odejdou všichni hráči, server místnost drží 15 minut. Restart serveru rozehrané místnosti vymaže.
