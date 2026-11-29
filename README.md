# Grettirs mörker – kapitel 1: Kárrs hög

En förstapersonsberättelse i voxelstil efter Grettis saga kap. 18. Byggd som fork av Mode7craft v13.2.1
(Rust no_std → wasm-kärna, WGSL voxel-raytracer på WebGPU med Safari-säkra fallbacks).

## Bygga och köra
    rustup target add wasm32-unknown-unknown   # en gång
    node tools/build.ts                        # -> dist/ (index.html inlinar WGSL + JS, .gz/.br förkomprimerat)
    PORT=8810 node tools/serve.ts              # http://localhost:8810/
wasm-opt hämtas från /tmp/bn/node_modules/.bin (npm i binaryen) om den finns; annars hoppas steget över.

## Kontroller
- Mus/WASD: titta/gå. E (eller klick på berättartext): interagera / hoppa fram i texten. Vänsterklick: gräv, hugg, brottas.
- Brottning: A/D eller musen i sidled håller balansen; högerklick/Shift = ta i av all kraft (fas 2); på knä: vänsterklick, E eller mellanslag (touch ●, handkontroll A) reser dig; annars reser han sig själv efter ~4 s.
- Klättring: håll W. M: ljud av/på (stoppar även uppläsningen). T: uppläsning på/av (även i Inställningar, sparas).
- Uppläsning: Web Speech API med bästa svenska röst (Alva/Klara på Apple, Google svenska i Chrome). Saknas svensk röst visas bara texten. Touch: knappar E / slag / KRAFT. Gamepad: A = E, RT = slag, LT = kraft.

## Felsökning
`?autostart&k=dig|rafters|below|fight|behead|out|end` hoppar till ett avsnitt. `window.g` exponerar spelstate.
`?edge=0` (Pixel) och `res=l` gör mjukvaru-GPU-tester snabbare. Testkörare: `W=640 H=360 node tools/play.ts steps.json`.
