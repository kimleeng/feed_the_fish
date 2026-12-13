# Feed the fish

## Play in 3D or pixel art

To play the latest local version, run `npm run build:offline` after installing the dependencies and open `dist/Feed-the-Fish-3D.html`. The woman in yellow enters from the right, stops to watch the water and then continues along the path.

For the earlier music release, sign in to GitHub and [download the game ZIP](https://github.com/kimleeng/feed_the_fish/actions/runs/49087423103/artifacts/16664634039). Extract it and open `Feed-the-Fish-3D.html` in a browser. The file contains both games, their artwork and the music. Select **Sound on** and throw a few handfuls in quick succession to hear the waltz speed up. **Play in 2D** below the pond opens the original pixel-art version. **Play in 3D** returns to the painted garden. Switching starts a fresh visit. The [playtest downloads](https://github.com/kimleeng/feed_the_fish/actions/runs/49087423103) include both ponds and their field guides, a full-speed visit, the swan landing in slow motion and a close-up of the walkers. GitHub keeps these downloads until 13 March 2027. The offline build command below recreates the game at any time.

The `main` and `codex/painted-pond-3d` branches open in 3D. Choose **Play in 2D** below the pond for the classic game. The `pixel-art` branch preserves the original standalone pixel game with the swan at commit `5d84c17`.

Both versions start without a swan. Feed the turtle to invite it, or open **Debug** and select **Call swan** to see it fly in immediately. Calling during the usual wait brings the visit forward. If the pond is paused, the flight starts when you resume. After two meals the swan flies away.

Turn on **Assist mode** and open the **Field guide** to see the six familiar species. The musk turtle joins the guide when it eats for the first time. The mute swan joins when it flies into view, including on a debug call. Viewing the hidden turtle in Debug leaves its discovery for the first meal. The guide remembers both discoveries in this browser across visits and modes when local storage is available.

The pond pauses while the guide is open. The 3D animals turn slowly using the same meshes as the pond. In the pixel version they cycle through their original directional sprites. Use **Pause rotation** to hold a pose and **Rotate animals** to resume. With reduced motion enabled, the animals start still.

Click the red pellet machine, insert a pretend coin and click the water where you want the pellets to land. In 3D the boy holds the sack in his left hand and releases the pellets from his right. For targets to his left, he follows through across his chest.

**Paint study** starts on in 3D. It changes the boy and all twelve passersby. Pause as the boy throws or the walkers go by and switch it off and on to compare the same instant. The walkers look ahead until they stop to watch the pond.

| Control | Action |
| --- | --- |
| **F** or the button beside the score | Toggle full screen in either game |
| **Esc** | Exit full screen |
| **P** | Pause or resume |
| **S** | Switch between full speed and quarter speed |
| **.** | Step forward by 1/60 of a second while paused |
| **Space** | Throw toward the last point on the pond |

In full screen, tap the machine beside the dock to refill. If the browser blocks full screen, the pond expands within the current tab. A landscape screen gives the widest view of the garden.

The 3D mode needs WebGL 2. Browsers without it open the original pixel pond automatically. On the web server, `/` and `/?pond=3d` open the painted garden. Use `/?pond=classic` to open the pixel game directly. The intermediate painted canvas renderer remains available at `/?pond=painted` for artwork comparisons and regression tests.

### How the scene works

Three.js draws the fixed-camera scene. Phaser handles the feeding controls, pellet flight and interface. The plants, buildings and pavement use the existing garden painting. The dispenser and keeper use their original paintings on depth-tested surfaces. The passersby and the boy use whole painted poses. The animals have textured meshes.

- `src/pond3d/movement.ts` converts between screen directions and the ground plane. Birds line up before takeoff. Swimming animals slow through a turn.
- `landing.ts` carries a bird's speed across touchdown. The swan coasts beyond its splash point and settles into a paddle. A duck, gull or coot lands short of its food and glides the remaining distance within the original time allowed for the flight.
- `pond3d/swan.ts` shapes the breast, neck and head with a continuous curve and anchors the bill to the skull. `pond3d/birds.ts` moves the shoulder, wrist and tips of each wing. `fish.ts` carries a kick down the spine into the tail.
- `water.ts` combines the garden, submerged animals and a reflection of the flock. Depth changes how clearly the fish show through the water.
- `promenade.ts` and `sunflower.ts` select full-body paintings by distance travelled. Each walker faces along the path through two steps, turns towards the rail and settles into a pose. Visitors can react to feeding and have individual gestures such as tipping a hat or pointing across the water.
- `cel.ts` places each drawing on a depth-tested plane and anchors the shoes to the paving. Each `walk-*.png` sheet has eight profile drawings, four stages of the turn and four gesture drawings. The upright heights and shoe positions are in `registration.ts`. The two sunflower sheets use their original layout. Offline exports preserve all these PNGs losslessly.
- `feeder-poses.ts` times the boy's idle gestures, wind-up and follow-through. The five `dock-*.png` sheets share a boot baseline. Each release uses the painted palm position to start the pellet trajectory.
- Turning off Paint study in 3D switches back to the articulated figures in `walk.ts`, `visitors.ts` and `tailor.ts`.

The [playtest workflow](https://github.com/kimleeng/feed_the_fish/actions/workflows/painted-pond.yml) builds these downloads for game changes on `codex/painted-pond-3d`. It has read-only repository access.

After `npm run build:offline`, run `npm run review:3d` to capture six 2400 × 1600 frames of the standalone game, check both field guides with all eight animals, and verify a purchase, throw and swan call in the pixel pond before returning to 3D. Set `CHROMIUM_EXECUTABLE_PATH` if Chromium is installed outside `/usr/bin/chromium`. Run `npm run review:3d -- test-results/painted-pond --movie` to also record the visit at 60 fps, a slower view of the landing and a tracking shot along the path. The recordings require FFmpeg with libx264. The recorder blocks outside asset requests and advances the game by a fixed interval for each frame. This makes the sequence repeatable even when the recording machine runs slowly.

## Classic pond and shared rules

The original pixel game and the 3D garden share the same untimed feeding game inspired by Tivoli Gardens in Copenhagen. The garden has an ivory Moorish facade, a Chinese-style pavilion, green ironwork, and benches facing the lake. A red pellet machine stands beside the dock. Insert a pretend 5 kr coin to collect enough food for ten throws.

There is no countdown or game-over screen. Throw a little food, watch the pond, and refill whenever you like. Unused throws carry over when you buy another serving. Points credit the amount fish and the secret turtle actually eat, and the food-share meter shows the fish's share of all eaten pellets. Your best kindness score is saved in this browser.

The pond opens directly with a compact hand counter, score, and feeding controls. **Assist mode** is off by default. The introduction, instructions, tips, food-share details, and field guide appear only when enabled. This lets players discover the wind and animal personalities by watching. The setting is saved in this browser when storage is available. The refill dialog shows the price, serving size and machine status in either mode.

## Develop

Requires Node.js 22.12+ (Node 24 is prepared in the cloud environment) and npm. No backend or API keys are required.

```bash
npm ci
npm run dev
```

Run `npm run build:offline` and open `dist/Feed-the-Fish-3D.html` for the 3D pond or `dist/Feed-the-Fish.html` for the classic game. Each HTML file includes Phaser, Three.js, the game, CSS, the paintings and the original pixel sheets. The original pixel sheets are embedded as PNGs and decode only when you open that mode. The exporter uses Sharp to encode the 3D paintings as WebP. The download workflow checks that the paintings loaded and samples the actual rendered frame before uploading the ZIP. `npm run build` produces the standard web build. Both versions generate music and sound locally.

The header shows `v<package version>+<Git commit count>`, so each new commit gets
a new build number. **Debug** shows the full commit hash and whether the source
had local changes. Development reads this information on each page reload;
production embeds it during `npm run build`, so an older `dist` identifies its
own source until rebuilt. Source archives without Git show the package version
and mark Git information unavailable.

Click or tap the water, press **Space**, or use **Throw pellets**. A little boy in a green coat on the dock throws food from their hand toward your chosen point. Birds see the pellets while airborne and may intercept them near the surface; fish only react after they land on the water. Floating food is available to birds for a short time, while fish can still eat it after it sinks.

The dock character keeps their feet planted and a pellet pouch in the other hand. Three full-body motions use a quick underhand toss (60%), a raised overhand throw (30%), and a sideways spread throw (10%). Each moves through anticipation, windup, drive, open-hand release, follow-through, and recovery before returning to rest. Food releases from the actual drawn hand, at a different height for each motion. The quick toss has a short flick; the overhand throw sends pellets on a higher arc; the spread throw fans four pellets across a wider patch centered on your aim. Wind bends the airborne paths and shifts their landing points, keeping targets inside the pond. Rapid clicks reserve throws in a queue, so every animation plays. Each queued throw records its own left or right direction. In the classic game the character turns when that throw starts and keeps looking that way afterward, including with an empty hand; a throw directly ahead retains the previous direction. The hand indicator and pellet origin mirror with the character.

A tiny heart made of two petals floats up when a fish takes a bite. Each throw has an independent 2% chance of containing one lucky pellet. A glint follows it from the boy’s palm to the pond. The first fish to nibble it earns **+50 bonus points** with a golden ripple, a few sparkles and an optional soft chime. The bonus is awarded once per pellet, even when fish share it. Birds can eat lucky pellets but earn no bonus. The score includes ordinary feeding points and lucky bonuses; the food-share meter still measures food amounts.

The hand icon beside **throws left** shows the next handful in one of ten shuffled layouts. Each accepted throw selects the next layout, with no repeats until the ten have been shown. Lucky handfuls alternate between two special layouts containing a golden pellet. Normal HUD refreshes, pauses, rejected throws, and refills keep the current picture. An empty hand appears when no throws remain. The icon is visible on desktop and phones.

Click or tap the **red machine beside the dock** for another ten throws. The **Pellet machine** button provides the same interaction for keyboard users. Sound is optional. The classic game pauses automatically while the optional field guide is open or the page is hidden. It resumes when you return. **Begin a new visit** clears the current food, spending, and score and returns to the pond; the best saved score remains.

**Debug**, beside the throw controls, reveals boost meters for fish and birds, keeps the turtle visible underwater, and opens live metrics below the pond. The panel shows hunger, boosts, airborne birds, queued/airborne/floating/underwater pellets, food eaten by animal kind, wind, and machine stock. Its scrollable table lists each animal's action, hunger, boost charge, last meal, total eaten, and base chase pace. Debug starts off, works independently of Assist mode, and remembers its setting in this browser. A new visit keeps debug enabled while resetting the visit's metrics. Switching it off hides the meters and panel and returns the turtle to its usual feeding peeks. Boost behavior continues during normal play.

The machine holds **25 servings**, each worth ten throws. Its visible pellet level drops once per purchase, when the dispenser opens, in both the garden and the close-up dialog. The artwork shows the remaining food without a stock counter. When stock falls below five, a garden employee walks in from the left with a feed sack. Purchases can continue during the walk; the employee waits for any paid serving to finish, opens the lid, pours fresh pellets into the globe, closes it, and leaves. The level rises throughout the pour and stock returns to 25 after closing. New purchases wait while the machine is open, and an empty machine never takes a coin. Food already in your hand remains available to throw. Restocking costs no extra coins, pauses with the pond, and can repeat throughout a long visit. A new visit resets stock to 25 and sends the employee offstage.

## Animal movement

The pond has 46 fish and 15 birds across six field-guide profiles, plus one secret musk turtle. Every animal inherits a common baseline and overrides movement speed, vision, bite size, chewing time, and turn rate.

- Golden carp make slow, smooth glides.
- Common carp meander in soft curves.
- Young carp move together in small, darting shoals.
- Mallards prefer paddling, with short flights for food farther away.
- Gulls swim in wide loops and readily take wing for distant pellets.
- Little coots alternate quiet paddles and drifts near the edge, occasionally making a low flight for food.

Birds use distance from their position to the pellet's expected water landing point to choose a travel mode. Inside the inner radius they paddle; inside the flight band an eligible bird has a **50% chance of taking off**. A declined flight falls back to paddling within normal vision, otherwise the bird ignores the food. Beyond the outer radius they ignore the pellet. The bands are invisible and use game coordinates:

| Bird | Takeoff distance | Farthest flight |
| --- | ---: | ---: |
| Gull | 100 | 520 |
| Mallard | 180 | 360 |
| Coot | 150 | 260 |

A remaining-food-time check prevents a flight that would finish after the pellet sinks. Each bird rolls once per handful, shared across its four pellets, so a declined flight cannot retry every frame. Separate behavior randomness preserves pellet scatter and lucky-throw rolls. Each trip includes takeoff, directional wingbeats, a shadow on the water, and a gliding landing with ripples. Birds finish landing before eating and keep their chosen landing point if food disappears. Flying birds pass above collision bodies; ordinary body separation resumes on landing. Species flight bands, pace, height, wingbeat rate, and `BIRD_FLIGHT_CHANCE` live in `src/simulation.ts`.

In the classic game, resident birds follow one continuous parabola. They travel steadily toward the landing point, reach their peak height halfway through and descend smoothly to the water. Wingbeat timing stays continuous when the faster takeoff strokes settle into cruise.

Every animal stores `lastAteAt` and `totalEaten` independently of its current eating animation, so other behavior can reuse feeding history. A meal counts as recent for **20 seconds after the latest bite**. Fish and paddling birds automatically use a full boost reserve while chasing food: **40% extra speed for up to two seconds**. Meters appear only in Debug mode, including while animals recharge. Gold means boosting, green means hungry, and muted blue means recently fed. Flight and the turtle keep their existing pace.

Boosts recharge while waiting, roaming, chewing, or flying. The base recharge takes 30 seconds with a recently-fed modifier of 1; hungry animals use a modifier of 2 for a **15-second full recharge**. When the 20-second meal window expires, recharge immediately returns to the hungry rate (an empty reserve after one meal therefore fills in 25 seconds if the animal does not eat again). Interrupted bursts retain their remaining charge and must refill before restarting. Waiting at an airborne pellet's landing point conserves the reserve. These settings and reusable energy helpers live in `src/animal-energy.ts`; the pond clock freezes them on pause, and a new visit resets history and energy.

The intermediate painted renderer at `/?pond=painted` projects the animals onto the pond each frame. Painted carp bodies turn continuously, with a delayed stroke through the tail stalk, a separately hinged fan and moving fins. Carp tails, turtle legs and the resident birds' paddling rhythm respond to distance travelled, slowing to a gentle rhythm at rest. Each animal's speed limits the extra strokes a collision can cause. A swimming bird has a painted head and breast that turn and pitch between registered views. When it takes off, the wing angle, projected span and altitude follow the flight clock.

Eating uses the same pose and meal clocks as swimming. Carp repeatedly open their round, puckered mouths and close them while working a bite; young carp nibble faster. Birds dip their bills, work the food, and lift their heads to swallow. The turtle slowly opens and closes its mouth above the reflections. Full bites take 2.6 seconds for golden carp, 1.5 for common carp, 0.65 for young carp, 2.2 for mallards, 0.9 for gulls, 1.8 for coots, and 5.4 for the turtle. Smaller scraps shorten that meal in proportion to the amount eaten, down to 55% of the full duration. Animals finish before seeking another pellet. Food and points are counted once when the bite is taken; repeated mouth movements do not consume more. The simulation's meal clock controls every pose, including the final swallow and return to rest, so suspending the pond freezes the animation and a new visit clears it. Reduced motion retains these feeding cues.

Feeding carp pitch their heads upward and let their tails hang deeper. Their lips break through the reflections while the bodies stay submerged, with a small ring at each mouth. The raised poses keep opening and closing their mouths. The same meal clock eases the tilt in and lowers the fish underwater before they swim on; even small scraps have a visible rise and dip. Above and below the surface, the renderer uses the same drawing and transform, revealing only the lip area above the water.

Animals steer around nearby bodies and gently separate when they touch. Collision circles are smaller than the artwork: their diameters are 28% of the fish's sprite size, 36% of the turtle's, and 40% of a bird's. Fins, tails, and feathers can overlap, while body centers keep some space, including around food. Smaller animals yield more to larger ones. Fish and the turtle avoid one another underwater; birds avoid other birds above them. Collision bodies stay inside the shoreline, and pause freezes collision handling along with movement.

The musk turtle is a quiet homage to a pet: a domed olive-brown shell, short webbed feet, and pale stripes along its head. It ambles at about 5.4 pixels per second and approaches nearby food at 18 pixels per second. Like fish, it ignores airborne pellets and can eat food after it sinks. Each bite brings its head above the reflections for at least five seconds, extending through a longer meal and a 0.75-second dip afterward. It holds still through this peek, with a gentle rise and a little ripple. Its shell stays submerged. Turtle meals earn ordinary kindness points without increasing the different-fish count; lucky bonuses still belong to the first fish to eat a lucky pellet.

The turtle stays hidden underwater between meals. During the feeding peek, its body becomes visible beneath the reflections while its raised head and a small ripple appear above them. Its body and head fade away together as it dips back underwater. Feeding and collisions continue while it is hidden. Pausing freezes the peek and a new visit resets it.

## Visiting swan

A real turtle bite invites a white mute swan. After **10–15 seconds** of pond time, it flies in from beyond the garden and lands on the water. It paddles toward food, uses gentle idle habits between meals, and leaves after **two actual bites**, finishing the second feeding animation before taking off. Partial mouthfuls count as bites; throwing food nearby does not.

The swan enters at 390 pond pixels per second. It beats its wings about 2.2 times a second in 3D and 2.5 times a second in 2D. It raises its head and flares its wings as it slows over the last half second. On the water it glides at about 20 pixels per second between meals. It takes 0.56 seconds to accelerate back to cruising speed and stays airborne as it leaves the garden. The flight profile and timing are in `src/swan.ts`.

Once the swan has flown out of view, another turtle feeding can invite it back. Feedings during the wait, arrival, visit, or departure do not postpone or queue another swan. The delay, flights, and meals pause with the pond. A new garden visit resets the invitation. Its food follows the ordinary bird rules, including floating pellets and no fish-only lucky bonus.

## Quiet habits

Animals occasionally finish a short idle action before chasing more food. There are **18 actions** across the six field-guide species: six shared motions and two signature actions per species. Golden carp fan their fins or make a lazy arc; common carp nose downward or flick their tails; young carp dart and pause or zigzag; mallards preen or dabble; gulls stretch a wing or scratch; coots double-nod or paddle a foot. Each individual keeps a favorite signature action, turning side, tempo, and intensity throughout the visit.

Actions last **1.5–4.5 seconds**, including settling and recovery. The scheduler attempts one every **1.5–4 seconds** across the pond and allows at most two together. Each bird becomes eligible again after **17.5–37.5 seconds**, and each fish after **25–45 seconds**; selection can take longer. A gesture takes priority over a new chase, while an existing meal, feeding peek, or flight finishes first. Boosts recharge during rests. The secret turtle keeps its existing hidden swimming and meal-driven peeks. Idle scheduling has its own random stream, so it does not consume pellet, lucky-throw, flight-choice, or visitor-arrival rolls.

Idle gestures affect the same fins, wings, head angles and body poses used in motion. Reduced motion retains the short rest. Opening the field guide or hiding the page freezes all gestures.

## Garden visitors

Kids and adults walk across the near garden path in either direction. Many turn toward the pond for a brief look, while a few linger. Baseline stopping chances are 70% for adults and 90% for kids; of those who stop, 16% of adults and 52% of kids choose a long watch. Brief stops last 4–11 seconds for adults and 6–15 seconds for kids; longer watches last 25–60 seconds and 40–90 seconds respectively.

Six adults and six children wear different summer outfits. In Paint study, the face, collar and clothing share one painting per walker. The woman in yellow and the girl in blue both look in the direction of their stride. Switch the study off to see the earlier models with separate profile, three-quarter and rear portraits. A new arrival chooses an outfit that is free within that age group whenever possible. Opposing walkers use different lanes and leave room for a curved approach to the railing.

While watching, all twelve designs can make a brief gesture: looking around, shifting weight, adjusting clothes, stretching, pointing, or leaning toward the pond. Each outfit has its own illustrated signature action and a persistent favorite. The shared looking and weight-shifting motions use gentle whole-body movement. Gestures last **1.6–4 seconds**, with at most one visitor gesturing at once and **4–8 seconds** between opportunities. Each visitor becomes eligible again after **12.5–22.5 seconds**. Visitors finish an active gesture before walking on. Walking resumes when the gesture ends.

Actual pellet releases and food eaten by fish or birds gently increase interest, making a stop a little more likely and slowing the remaining watching time. Interest starts decreasing after each visitor's own 5–10 second threshold without a throw. Nibbles increase interest in proportion to food eaten, and boosts are capped so regular feeding cannot keep anyone indefinitely. Queued clicks, unsuccessful throws, and refills do not count as visible throws. Kids remain more likely to watch for longer in both active and quiet periods.

Uneven arrivals keep about three visitors visible on average, usually two to four. Busy periods reduce the chance of another arrival, making more than eight unusual; ten is the absolute limit. Visitors reserve separate watching places on dry paving and resume their original route afterward. Pause and the field guide freeze their movement and watching time, and a new visit starts with a fresh small crowd. Foot traffic has its own random stream so it does not affect fish behavior or lucky throws.

On the path, the renderer sorts visitors, the keeper and the machine by their contact points with the paving. Each visitor’s scale follows their age, individual height and distance from the camera.

The distance travelled sets the walking rhythm. Each outfit has its own step length. A supporting foot stays on the paving as the other swings forward, with the shoes rolling from heel to toe and the knees bending to follow them. Free arms swing opposite the legs and skirt hems trail the hips. The painted walkers turn partway toward the water and settle with one foot slightly ahead of the other. The same joints animate small gestures at the rail.

Open `/?pond=3d&walkReview=1` for the articulated 3D walkers or `/?walkReview=1` for the painted canvas review. An adult and a child walk in each direction on separate lanes. Matching ages have identical heights and travel speeds. The four walkers keep passing without stopping to watch the pond. **Begin a new visit** replays their opening positions. The previous `/?walkCompare=1` URL also opens this review.

Animation follows actual distance covered, including approaches to the rail. Visitors brake before watching, stop while watching, and accelerate as they leave. Their route bends gently toward and away from the railing. The employee uses the same acceleration and braking, waits with both feet planted, and retains the existing reaching, lifting, pouring, and closing animations.

## Display and motion

The simulation uses a fixed 1200 × 800 pond. The pixel game uses the original 1200 × 800 canvas with nearest-neighbour scaling. The painted games select a backing resolution in 25% steps up to 2400 × 1600 based on the visible area and device pixel ratio. The camera converts taps back to pond coordinates, including when a phone crops the sides. The painted garden and sprite atlases retain their original source resolutions.

In the painted canvas review, Phaser handles the camera, input, clipping and game loop. The custom renderer uses separate passes below, at and above the surface. Integration steps are capped at 1/60 second, and turn smoothing takes the shortest arc across the angle boundary. Boosts add stroke time only while active, keeping the tail beat continuous as speed changes. The surface samples the garden in narrow bands and mirrors each bird from its registered waterline. Landing splashes and feeding rings follow pond time. Reduced motion keeps the reflections still and suppresses spray and extra body sway.

### Turning the painted birds

The fixed pond camera lets the game reuse the painted views as textures. The renderer tracks landmarks such as the eye, bill, collar and wing bar across the paintings. It projects their spacing as a bird turns, accounts for the narrower silhouette seen from the front and back, and uses signed distances to the feather edges to keep the outlines solid. The swan has independent surfaces for the neck and body, so the neck can pass behind the raised wings.

Each swimming surface caches up to 61 views in 3° increments over a half turn. The other half uses the same paintings in reverse, with symmetric highlights at the two seams. The renderer interpolates between cached samples at the actual heading. Flight uses separate shoulder, wrist and wingtip positions. The fish and turtle rotate directly in the pond plane.

Run `npm run test:browser -- turns.spec.ts` to check a full revolution. The test holds the animation phase steady, measures the change in visible pixels at every degree while swimming and every two degrees during flight and feeding, and saves `turn-deltas.json` in the test output. This catches sudden changes at the view boundaries even when every sampled frame is unique.

## Wind and water

A gentle breeze changes direction and strength over time. Surface particles drift with it, fade in and out, and recycle within the pond mask. Paired light and shade keep the small ripples visible over the detailed reflections, including on phone screens. Stronger moments make the glints longer and brighter. The particles freeze on pause, restart for a new visit, and are hidden when reduced motion is preferred, including changes to that preference during play. Wind itself continues to update and record when decorative motion is reduced.

Airborne pellets use the same wind as the water. Their landing target drifts from hand release until splashdown, bending the arc smoothly; stronger gusts and longer flights cause more drift. Queued food waits for its own release, birds follow the updated landing target, and the shoreline keeps pellets inside the pond. Partial release and landing frames are included so replayed weather produces consistent landings across frame rates. Reduced motion hides decorative shimmer while preserving this gameplay behavior.

Wind is shared simulation state for both effects and future uses, independent of animal and throw randomness:

```ts
scene.world.wind.current;       // { time, direction, strength, x, y }
scene.world.wind.history;       // Timestamped snapshots at 0, 1, 2, ... seconds
scene.world.wind.sampleAt(12.5); // Reproduce any instant without changing state
scene.world.wind.seed;          // Seed for replaying this visit's weather
```

`time` counts unpaused simulation seconds. `direction` is radians clockwise from screen-right, and `strength` is normalized from 0 to 1. `x` and `y` are the direction vector multiplied by strength; each effect can apply its own movement scale. The `pond:state` event also carries the current snapshot as `detail.wind`. History lasts for the current visit and resets with **Begin a new visit**; it is not saved across reloads. Weather is evaluated from the seed and absolute simulation time, so the same seed and time reproduce the same wind at different frame rates.

## Music

Select **Sound on** in the painted pond to hear *A Waltz by the Pavilion*. This original 64-bar waltz takes its cue from the small orchestras that played in Danish pleasure gardens around 1900. Clarinet, violin and flute trade the melody over harp and plucked strings. A quieter passage in E minor leads back to G major. The pixel pond keeps *Lanterns on the Pond*, the original 6/8 chiptune in D Dorian.

Both scores follow the time between handfuls leaving the boy’s hand. A single throw lifts the tempo slightly. Repeated quick throws bring the waltz from 112 toward 152 beats per minute. When the pond settles, the music gradually returns to its opening pace. The browser schedules individual notes so their pitch stays steady. Queued clicks and individual pellets do not count as extra throws.

Visits start silent. Muting, pausing, opening the field guide or hiding the page fades the music out. Resuming continues the phrase. The web game loads the instruments once, when sound is first enabled in a painted mode. The offline HTML includes them. See `src/waltz.ts` and `src/pixel-music.ts` for the scores and `src/music.ts` for playback.

The 37 instrument samples in `src/audio/pavilion.wav` come from [Versilian Studios Chamber Orchestra 2 Community Edition](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e), released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Recordings by Sam Gossner and Simon Dalzell, sample cutting by Elan Hickler of Soundemote. For the game, the takes were trimmed, tuned, levelled, faded and assembled into a mono 24 kHz sample bank.

## Validate

```bash
npm test
npm run build
npm run test:browser
FEED_FISH_TEST_MODE=production npm run test:browser
```

Browser tests use system Chromium in the cloud. Elsewhere, set `CHROMIUM_EXECUTABLE_PATH` to your Chromium installation. They start and stop their own server on port 5173, so stop a manually started dev server first. With a server already running, `npm run check:running` verifies the machine purchase, refill, spending, and throwing in a separate browser session.

## Art and simulation

The painted garden loads 17 sheets from `src/art/`. The transparent artwork is registered in the original image coordinates. Keep the dimensions and pivots aligned when replacing a painting. The field guide and header render the same animals as the pond.

| Module | Responsibility |
| --- | --- |
| `pixel-game.ts`, `pixel-art.ts`, `pixel-sheets.ts` | Load and draw the original Phaser sprites, field guide, pellet machine and hand icons |
| `game.ts`, `display.ts`, `garden.ts` | Load art, size the display, map input, compose the garden and handle pellet effects |
| `motion.ts`, `reflections.ts` | Track headings and stroke phases, project depth and altitude, paint wind, broken reflections and wakes |
| `turn-surface.ts`, `waterfowl.ts`, `painted-swan.ts` | Register the painted views, project landmarks and sample intermediate angles |
| `fish.ts`, `birds.ts`, `bird-actions.ts`, `swan-flight.ts` | Pose the painted bodies, fins, necks, wings and feeding mouths |
| `child.ts`, `throws.ts` | Move the throwing hand through the actual release point and solve the elbow position |
| `people.ts`, `observers.ts`, `visitor-gait.ts`, `walking.ts` | Drive foot traffic, steps, watching and gestures |
| `visitor-heads.ts`, `visitor-wardrobe.ts` | Align the portraits, clothing, limb joints and shoes through turns |
| `dispenser.ts`, `keeper.ts`, `restocking.ts`, `vending.ts` | Keep the globe, stock, coin, crank, hand and employee synchronized |
| `simulation.ts`, `swan.ts`, `turtle.ts` | Simulate the pond and manage the turtle and swan visits |

The Playwright tests capture the composited pond, compare turns and feeding poses, verify hand releases, and check touch positions across display scales. To inspect the swan’s arrival, turns and departure, run `npm run test:browser -- swan.spec.ts` and look in `test-results/`.

### Pixel artwork

The pixel pond uses the original sprites in `public/art/` from the swan release (`5d84c17`). See the [art review](docs/art-review.md), [throw review](docs/throw-review.md) and [walking audit](art-source/walking/README.md). Vite includes only the selected atlases, their referenced pages and the standalone images listed in `src/pixel-sheets.ts`. The atlas builders, `npm run review:art` and `npm run review:hands` apply to these sources. Some original measurements still inform stride distances, collision sizes and release positions.
