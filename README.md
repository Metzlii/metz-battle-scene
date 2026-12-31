# Metz Battle Scene

A Milky Way Idle userscript that turns the battle window into one scene: your party on the left, the monsters on the right, everyone's own avatar and name color, and the numbers in a neat column on each side.

MIT licensed. Source and releases live in this repository.

## Install

Tampermonkey: open the raw script URL and accept the install prompt.

    https://raw.githubusercontent.com/Metzlii/metz-battle-scene/main/metz-battle-scene.user.js

## What it shows

- Your party and the monsters face to face, on a backdrop for the place you are fighting in. Bigger monsters are drawn bigger, and a lone boss biggest.
- Avatars, name colors, borders and backgrounds from the game. Borders become the frame of a player's card, backgrounds the emblem they stand on.
- Abilities drawn as they are cast, with damage and heal numbers.
- A card for each character: HP, MP, cast bar, DPS and share of the party's damage. Hover the party's cards for the full damage table.
- Buffs and debuffs, off by default. Hover one for its name and time left.
- A click on a character opens the game's own window for it.

Everything has its own switch in the scene's settings (the gear). Motion can be set to Full show, Lively or Off, and **Default View** brings the game's own battle window back.

## With Metz Dungeon Stats

The scene works on its own with a simple damage count. With [Metz Dungeon Stats](https://greasyfork.org/en/scripts/603399-metz-dungeon-stats) installed it uses that script's damage meter instead: the same totals, the columns you picked there, and its details window when you click a player's card.

## What it does with the game

It reads the battle messages the game already sends to your browser and draws them. It sends nothing to the game or anywhere else, and never acts on its own: a click you make on a character opens the game's own window, nothing more. Settings stay in your browser.
