# Redesign plan: Stage

Branch: `redesign-stage`. `main` deploys to production, so do not merge or push there until the owner says so.

## The brief

The owner asked for a full UI redesign: modern, more professional, inspired by Apple's Human Interface Guidelines and Google's Material 3. They chose the direction called **Stage** from three samples and rejected **Tonal** (whole app tinted by the cover). Medium and low bugs from the QA report are out of scope for now.

## The design

- **One loud thing: the stage.** A cover, blurred, lights a full-width header with a very large title. Home shows the current song (or the last one played) with "Up next" beside it. Album, artist and playlist pages show their own cover. Everything on a stage is white.
- **Everything else is neutral.** Light: `#f4f4f6` page, white surfaces. Dark: `#101012` page, `#1c1c20` surfaces, `#2a2a2f` for menus. Surfaces stack by brightness.
- **The accent comes from the cover** (`--keyColor`). Never use colour as the only sign of state.
- **Glass is for floating controls only:** the top menu, player and phone tab bar (`.glass`). Never on content.
- **Type:** Google Sans Flex, one family. Large titles are wider (`font-stretch`). Body is 15px; nothing under 12px.
- **Shape:** radii grow with size (10, 16, 20, 22, 28, 36px). Capsules for controls. The play button is round when paused and squarer when playing.
- **No** all-caps labels, middle-dot strings, hairlines between every row, bordered cards round every section, or fade-in animation on page load.
- **Targets:** 40px on desktop and 44px on phones. Text contrast is at least 4.5:1. Respect reduced motion and safe areas.
- **Words:** plain, sentence case, active voice. Errors say what to do next.

## Where things live

| Part | File |
| --- | --- |
| Colours, type, radii, spacing | `src/styles/tokens.css` |
| Page frame, top menu, tab bar, link menus | `src/styles/shell.css`, `src/shell/TopNav.tsx`, `TabBar.tsx`, `navLinks.ts` |
| Stage | `src/styles/stage.css`, `src/components/music/Stage.tsx`, `NowStage.tsx`, `DetailHeader.tsx` |
| Player, full-screen player, side panels | `src/styles/player.css`, `src/shell/` |
| Buttons, shelves, song rows, search field, empty states | `src/styles/global.css` |

A page that opens with a stage puts `<Stage>` or `<DetailHeader>` first inside `.page`. Other pages start with `<h1 className="page-title">`.

## Status

- [x] Shared design: tokens, top menu, tab bar, stage, player, panels, Home (built; still needs checking on all sizes)
- [ ] Search, shelves, skeletons
- [ ] Library, local playlist, album, artist, playlist, song menu, dialogs
- [ ] Replay, Account, Settings, nerd stats
- [ ] Listen together, Connections, Add-ons, Extension, Spotify, Discord, Not found
- [ ] Check desktop (1440), tablet (900), phone (390 and 320), light and dark
- [ ] Update `DESIGN.md` to describe Stage instead of the old look
- [ ] `npx vitest run`, `npx tsc --noEmit -p .`, `npm run build`

Give each page group its own CSS file under `src/styles/pages/`, imported from `global.css`.
