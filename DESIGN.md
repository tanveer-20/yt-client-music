---
name: Rem
description: Stage. A music player where the cover of what you play lights one large header and gives the app its accent; everything else is calm and neutral, and only the floating controls are glass.
colors:
  page-light: "#f4f4f6"
  surface-light: "#ffffff"
  elevated-light: "#ffffff"
  text-light: "#17171a"
  accent-light-default: "#b3261e"
  red-light: "#c0271b"
  green-light: "#1f7a3d"
  page-dark: "#101012"
  surface-dark: "#1c1c20"
  elevated-dark: "#2a2a2f"
  text-dark: "#f4f4f6"
  accent-dark-default: "#ff7a6b"
  red-dark: "#ff7a6b"
  green-dark: "#5fcf82"
  stage-base: "#1c1c20"
  on-stage: "#ffffff"
typography:
  family: "'Google Sans Flex Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
  stage-title: "700 clamp(40px, 6.4cqw, 88px) / 1.02, font-stretch 112%"
  page-title: "700 clamp(32px, 3.4vw, 44px) / 1.08, font-stretch 108%"
  header-emphasized: "700 40px / 44px"
  large-title-emphasized: "700 28px / 34px"
  title-1-emphasized: "650 22px / 28px"
  title-2-emphasized: "650 18px / 24px"
  title-3-emphasized: "600 15px / 20px"
  body: "450 15px / 21px"
  body-tall: "550 15px / 21px"
  callout: "450 14px / 19px"
  footnote: "450 13px / 18px"
  caption-2: "550 12px / 16px"
rounded:
  artwork-small: "10px"
  control: "12px"
  track-row: "14px"
  artwork-medium: "16px"
  artwork-large: "20px"
  group: "22px"
  panel: "28px"
  stage: "36px (30px on phones)"
  pill: "1000px"
layout:
  page-max: "1360px"
  gutter: "40px, 28px under 1100px, 20px under 768px"
  page-top: "104px (safe area + 28px on phones)"
  top-nav-height: "52px"
  player-pill-height: "68px"
  mini-player-height: "60px"
  tab-bar-height: "64px"
  side-panel-width: "392px"
motion:
  spring-smooth: "duration 0.5s, bounce 0 (settles in 753ms)"
  spring-snappy: "duration 0.5s, bounce 0.15 (settles in 723ms)"
  spring-bouncy: "duration 0.5s, bounce 0.3 (settles in 836ms)"
  spring-quick: "duration 0.3s, bounce 0 (settles in 483ms)"
  duration-quick: "0.18s"
---

# Rem design: Stage

This is the lasting reference for anyone building or changing a page in Rem. The values here come from the CSS in `src/styles/`. If this file and the CSS ever disagree, the CSS wins; then fix this file.

## Who it is for

People who want a calm, ad-free music player that feels at home on a desktop and on a phone. They come to search, play, queue and keep their music. The design gets out of the way and puts the song they are playing first.

## The idea

- **One loud thing: the stage.** A cover, blurred until only its colours are left, lights a full-width header with a very large white title. Home shows the current song (or the last one played) with "Up next" beside it. Album, artist and playlist pages show their own cover.
- **Everything else is neutral.** Grey page, white or dark grey surfaces, dark or light text. Nothing competes with the stage.
- **The accent comes from the cover.** The primary button, progress, the focus ring and the playing song take their colour from the art.
- **Glass is only for controls that float.** The top menu, the player and the phone tab bar. Never on content.

## Where the inspiration comes from

Stage takes ideas from Apple's Human Interface Guidelines (https://developer.apple.com/design/human-interface-guidelines/) and Google's Material 3 (https://m3.material.io). Ideas, not copies: the app never shows Apple or Google logos, icons or product names.

| From | Idea | How Stage uses it |
| --- | --- | --- |
| Apple | Glass is for controls that float above content, used sparingly | Only the top menu, player and tab bar are glass |
| Apple | Tab bar with short labels, always visible, a mini player above it | Phone tab bar and mini player |
| Apple | Large titles and a clear text scale | Page titles and stage titles |
| Apple | 44pt touch targets, 4.5:1 text contrast | Sizes and colours in `tokens.css` |
| Apple | Base and raised surfaces in dark mode | `--pageBG`, `--opaqueShelfBG`, `--elevatedBG` |
| Apple | Brief motion that respects Reduce Motion | Every animation has a reduced-motion rule |
| Apple | Cover-led player; the cover shrinks when paused | Full-screen player |
| Apple | Grouped lists | Settings, Account and nerd stats |
| Material 3 | Dynamic colour: the accent comes from a picture | `--keyColor` comes from the cover |
| Material 3 | Expressive shape: buttons change shape with state | Play button is round when paused, squarer when playing |
| Material 3 | Shape scale: corners grow with size | Radius tokens |
| Material 3 | The selected item sits on a filled pill | Top menu, tab bar, segmented control |
| Material 3 | Google Sans Flex, wider for headlines | The app's one typeface |

## Colour

All colours are custom properties in `src/styles/tokens.css`. Pages use the tokens, never hex values. The theme is System, Light or Dark; System follows the device. The stored theme sets `data-theme` on `<html>` before first paint.

### Neutrals

| Role | Token | Light | Dark |
| --- | --- | --- | --- |
| Page | `--pageBG` | `#f4f4f6` | `#101012` |
| Behind the page | `--roomBG` | `#ececef` | `#0a0a0c` |
| Surface (groups, panels, search box) | `--opaqueShelfBG` | `#ffffff` | `#1c1c20` |
| Raised (menus, dialogs, toast) | `--elevatedBG` | `#ffffff` | `#2a2a2f` |
| Text | `--systemPrimary` | `#17171a` | `#f4f4f6` |
| Secondary text | `--systemSecondary` | `#17171ab8` (72%) | `#f4f4f6b3` (70%) |
| Tertiary text | `--systemTertiary` | `#17171a9e` (62%) | `#f4f4f694` (58%) |
| Hover fill | `--systemQuaternary` | `#17171a1f` (12%) | `#f4f4f61f` (12%) |
| Quiet fill (secondary button, field) | `--systemQuinary` | `#17171a0f` (6%) | `#f4f4f60f` (6%) |
| Row hover | `--tracklistHoverColor` | `#17171a0d` (5%) | `#f4f4f60d` (5%) |
| Divider | `--labelDivider` | `#17171a14` (8%) | `#f4f4f617` (9%) |
| Placeholder art | `--genericJoeColor` | `#dedee3` | `#2a2a2f` |
| Scrim behind dialogs | `--modalScrimColor` | `#17171a73` (45%) | same |

**Surfaces stack by brightness:** page, then surface, then raised. In dark mode each layer is lighter than the one under it (`#101012`, `#1c1c20`, `#2a2a2f`). In light mode the page is grey and surfaces are white; raised things also get `--shadow-popover`. Never put a surface inside a surface.

### Accent

| Token | Light default | Dark default | Use |
| --- | --- | --- | --- |
| `--keyColor` | `#b3261e` | `#ff7a6b` | Primary button, progress, focus ring, playing song, switch on |
| `--keyColor-rollover` | `#97201a` | `#ff978b` | Hover |
| `--keyColor-pressed` | `#7d1a15` | `#f05a49` | Pressed |
| `--onKeyColor` | `#ffffff` | `#141416` | Text and icons on the accent |

The defaults show only until a cover is known. `CoverAccent` reads the playing cover and `src/lib/tint.ts` sets `--art-key-light*` and `--art-key-dark*`: a deep tone (36% lightness) for the light theme and a light, vivid tone (66%) for the dark theme. Grey covers give a silver accent. `--keyColor` is registered with `@property`, and `:root` transitions it over `--duration-accent`, so the accent crossfades to a new cover. With reduced motion it changes at once.

Accent rules:

- Use the accent for what acts or what is live: the one primary button, progress, the focus ring, the playing song, a switch that is on.
- Do not use it for large fills, headings or decoration.
- **Never use colour alone for state.** The playing row also gets a heavier title, a switch moves its thumb, a selected segment sits on a filled pill, an error has an icon and words.

### Status colours

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--systemRed` | `#c0271b` | `#ff7a6b` | Risky actions (`.danger-btn`), errors (`.inline-alert`) |
| `--systemGreen` | `#1f7a3d` | `#5fcf82` | The "working" icon in `.status-line` |
| `--systemBlue` | `#1b62b5` | `#7db4ff` | Defined, not used by shared components |

### On the stage and in the full-screen player

A stage is always dark, whatever the theme: `#1c1c20` under the blurred cover, with a 30% black layer on top. Inside `.stage` the text tokens are redefined to white and `--keyColor` is white, so the primary button there is white with dark text. The full-screen player, and side panels opened over it, do the same.

### Extra preferences

- `prefers-contrast: more` makes glass solid, raises secondary text and strengthens dividers.
- `prefers-reduced-transparency: reduce` turns `.glass` and the More menu into a plain `--elevatedBG` fill.

**Liquid Glass.** Floating controls use Apple's clear Liquid Glass variant: almost no blur, a 35% layer for contrast (`--clearGlassTint`), a bright rim (`--clearGlassRim`) and edges that bend what is behind them. `Lens.tsx` builds that bend as an SVG displacement filter sized to each control. The same filter holds highlights back in the dark theme and lifts shadows in the light one, so labels keep at least 4.5:1 over any cover. The current page is a second, thinner piece of glass (`--clearGlassSelection`), not a solid fill. The More menu blurs a little more (`--lens-blur`), because its rows sit over other text. Only Chromium can bend a backdrop, so Safari and Firefox keep the frosted glass (`--glassMaterialBackground`, `--glassMaterialBackdropFilter`, `--glassSheen`, `--glassRim`). Asking for more contrast or less transparency also turns the clear glass off.

## Type

One family: **Google Sans Flex**, variable, loaded from `@fontsource-variable/google-sans-flex/wdth.css` in `src/main.tsx`. Every style is a `font` shorthand token in `tokens.css`. Use the token or the `t-*` helper class, never a pixel size in a page file.

| Style | Value | Helper class | Use |
| --- | --- | --- | --- |
| Stage title | `700 clamp(40px, 6.4cqw, 88px) / 1.02`, stretch 112% | `.stage-title` | The stage only. Long titles step down to 56px and 40px at most; 44px, 32px and 25px on phones |
| Page title | `--header-emphasized` at `clamp(32px, 3.4vw, 44px)`, stretch 108% | `.page-title` | First line of a page without a stage |
| `--header-emphasized` | `700 40px / 44px` | `.t-header` | Big headers |
| `--large-title-emphasized` | `700 28px / 34px` | `.t-large-title` | Large numbers (`.fact-value`) |
| `--title-1-emphasized` | `650 22px / 28px` | `.t-title-1` | Shelf, panel and dialog titles |
| `--title-2-emphasized` | `650 18px / 24px` | `.t-title-2` | Group and section titles, empty state headings |
| `--title-3-emphasized` | `600 15px / 20px` | `.t-title-3` | Button labels |
| `--body` | `450 15px / 21px` | `.t-body` | Body text |
| `--body-emphasized` | `600 15px / 20px` | `.t-body-em` | Setting labels, lockup titles |
| `--body-tall` | `550 15px / 21px` | | Song titles in rows |
| `--callout` | `450 14px / 19px` | `.t-callout` | Artists, facts, durations, toast |
| `--callout-medium` | `550 14px / 19px` | | Nav links, menu items |
| `--callout-emphasized` | `600 14px / 19px` | `.t-callout-em` | Segments, toast action |
| `--footnote` | `450 13px / 18px` | `.t-footnote` | Help under a setting, notes |
| `--caption-2` | `550 12px / 16px` | `.t-caption` | Tab bar labels; the smallest text in the app |

Rules:

- **Body is 15px. Nothing is under 12px.**
- Large titles are wider (`font-stretch` 108% to 112%) and tightly tracked (about -0.03em).
- Numbers that change or line up (times, counts, track numbers) use `font-variant-numeric: tabular-nums` (`.tabular`).
- Text fields use 16px so phones do not zoom in on focus.
- Sentence case everywhere. No all-caps labels.

## Shape

Corners grow with the size of the thing they round.

| Token | Value | Use |
| --- | --- | --- |
| `--radius-artwork-small` | 10px | Covers in song rows |
| `--radius-control` | 12px | Small controls; menu items use 12px too |
| `--radius-track-row` | 14px | Song rows; link sheet rows and text fields also use 14px |
| `--radius-artwork-medium` | 16px | Lockup covers, skeletons, the stage cover on phones |
| `--radius-artwork-large` | 20px | The stage cover |
| `--radius-group` | 22px | `.surface`, link sheets, toast |
| `--radius-panel` | 28px | Dialogs, side panels; the full-screen cover uses 28px too |
| `--radius-stage` | 36px, 30px on phones | The bottom corners of the stage |
| `--radius-pill` | 1000px | Buttons, nav, player, tab bar, segments, search box, chips |

Controls are capsules. Artists are round (`.round`). The play button changes shape with state, round when paused and squarer when playing:

| Where | Size | Paused radius | Playing radius |
| --- | --- | --- | --- |
| Stage (`.stage-play`) | 64px | 32px | 20px |
| Player (`.player-btn.play`) | 48px | 24px | 16px |
| Full-screen player | 84px | 42px | 28px |

The plan lists the scale as 10, 16, 20, 22, 28, 36px. The CSS also uses 12px and 14px, and the song menu is 18px where the plan said 14px. This file follows the CSS.

## Layout and spacing

| Token | Value |
| --- | --- |
| `--page-max` | 1360px of content |
| `--body-gutter` | 40px; 28px under 1100px; 20px under 768px |
| `--page-top` | 104px, room for the floating top menu; on phones the top safe area plus 28px |
| `--top-nav-height`, `--top-nav-offset` | 52px, 16px from the top |
| `--player-pill-height`, `--player-bottom-offset` | 68px, 20px from the bottom (14px on phones) |
| `--mini-player-height` | 60px |
| `--tab-bar-height` | 64px |
| `--side-panel-width` | 392px |

Breakpoints: **phone** under 768px (`max-width: 767px`) and **narrow** under 1100px, where the stage's "Up next" column and the player's extra controls hide. A few parts use their own: search columns stack under 1000px and song rows tighten under 640px.

The frame:

- `.page-scroll` is the scroll container and a size container, so `cqw` units follow the content width. Its bottom padding keeps the player off the last row.
- `.page` centres content at `--page-max` with the gutter on both sides.
- A page that opens with a stage puts `<Stage>` or `<DetailHeader>` first inside `.page`. The page then drops its top padding and the stage runs edge to edge under the top menu.
- Other pages start with `<h1 className="page-title">`. Settings, Account and nerd stats add `.narrow-page` (720px).

There are no spacing tokens yet; components set their own. Keep to these steps: 4, 8, 12, 16, 20, 24, 32, 40px. Common gaps: 40px between shelves, 32px between groups (28px on phones), 36px under a stage (28px on phones), 20px between covers in a rail (14px on phones). Separate facts with space or their own column, never with middle dots or dashes.

## Motion

Springs, after Apple's motion model: a spring has a perceptual duration and a bounce, from which stiffness is (2π/duration)² and damping 4π(1 − bounce)/duration. The presets match SwiftUI's `.smooth`, `.snappy` and `.bouncy`. In CSS each spring is a `linear()` curve of its whole settle, so always pair a curve with its duration token. Gestures use the same springs from `src/lib/spring.ts`, which plays them as Web Animations on transform or translate (compositor only, at the display's refresh rate) and starts them at the finger's speed.

| Token | Spring | Use |
| --- | --- | --- |
| `--spring-smooth`, `--spring-smooth-duration` | 0.5s, bounce 0 | Panels, sheets, the full-screen player, page changes. `--ease-out-panel` and `--duration-panel` point here |
| `--spring-snappy`, `--spring-snappy-duration` | 0.5s, bounce 0.15 | Menus growing from their button, segmented selection, the next cover arriving |
| `--spring-bouncy`, `--spring-bouncy-duration` | 0.5s, bounce 0.3 | The tab bar's selection pill |
| `--spring-quick`, `--spring-quick-duration` | 0.3s, bounce 0 | Presses, fades, colour, exits. `--ease-out-soft` and `--global-transition` point here |
| `--duration-accent` | 1.2s | The accent crossfade to a new cover |

What moves: drags follow the finger 1:1 and are interruptible; on release the spring starts at the finger's speed, so a flick carries through. The full-screen player is a sheet on phones: it rises from the bottom and drops back when you swipe it down. The cover follows a sideways swipe, leaves in that direction and the next cover springs in from the other side. Menus grow from the button that opened them (scale 0.86 to 1), the tab and segment pills slide between items, the cover steps back to 92% while paused, buttons press to 0.94 to 0.97, and the heart pops once when you like a song.

No fade-in on page load. Content appears at once.

**Reduced motion.** Every animation and transition has a rule under `prefers-reduced-motion: reduce` that turns it off: skeleton shimmer, smooth scrolling, the stage light, the play button's shape, the player dock, menus, sheets, toast, panels, the full-screen player, segments, switches and artwork fades. State still changes; it just does not move. Any new animation needs the same rule.

## Shared components

Use these. Do not make new versions.

### Buttons

| Class | Looks like | When |
| --- | --- | --- |
| `.primary-btn` | Accent pill, at least 44px tall | The one main action of a view, such as Play. **One per view.** On a stage it is white with dark text |
| `.secondary-btn` | Quiet grey pill, at least 44px tall | Every other labelled action: Shuffle, See all, Try again |
| `.icon-btn` | Round, no fill until hover. 36px; `.icon-btn.lg` is 44px; 48px on a stage and in the full-screen player | Actions with a clear icon and an `aria-label` |
| `.danger-btn` | Red text, added to a secondary button | Risky actions. Always last, never the primary button |
| `.stage-play` | 64px white button that changes shape | Play on a stage |

The default `.icon-btn` is 36px, under the 40px desktop target. Use `.lg` where a button stands alone or will be tapped, and leave space around small ones.

### Surfaces and grouped lists

- **`.surface`:** a group of related controls or facts on `--opaqueShelfBG` with `--radius-group`. Separated by tone, no outline. Never nest one inside another.
- **Grouped list** (Settings, Account, nerd stats), styled in `src/styles/pages/settings.css`:
  - `.group` holds a `.group-title`, then `.surface.group-list` with the rows, then an optional `.group-note`.
  - `.setting-row`: label and help (`.setting-text`, `.setting-label`, `.setting-help`) on the left, the control or a `.setting-value` on the right. At least 64px tall, with a thin divider between rows only.
  - `.setting-row.stacked` puts a slider or field under its label. `.setting-row.wraps` lets a wide control drop under its label on phones.
  - `.fact-row` shows a few large numbers side by side.
  - `.inline-alert` is an error the person can act on. `.status-line` shows a state with an icon and words.
  - `.disclosure` tucks advanced controls behind a summary row.

### SegmentedControl

`src/components/common/SegmentedControl.tsx`. One choice out of a few short ones, all visible at once: the theme, the Library view, the Replay period. Props: `label` (for screen readers), `options`, `value`, `onChange`. Each segment is a button with `aria-pressed`, inside a `role="group"`. The selected one sits on a filled pill (`--segmentedControlSelectedBG`: white in light, `#46464d` in dark) with a small shadow. Segments are 38px tall. On phones the control fills the width and the segments share it. Use it for two to five short options; for more, use a list.

### Switch

`src/components/common/Switch.tsx`. An on/off setting that applies at once. A `button` with `role="switch"` and `aria-checked`, named by `label`. The track is 50 by 30px and the hit area reaches 44px. Off is `--systemGray4`, on is the accent, and the thumb moves right, so the state never rests on colour alone. Put it at the right end of a `.setting-row`.

### Text fields

- **`.field`:** at least 46px tall, 14px radius, quiet fill, 16px text. The border turns the accent on focus. Use it for every text input.
- **`.reveal-field`** wraps a field with a Show button for secret values.
- **`.search-field`** (`SearchField.tsx`): the 52px search capsule.

### Songs and covers

- **`TrackList`** (`src/components/music/TrackList.tsx`) for every list of songs. Rows are at least 60px with a 14px radius and show a 44px cover (`showArtwork`) or a track number. The whole row plays through one real button underneath; the like and "…" buttons sit above it. The playing row gets an accent tint, an accent title and a heavier weight. On phones the duration and extra buttons hide; the "…" menu stays.
- **`Lockup`** (`Lockups.tsx`) for one cover with a title and subtitle. A Play button appears on hover or focus. Artists are round.
- **`ShelfView`** (`ShelfView.tsx`) for a titled rail of lockups that scrolls sideways, with previous and next buttons on pointer devices. Rails are the only things that scroll sideways. For a grid of covers, lay `Lockup`s out in a CSS grid.

### Stage and DetailHeader

- **`Stage`** (`src/components/music/Stage.tsx`): the full-width header of a page about one thing. Props: `title`, `artwork`, `round`, `subtitle`, `facts` (each fact its own element), `description`, `actions`, `aside`. Place it first in `.page`. Home uses it through `NowStage`.
- **`DetailHeader`** (`DetailHeader.tsx`): the stage for album, artist and playlist pages. It adds the kind as the first fact and tints the page from the cover. Primary action is Play; Shuffle is secondary.

Everything on a stage is white. Long titles shrink on their own (`titleLength`). On phones the stage stacks: cover, title, facts, actions.

### Dialogs

`Dialog` (`src/components/common/Dialog.tsx`) uses the browser's own `<dialog>`, so focus stays inside and Escape closes it. It is 420px wide with a 28px radius on `--elevatedBG` over a scrim, and always has a Close button. Content is a title, one sentence, then the actions, aligned right. On phones it sits at the bottom of the screen, above the safe area. Use it for confirmations, such as Delete, and small forms.

The plan asks for full-width actions on phones; there is no shared style for that yet.

### Menus

- **Song menu** (`TrackMenu`, `.track-menu`): `--elevatedBG`, `--shadow-popover`, 18px radius, rows at least 42px (`.track-menu-item`), a divider between groups. Grows from the button that opened it. Arrow keys move, Escape closes and returns focus to the button.
- **Link menus** (`.link-sheet`): the account menu on desktop and the More sheet on phones. 22px radius, rows at least 46px.

### Toast

`NoticeToast` (`.notice-toast`): a short message above the player on `--elevatedBG`, with one action in accent text. One sentence: what happened and, if needed, the action that undoes or fixes it.

### Empty, loading and error states

From `src/components/common/States.tsx`:

- **`EmptyState`:** an icon, a short heading, one sentence that says what to do, and the button that does it.
- **`ErrorState`:** says what failed in plain words and offers "Try again".
- **`LoadingState`:** a spinner and a label. Prefer a skeleton.

### Skeletons

`src/components/common/Skeletons.tsx`: `ShelfSkeleton`, `DetailSkeleton`, `ListSkeleton`. A skeleton has the shape of the real content, uses `--skeleton-fill` with a shimmer, and stops shimmering under reduced motion.

### Navigation and player

- **Top menu** (`.top-nav`, desktop): a glass capsule centred at the top. The current page sits on a thinner glass pill, or a filled one where the glass is frosted. The round account button opens the account menu.
- **Tab bar** (`.tab-bar`, phones): a glass capsule of four items with short labels. The current tab sits on a lighter glass pill that slides on a bouncy spring. The fourth opens the More menu, a glass panel that grows from the tab over a dimmed page.
- **Player** (`.player-pill`): a glass capsule at the bottom. On phones it is the 60px mini player above the tab bar, with a 2px progress line. On Home it hides while the stage is in view.
- **Full player, phones**: the covers before and after sit beside the current one and follow the finger; the song changes once the new cover has landed. Timed lyrics run between the cover and the title (`.live-lyrics`): the sung line is white, its neighbours are dimmed, and a tap opens the full lyrics. A song without timed lyrics leaves the space empty.
- **Full-screen player:** cover on the left and controls on the right on desktop; on phones the cover runs to the edges. Always dark.
- **Side panels** (queue, lyrics): a floating panel on the right, a sheet on phones. Lyrics are 19px bold, the current line at full strength and the rest at 42%. The plan said 24px; the CSS uses 19px.

## Accessibility

- **Targets.** At least 40px on desktop and 44px on phones. Primary and secondary buttons are 44px, player buttons 40px (44px on phones), and the switch's hit area 44px. See the `.icon-btn` note above.
- **Contrast.** Text is at least 4.5:1. From the tokens: tertiary text is about 4.8:1 on the light page and 6.3:1 on the dark page, secondary text is higher, and the default accents are about 6:1 (light) and 7.5:1 (dark).
- **Focus.** Everything focusable shows `outline: 2px solid var(--keyColor)` with a 2px offset on `:focus-visible`. Song rows draw it inside the row. Never remove it.
- **Keyboard.** Everything works with the keyboard in reading order. Song rows are real buttons. Dialogs keep focus inside and close on Escape. Menus close on Escape and return focus. Shortcuts are listed in Settings.
- **Names.** Icon buttons have an `aria-label`. Toggles use `aria-pressed`, or `role="switch"` with `aria-checked`. Keep existing accessible names when restyling; the regression tests find controls by them.
- **Not colour alone.** State always has a second sign: shape, position, weight, an icon or words.
- **Safe areas.** On phones the page, stage, tab bar, player, sheets, toast and dialogs pad for `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`.
- **Zoom and reflow.** Pages work at 200% zoom and 320px wide, with nothing scrolling sideways except cover rails.
- **Preferences.** Respect reduced motion, more contrast and reduced transparency.

## Words

- Plain words, short sentences, sentence case, active voice.
- Buttons say what they do: "Play", "Add to playlist", "Go to Home".
- Errors say what happened and what to do next: "That didn't load. Try again."
- States are words, not only colours or icons: "Connected as …", "Not connected".
- Empty pages say what to do and offer the button that does it.
- No middle dots or dashes between facts; give each fact its own element.

## Rules for every page

1. Keep all behaviour, routes, stored data and accessible names. Restyling is a visual change.
2. Use the tokens. No hex colours, pixel font sizes or `rounded-*` classes in page files.
3. Group related controls on a `.surface` (tone, no outline). Never a surface inside a surface.
4. One primary button per view. Everything else is `.secondary-btn` or `.icon-btn`.
5. Songs always use `TrackList`; covers always use `ShelfView` or a grid of `Lockup`.
6. Loading uses a skeleton in the shape of the real content. Empty pages say what to do and offer the button that does it.
7. Phones come first for order: the main action is reachable without scrolling. Rows stack; nothing scrolls sideways except cover rails.
8. Separate facts with space or their own column, not with middle dots or dashes.
9. Never add all-caps labels, a hairline between every row of a page, a bordered card round every section, glass on content, gradient text or a fade-in on page load.
10. Every animation gets a reduced-motion rule.

## Where things live

| Part | File |
| --- | --- |
| Colours, type, radii, layout sizes, motion, z-index | `src/styles/tokens.css` |
| Base styles, buttons, lockups, rails, song rows, slider, segments, switch, fields, menus, dialogs, toast, empty states, skeletons | `src/styles/global.css` |
| Page frame, glass, top menu, tab bar, link menus | `src/styles/shell.css`, `src/shell/TopNav.tsx`, `TabBar.tsx`, `Lens.tsx`, `navLinks.ts` |
| Stage | `src/styles/stage.css`, `src/components/music/Stage.tsx`, `NowStage.tsx`, `DetailHeader.tsx` |
| Player, full-screen player, side panels | `src/styles/player.css`, `src/shell/PlayerBar.tsx`, `FullScreenPlayer.tsx`, `UpNext.tsx`, `LyricsPanel.tsx` |
| Grouped lists (Settings, Account, nerd stats) | `src/styles/pages/settings.css` |
| Other page groups | `src/styles/pages/*.css`, each imported from `global.css` |
| Shared controls | `src/components/common/`: `SegmentedControl`, `Switch`, `Dialog`, `States`, `Skeletons`, `Artwork` |
| Songs and covers | `src/components/music/TrackList.tsx`, `TrackMenu.tsx`, `Lockups.tsx`, `ShelfView.tsx` |
| Accent from the cover | `src/shell/CoverAccent.tsx`, `src/lib/tint.ts`; the page cover's colour is `pageLamp` in `src/state/ui.ts`, set through `src/hooks/usePageTint.ts` |
| The redesign brief and what is left | `docs/plans/redesign-stage.md` |

To see every page on desktop, tablet and phone without YouTube, run `npm run dev`, then `scripts/ui/shots.mjs`.
