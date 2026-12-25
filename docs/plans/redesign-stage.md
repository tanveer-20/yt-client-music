# Redesign plan: Stage

Branch: `redesign-stage`. `main` deploys to production, so do not merge or push there until the owner says so.

## Handoff: continue from here

**For the next session (Claude Duet or any other).** Work on the branch `redesign-stage`. Read this file first; it is the whole brief. Continue at "What is left", in order, and tick items off here as you finish them. Commit to this branch. Do not push or merge to `main` or `rewrite`: `main` deploys the live site, and the owner has not approved the redesign going live.

### Done

- Shared design: tokens, light and dark palettes, Google Sans Flex, buttons, song rows, shelves, search capsule, form fields (`.field`), group cards (`.surface`), song menu, dialogs, toast.
- Top menu with the account menu; phone tab bar with the More sheet.
- Home stage, and the same stage on album, artist and playlist pages.
- Player capsule, phone mini player, full-screen player, queue and lyrics panels.
- Search: sticky search box, top result beside the songs, recent searches, genre tiles; previous and next buttons on every cover rail.
- Library: segmented control, first six songs per list with "See all". Local playlists are on the stage.
- Every page already uses the new colours and type, but most page *layouts* are still the old ones.

### What is left

- [x] Replay, Account, Settings, nerd stats
- [x] Listen together, Connections, Add-ons, Extension, Spotify, Discord, Not found
- [x] Use the shared `SegmentedControl` (`src/components/common/`) in Settings and Replay; make a shared switch
- [x] Library: show playlists as a grid of covers instead of rows
- [x] Remaining middle dots between facts (search for `·` in `src/pages`)
- [x] Remove unused code: `HomeSkeleton`; old header classes in `DetailSkeleton` (`detail-head`, `detail-art`) need the stage shape
- [ ] **Start here:** Check 1440, 900, 390 and 320px in light and dark, 200% zoom, keyboard order, reduced motion. Every page is built; none of the pages from Replay on has been looked at in a browser yet.
- [x] Rewrite `DESIGN.md` for Stage; it still describes an older look
- [x] `npx vitest run`, `npx tsc --noEmit -p .`, `npm run build`

### Checked so far

Type check clean, 220 of 220 unit tests pass and the production build works, after every page was rebuilt. Not yet looked at in a browser: Replay, Account, Settings, Listen together (the in-party view needs a party server), Connections, Add-ons, Extension, Spotify, Discord, Not found and the Library cover grid. Also not checked: the browser regression tests, 320px, zoom, Android, Safari, Firefox.

### Decisions to confirm with the owner

- Listen together's party queue uses song-row styling, not `TrackList`: `TrackList` rows play the song on your own device, which would fight the party's sync for guests.
- Listen together renamed some words the regression tests may look for: "Start or join" is now "Start a party" and "Join with a code"; "Host: X" is now "Hosted by X".
- Not found keeps the button words "Go home" so its accessible name does not change.
- Spotify's matched songs now use `TrackList`, so the Spotify title and artist under each song are gone.
- Account does not yet have library back up and restore; that would be new behaviour, not a visual change.

### Good to know

- The regression tests in `bugs/regression` are on the owner's PC only (Git ignores `bugs/`). Two of them look for the old `.sidebar`; they need `.top-nav`.
- YouTube often refuses searches from cloud machines, so use `scripts/ui/shots.mjs` to see pages.
- Medium and low bugs from the QA report are postponed by the owner. Do not mix them into this branch.
- `--art-key-*` (the accent from the cover) is set in `src/lib/tint.ts` by `CoverAccent`; `pageLamp` in `src/state/ui.ts` is the page cover's colour.
- Commit messages follow `type(scope): summary`.

## The brief

The owner asked for a full UI redesign: modern, more professional, inspired by Apple's Human Interface Guidelines and Google's Material 3. They chose the direction called **Stage** from three samples and rejected **Tonal** (whole app tinted by the cover). Medium and low bugs from the QA report are out of scope for now.

## Where the inspiration comes from

Take ideas from these, not copies: no Apple or Google logos, icons or product names in the app.

**Apple design** (https://developer.apple.com/design/ and the Human Interface Guidelines, https://developer.apple.com/design/human-interface-guidelines/)

| Idea | How Stage uses it |
| --- | --- |
| Materials: glass is for controls that float above content, used sparingly | Only the top menu, player and tab bar are glass |
| Tab bars: short labels, always visible, navigation only; a mini player sits above | Phone tab bar and mini player |
| Large titles and a clear text scale | Page titles, stage titles |
| 44pt touch targets; 4.5:1 text contrast | Sizes and colours in `tokens.css` |
| Dark mode: base and raised surfaces | `pageBG`, `opaqueShelfBG`, `elevatedBG` |
| Motion is brief and respects Reduce Motion | All animations have a reduced-motion rule |
| Apple Music: cover-led player, cover shrinks when paused | Full-screen player |
| Grouped lists | Settings and Account layouts |

**Google Material 3** (https://m3.material.io, values from https://github.com/material-components/material-web)

| Idea | How Stage uses it |
| --- | --- |
| Dynamic colour: the accent comes from a picture | `--keyColor` comes from the cover |
| Expressive shape: buttons change shape with state | Play button: round when paused, squarer when playing |
| Shape scale: corners grow with size (4, 8, 12, 16, 28) | Radius tokens |
| Selected item sits on a filled pill | Top menu, tab bar, segmented control |
| Google Sans Flex, wider for headlines | The app's one typeface |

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

## Rules for every page

1. Keep all behaviour, routes, stored data and accessible names. This is a visual change; the regression tests find controls by their labels.
2. Use the tokens. No hex colours, pixel font sizes or `rounded-*` classes in page files.
3. Group related controls on a `.surface` (tone, no outline). Do not put a surface inside a surface.
4. One primary button per view. Everything else is `.secondary-btn` or `.icon-btn`.
5. Songs always use `TrackList`; covers always use `ShelfView` or a grid of `Lockup`. Do not make new versions.
6. Loading uses a skeleton in the shape of the real content. Empty pages say what to do and offer the button that does it.
7. Phones come first for order: the main action is reachable without scrolling. Rows stack; nothing scrolls sideways except cover rails.
8. Separate facts with space or their own column, not with middle dots or dashes.

## Page by page

### Home (built)
Stage with the current song, "Up next" on windows 1100px and wider, then cover rails. With no history: greeting and rails. On phones the mini player hides while the stage is in view.

### Search (built)
Large title, then one tall search capsule that stays at the top while results scroll. Before typing: recent searches as chips, recently played, then genres as a tidy grid of `.surface` tiles (2, 3 and 4 columns). Results: the top result as a wide surface with a 120px cover and Play, beside the first four songs on desktop and above them on phones; then songs, albums, artists (round), playlists, videos.

### Album, artist, playlist
Already on the stage through `DetailHeader`. Primary action is Play; Shuffle is secondary. Facts (year, song count, length) are separate items. Album rows drop the cover and show the track number; playlist rows keep covers. Artist: stage with a round cover, top songs, then rails.

### Library
Title, then a segmented control: All, Favourites, Recently played, Playlists. "All" shows playlists as covers first, then favourites and recent, each with "See all". Listening totals become one quiet line, not cards.

### Local playlist
Same stage as other playlists, lit by its first song's cover. Rename and Delete sit in a "More" menu; Delete still asks first.

### Song menu and dialogs
Menu: `--elevatedBG`, `--shadow-popover`, 14px radius, 44px rows on phones. Dialogs: 28px radius, title, one sentence, actions right-aligned on desktop and full width on phones. On phones a dialog rises from the bottom.

### Queue and lyrics (built)
Floating panel on the right; a sheet on phones. Lyrics at 24px bold with the current line white and the rest dimmed but readable.

### Full-screen player (built)
Desktop: cover left, controls right. Phones: the cover runs to the edges and fades into its colour. The cover shrinks a little while paused.

### Replay
The one page that may be bold besides the stage. Lead with minutes listened as a very large number and one plain sentence under it. Then the activity chart (one colour, the accent; axis labels; readable values), top songs as rows with rank, top artists and albums as covers sized by rank. Period switch is a segmented control. Share and import/export go in the page's action row.

### Listen together
Before joining: two clear choices side by side, "Start a party" and "Join with a code", with a large code field that submits on Enter. In a party: the code in large type with Copy, who is here as avatars with names, the shared song on a stage, then the party queue. Host-only controls are hidden from guests, not greyed out.

### Connections
A list of services, each with icon, one-line purpose, state in words ("Connected as …", "Not connected") and one button. Spotify, Discord, Extension and Add-ons pages share one layout: title, state surface at the top, then the steps or controls, then the privacy note.

### Account
Three surfaces: YouTube account (state and Connect or Disconnect), Your library on this device (counts, back up, restore), Local playlists (create, open). Risky actions are last and use `--systemRed` text.

### Settings
Grouped list in the style of system settings, 720px wide: Playback, Appearance, Interface, Keyboard shortcuts, Advanced. One row per setting: label and help on the left, control on the right, thin divider between rows only. Theme is a segmented control. Saved changes apply at once.

### Not found
Title, one sentence, "Go to Home" and "Search".

## Order of work

1. Check the shared design on all sizes and fix what is off.
2. Shared pieces: song rows, lockups, menu, dialogs, segmented control, switch, form fields.
3. Four page groups, which can be done at the same time because they share no files: Search and rails; Library, local playlist and dialogs; Replay, Account and Settings; Listen together and Connections pages.
4. One pass over the whole app for consistency, then accessibility (keyboard order, focus ring, contrast, 200% zoom, reduced motion).
5. Tests, build, and update `DESIGN.md`.

## Checking the look

`npm run dev`, then `scripts/ui/shots.mjs` takes every page on desktop, tablet and phone from saved replies, and reports pages that scroll sideways. YouTube is not needed.

Give each page group its own CSS file under `src/styles/pages/`, imported from `global.css`.
