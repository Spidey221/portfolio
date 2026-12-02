# portfolio

My personal site. The home screen is a robot arm you can actually drive: it follows your cursor, picks up blocks and stacks them, and streams its joint angles into a little telemetry panel. The rest of the site is split into screens (Work, About, Toolkit, Contact), one at a time, each with its own background: a PCB with signal pulses, a LiDAR scan mapping a room, an oscilloscope and a sonar ping. Press `/` anywhere for a console.

## How the arm works

The arm is built from Three.js primitives, no model files. It has a rotating base, a shoulder, an elbow and a wrist.

**IK.** The base yaw comes straight from `atan2(x, z)` of the target. That leaves a two-link problem in the vertical plane: shoulder to wrist, with the upper arm and forearm as the two links. The elbow angle comes from the law of cosines, the shoulder angle from the target direction plus the triangle's inner angle, and the wrist takes whatever is left so the gripper always points straight down. The target is the fingertip, so the solver first moves it up by the wrist-to-fingertip length. Distances get clamped to the reachable range, so a target outside the reach ring just stretches the arm out instead of breaking it.

**Pick/place sequencer.** Clicks don't move joints directly. They push small tasks onto a queue: `move`, `grip`, `wait`, `log`, `call`. Picking a block goes up to travel height, over the block, down, closes the jaws, attaches the block to the wrist and lifts. Placing is the same in reverse, landing on top of whatever is already there. Stacks max out at 3. Homing on load is the same queue, running through each joint.

**Telemetry.** Every ~80 ms the arm reports joint angles, fingertip position, gripper state and whether it's tracking or running a sequence. The panel shows that, plus the last few log lines from the sequencer.

The render loop only runs on the home screen. It pauses when you switch to another section.

## Stack

Vite, Three.js and vanilla JS. No framework. The section backgrounds are plain 2D canvas, sharing one `requestAnimationFrame` loop that only draws the screen you're on. Routing is hash-based (`#/work`, `#/about`, ...), so the back button and direct links work.

## Running it

```bash
npm install
npm run dev
```

`npm run build` outputs to `dist/`. It deploys on Vercel as-is (Vite preset, build `npm run build`, output `dist`).

Content (links, projects, toolkit) lives in `src/data.js`. A link left as an empty string is hidden.

## Things that went wrong

- **Blocks clipping through the gripper.** The first gripper had thin bar fingers and a palm narrower than the block, so a held block stuck out front and back and looked like it was floating. I rebuilt it as a parallel-jaw gripper: palm, a rail, carriages, jaw plates and rubber pads. The hold width is computed so the pad face lands exactly on the block face, and the jaws cover about 90% of the block's sides.
- **Clicks falling through blocks to the floor.** Clicks were raycast against the floor plane only, so clicking a block actually hit the floor behind it, and the "nearest block" lookup missed. Now the ray tests the blocks first and only falls back to the floor. Hovering a block also highlights it.
- **The arm sweeping carried blocks through stacks.** The carry height used to be a fixed number and stacks had no limit, so a tall enough stack ended up taller than the path the block was carried along. Now stacks cap at 3 and the travel height is derived from that, so a carried block always clears a full stack. Dropping a block right next to a stack snaps it onto the stack, so the open jaws never have to fit into a gap that's too small.

## Files

- `src/arm.js`: scene, arm, IK, gripper and the pick/place sequencer
- `src/main.js`: content rendering, screen routing, telemetry, console
- `src/backgrounds/`: the four section backgrounds
- `src/style.css`: all styling

## Credits

[three.js](https://threejs.org) (MIT), plus the fonts Archivo and IBM Plex Mono via Google Fonts (SIL Open Font License).
