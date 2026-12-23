# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npx expo start` — Start the Expo dev server
- `npx expo start --ios` — Start and open in iOS Simulator
- `npx expo start --web` — Start and open in browser
- `npx expo run:ios` — Build and run native iOS build
- `npx expo run:android` — Build and run native Android build

- `npm run typecheck`: TypeScript, must be clean
- `npm test`: rules tests in `tests/`, on the real `gameReducer` with seeded shuffles, about a second
- `npm run build:web`: production web build into `dist/`

No linter is configured. Run all three before opening a PR.

## Tech Stack

- Expo SDK 54, React Native 0.81, React 19, TypeScript (strict mode)
- expo-router v6 (file-based routing in `app/`)
- react-native-reanimated v4 for card flip animations
- expo-haptics for tactile feedback (guarded with Platform.OS !== "web")
- react-native-svg for suit icons, expo-font with Big Shoulders Display and Barlow from `assets/fonts` (keep them there: Cloudflare Pages drops assets built under a `node_modules` path)
- Firebase Realtime Database for multiplayer sync
- State management: React Context + useReducer (no external state library)
- Entry point: `"main": "expo-router/entry"` in package.json

## Project Structure

```
app/                          # Screens (expo-router file-based routing)
├── _layout.tsx               # Fonts, providers, DrinkNotice overlay
├── index.tsx                 # Home: one phone or own phones
├── players.tsx               # One-phone setup: names, drinks or dares
├── join.tsx                  # Own phones: join a room or start one (?room=CODE)
├── host.tsx                  # Lobby, for the host and guests
├── settings.tsx              # Amounts per round and pyramid row (?from=players|host)
├── game.tsx                  # All 4 rounds: call, flip, result
├── pyramid.tsx               # Pyramid, one row at a time
└── pyramid-complete.tsx      # Whole-night totals, play again

src/
├── context/
│   ├── GameContext.tsx       # gameReducer, dealGame, local state
│   ├── RemoteGameContext.tsx # Firebase game state; host runs the reducer
│   ├── MultiplayerContext.tsx # Room management (host, join, leave)
│   ├── SettingsContext.tsx   # Saved amounts and drinks/dares mode
│   └── AdContext.*.tsx       # Interstitial ads
├── services/                 # firebase.ts, multiplayer.ts (rooms, sync, normalization)
├── hooks/
│   ├── useGameState.ts       # Unified local/multiplayer state
│   ├── useGameActions.ts     # Unified dispatch
│   ├── usePhaseRoute.ts      # Sends each screen where the game phase says
│   ├── useQuit.ts            # Leave a local or online game
│   ├── useScreen.ts          # Sizing, safe areas, fitDisplay
│   └── useCardAnimation.ts   # Flip animation, FLIP_MS
├── components/
│   ├── ui.tsx                # Screen, Display, Body, Button, Field, Toggle, Stepper
│   ├── FlippableCard.tsx, CardFace.tsx, CardBack.tsx, SuitIcon.tsx
│   ├── GameHeader.tsx        # Round label, Cards and Quit sheets
│   ├── GiveSheet.tsx         # Online: hand out pyramid drinks
│   ├── DrinkNotice.tsx       # Online: someone handed you a drink
│   ├── ModePicker.tsx, Sheet.tsx
├── utils/                    # deck.ts, haptics.ts, tally.ts (whole-night totals)
└── types/index.ts

constants/
├── theme.ts                  # C (colors) and F (fonts)
└── Cards.ts                  # Suit symbols, value display names
```

## Game Flow

This is a "Smoke or Fire" drinking card game with two phases:

**Phase 1 — Four Rounds** (`game.tsx`, one round rolls into the next with no recap screen):
1. Smoke or Fire (red/black guess)
2. Higher or Lower (vs. player's last card)
3. Inside or Outside (between player's first two cards)
4. Guess the Suit

Each player guesses once per round. Cards accumulate in `playerCards[playerIndex][]`.

**Phase 2 — Pyramid** (`pyramid.tsx` → `pyramid-complete.tsx`):
9 cards in diamond pattern (rows: 1-2-3-2-1). Rows revealed sequentially with alternating give/take actions (1-5 drinks). Matching player cards trigger drink assignments.

## State Management

### GameContext (Local State)

Local game state via `useReducer`. The `gameReducer` is exported for reuse.

```typescript
interface GameState {
  players: Player[];              // { id, name }
  deck: Card[];                   // Remaining cards
  currentPlayerIndex: number;     // Whose turn
  roundNumber: number;            // 1-4
  phase: GamePhase;               // "round-complete" is only sent by hosts on older app versions
  roundType: RoundType;           // "smoke_or_fire" | "higher_or_lower" | "inside_or_outside" | "guess_the_suit"
  currentCard: Card | null;       // Just drawn card (null = waiting for guess)
  currentGuess: Guess | null;     // Player's guess
  turnResults: TurnResult[];      // Results for current round
  allResults: TurnResult[];       // Every turn of the night, for the final totals
  playerCards: Card[][];          // playerCards[playerIndex][cardIndex] - accumulated across rounds
  pyramidCards: Card[];           // 9 pyramid cards
  pyramidRevealed: boolean[];     // Which pyramid cards are face-up
  pyramidCurrentRow: number;      // 0-4
  pyramidResults: PyramidRevealResult[];
}
```

**Actions:** `ADD_PLAYER`, `REMOVE_PLAYER`, `START_GAME`, `MAKE_GUESS`, `NEXT_TURN`, `ASSIGN_DRINKS`, `DROP_PLAYER`, `BACK_TO_SETUP`, `REVEAL_PYRAMID_ROW`, `RESET`, `SYNC_STATE`

### RemoteGameContext (Firebase State)

Subscribes to Firebase game state for multiplayer. Host processes pending actions.

### MultiplayerContext (Room Management)

Manages room lifecycle only: `hostGame`, `joinGame`, `leaveGame`, `startMultiplayerGame`.

## Multiplayer Architecture

### Core Principles

1. **Firebase is Source of Truth** - In multiplayer, ALL devices read from Firebase
2. **Unified Hooks** - `useGameState()` and `useGameActions()` work for both local and multiplayer
3. **Reducer Reuse** - `gameReducer` from GameContext is used by RemoteGameContext

### Data Flow

```
Host Action:
  Host taps button → dispatchRemote() → gameReducer() → updateGameState() → Firebase
  All devices receive update via subscribeToGameState()

Non-Host Action:
  Non-host taps → dispatchRemote() → submitAction() → pendingAction
  Host receives → gameReducer() → updateGameState() → clearPendingAction()
  All devices receive update via subscribeToGameState()
```

### Unified Hooks

```typescript
// useGameState - same interface for local and multiplayer
const { state, isLoading, isMyTurn, currentPlayer } = useGameState();

// useGameActions - routes to correct dispatcher
const { dispatch } = useGameActions();
```

### Firebase Normalization

Firebase converts empty arrays to `undefined` and arrays to objects with numeric keys. `normalizeGameState()` in `multiplayer.ts` handles this.

## Key Patterns

### Card State Flow in game.tsx

1. **Before guess:** `currentCard === null`, show card back
2. **After MAKE_GUESS:** `currentCard` set, card flips to show face
3. **After NEXT_TURN:** `currentCard` reset to null for next player

### UI States (game.tsx)

```typescript
const [guessState, setGuessState] = useState<'idle' | 'submitting' | 'guessed'>('idle');
```

- `idle`: Show buttons (or "Waiting for X..." if not your turn)
- `submitting`: Show "Submitting guess..." spinner
- `guessed`: Show card result and Next button

### Navigation

Always use `router.replace()` (not `push`) to keep back stack flat.

## Debugging

### Console Log Prefixes

- `[GC]` — GameContext reducer
- `[RGC]` — RemoteGameContext
- `[FB]` — Firebase/multiplayer.ts
- `[MP]` — MultiplayerContext
- `[GAME]` — game.tsx screen
- `[HOST]` — host.tsx lobby

### Common Issues

1. **playerCards missing in round 2+**: Check `normalizeGameState` logs, ensure Firebase isn't converting arrays to objects incorrectly

2. **Non-host stuck on "submitting guess"**: Check that host is processing pendingAction

3. **Card doesn't flip**: Check that `currentCard` is being set in Firebase

### Key Log Points

```
[GC] MAKE_GUESS guard check — Shows state before guess processing
[RGC] Game state received — Shows what RemoteGameContext receives
[FB] updateGameState — Shows what's being sent to Firebase
[FB] normalizeGameState — Shows array normalization
```

## Website Pages

The web build is also a search-facing site. Everything in `public/` is copied to the site as is.

- `public/index.html` is the Expo page template: the head tags, and a plain HTML copy of the home screen that `app/_layout.tsx` removes once fonts load. Keep its words in step with `app/index.tsx`
- `rules.html`, `ride-the-bus.html`, `no-alcohol.html` and `privacy.html` are hand-written and share `pages.css`. They are served without `.html`. A new page also goes in `sitemap.xml` and the footers
- The rules pages describe the real game. If ties, aces or the pyramid change in `GameContext.tsx`, update them
- `404.html` makes unknown addresses a real 404, so every new app route needs a line in `public/_redirects`
- `privacy.html` must match what the site loads. Update it before turning on ads or adding any script
- Share text goes through `src/utils/share.ts`
- To test routing as Cloudflare serves it: `npm run build:web`, then `npx wrangler pages dev dist`

## Styling Conventions

- One dark look, no themes. Colors live in `constants/theme.ts` and each has one job: smoke and fire are the two calls, yellow is give, blue is take, bone is the main button
- Big type goes through `Display`, everything else through `Body`; size names with `fitDisplay`
- Sizes come from `useScreen()`
- The result color, text and card list must wait for the flip to finish, and the card must sit in the same place for right and wrong, so nothing gives the answer away early
- In a game, read the mode and amounts from `state.settings`, not from `useSettings()`
- Online clients can be on older app versions. Guests must not send new action types: `DROP_PLAYER` and `BACK_TO_SETUP` are only run by the host or locally
