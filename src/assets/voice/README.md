# Voice recordings

A recording in this folder replaces the radio blip or the shout of its line. The file is named after the line's id in
`src/data/dialogue.ts`. No code change is needed. Lines without a recording work as before.

| Who | File |
|---|---|
| PP, Rook | `pp_health_low_01.ogg`, `rook_health_below_half_01.ogg` |
| A contractor | `contractor-1/contractor_reloading_01.ogg`: one folder per actor (`contractor-1`, `contractor-2` and so on) |
| The squad leader | `leader/contractor_order_left_01.ogg`. Without this folder he sounds like any other contractor |
| A surname | `contractor-1/name_kemp.ogg`. A line that starts with a name holds only the rest ("Man down!") |

- Mono `.ogg`, recorded clean and cut tight at both ends. The game adds the radio sound.
- Before a recording is committed: its actor has agreed to be heard in a public repository, and `CREDITS.md` has a
  "Voices" section that names them the way they want.
- A file whose name fits no line gives a warning in the browser console and fails `npm test`.
