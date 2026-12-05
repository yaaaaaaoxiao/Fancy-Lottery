# Fancy Lottery

A prize draw for live events, made for the big screen. Every number in the draw is a star in a slowly turning galaxy. Press Space and a wave of light sweeps across the sky, the stars flare faster and faster, the light hops between the last few candidates and slows like a wheel coming to rest, and the camera flies in to the winning star. On screen the app is called **Star Draw**.

**Live site:** https://yaaaaaaoxiao.github.io/Fancy-Lottery/

It runs entirely in the browser (any current browser with WebGL). There is no backend and no account, nothing is sent anywhere, and results are saved in the browser as you go.

## Features

- **One star per number.** Draw from any range of whole numbers, up to 2,000 numbers at a time (1 to 600 to begin with). Numbers that have won glow gold.
- **Several prizes, several winners each.** Give each prize a name and up to 999 winners, and draw the prizes in any order.
- **Three paces** for what happens after a prize's first winner:
  - _Full show_: every winner gets the whole build-up, about ten seconds.
  - _On Space_: each press of Space flies straight to the next winner.
  - _By itself_: the camera moves on to the next winner after a short pause. Space pauses and resumes it.
- **Cancelling a winner.** If nobody claims a number, cancel it while it is on screen or later from the prize settings. The prize can then be drawn again, and the cancelled number sits out every later draw until you put it back.
- **Clear rules.** A number never wins the same prize twice and, unless you allow it, never wins two different prizes. The panel warns you when the prizes need more winners than there are numbers left.
- **Winners on stage.** A list in the corner shows every prize and its winners so far. The board shows all winners of one prize at once, smallest number first, as large as the screen allows.
- **Made for a projector.** The host panel and the pointer fade out when the mouse rests and when a draw starts, so the audience sees only the sky.
- **Nothing gets lost.** Every change is saved straight away, so an accidental refresh in the middle of an event loses nothing. Before results are cleared or everything is reset, a copy goes to History, and you can go back to it.
- **CSV export** with one row per winner, including cancelled numbers and when each number was drawn. It opens correctly in Excel, with accented and non-Latin prize names intact.

## Running a draw

1. Under **Numbers**, set the range.
2. Add your prizes. For each one, set its name, how many winners it has, and the pace after the first winner.
3. Select a prize, by clicking it or pressing its number key, and press **Space**.
4. Keep pressing **Space** to move on. The main button in the panel always says what Space will do next.
5. At the end, use **Export CSV** to keep the results.

### Keys

The keys work while the keyboard focus is not in the panel. Clicking a button hands the keyboard straight back to the stage; to leave a text box, press Enter or Esc.

| Key                                       | What it does                                                        |
| ----------------------------------------- | ------------------------------------------------------------------- |
| <kbd>Space</kbd> or <kbd>Enter</kbd>      | Draw a winner, then move on. The main button says what comes next   |
| <kbd>Esc</kbd>                            | Back to the galaxy                                                  |
| <kbd>Delete</kbd> or <kbd>Backspace</kbd> | Cancel the winner on screen (press twice)                           |
| <kbd>1</kbd> to <kbd>9</kbd>              | Select prize 1 to 9                                                 |
| <kbd>B</kbd>                              | Show or hide all winners of the selected prize, large               |
| <kbd>W</kbd>                              | Show or hide the winners list on stage                              |
| <kbd>N</kbd>                              | Show or hide every star's number                                    |
| <kbd>F</kbd>                              | Full screen                                                         |
| <kbd>H</kbd>                              | Keep the host panel hidden until you press H again                  |

### Before the event

- Set everything up in the browser you will run the event from. Results are kept per browser and per site, so they don't follow you to another browser, another computer, or from a local copy to the live site.
- Don't use a private window. It may not save anything, and it forgets everything when it closes.
- Clearing the browser's site data deletes the results and History. Export a CSV for a record that lasts.

### Starting over

- **Clear results** removes every winner and cancelled number, and keeps the prizes and settings.
- **Full reset** removes every prize, result and setting. Hold the button until the bar fills, then type "full reset" to confirm.
- Both save a copy under **History** first, and so does going back to an earlier copy. History keeps the 30 most recent copies.

## How the draw stays fair

The winner is picked before the animation starts, and nothing in the animation can change it. `secureInt` in [`src/rng.ts`](src/rng.ts) uses the browser's cryptographic random number generator (`crypto.getRandomValues`) with rejection sampling, so every number that can still win has exactly the same chance. The random choices inside the show, such as which stars flare and which candidates act as decoys at the end, are for looks only.

The star layout comes from a separate seeded generator, so the same range always makes the same galaxy. It plays no part in the draw.

## Development

You need Node.js 20.19+ or 22.12+ (Vite's minimum). The deploy workflow uses Node 26.

```bash
npm install
npm run dev
```

| Command           | What it does                                                  |
| ----------------- | ------------------------------------------------------------- |
| `npm run dev`     | Start the dev server at http://localhost:5173 with hot reload |
| `npm run build`   | Type-check with `tsc`, then build the site into `dist/`       |
| `npm run preview` | Serve the built site from `dist/` at http://localhost:4173    |

The dev server's port is fixed: if something else is using 5173, it stops instead of moving to another port.

While the dev server is running, `window.__lottery` in the browser console exposes the show, stage, state and star field for debugging.

The app keeps its data in `localStorage` under `fancy-lottery/v2` (prizes, results and settings) and `fancy-lottery/history/v1` (History copies). Delete those keys and reload to start from a clean slate.

## Deployment

Every push to `main` type-checks and builds the site, then publishes it to GitHub Pages through [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). To redeploy without pushing, use **Run workflow** on the Actions tab.

In a fork or a new copy of the repository, turn this on once: **Settings > Pages > Build and deployment > Source: GitHub Actions**.

The build uses relative paths (`base: './'` in [`vite.config.ts`](vite.config.ts)), so `dist/` works from any folder on any static host, not only from the root of a domain.

## Project layout

| Path                                 | What's in it                                                               |
| ------------------------------------ | -------------------------------------------------------------------------- |
| [`index.html`](index.html)           | The page: stage, winner overlay, board, winners list and host panel        |
| [`src/main.ts`](src/main.ts)         | Ties it together: host panel, keys, drawing, cancelling, History and reset |
| [`src/show.ts`](src/show.ts)         | The choreography of a draw: phases, timing and camera moves                |
| [`src/stage.ts`](src/stage.ts)       | three.js renderer, camera, nebula sky, bloom and the burst on reveal       |
| [`src/stars.ts`](src/stars.ts)       | The galaxy: one star per number, with its layout, labels and effects       |
| [`src/glsl.ts`](src/glsl.ts)         | Noise functions shared by the shaders                                      |
| [`src/rng.ts`](src/rng.ts)           | Secure random numbers for the draw, seeded ones for the looks              |
| [`src/store.ts`](src/store.ts)       | Data model, saving, History copies and the CSV                             |
| [`src/views.ts`](src/views.ts)       | Winners list, board and CSV download                                       |
| [`src/style.css`](src/style.css)     | All styles                                                                 |

Built with TypeScript, [Vite](https://vite.dev) and [three.js](https://threejs.org), without a UI framework. The fonts are Inter and Unbounded, bundled through [Fontsource](https://fontsource.org).
