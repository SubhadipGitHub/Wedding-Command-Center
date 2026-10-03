# Invitation art: what to paint

This is the brief for the guest invitation's custom artwork (`/rsvp/<token>`). Every piece is optional.
Until a piece exists, the page shows a hand-drawn SVG in its place, so you can deliver the art in any order.

## How a piece gets onto the page

1. Generate it using the style, rules and prompt below.
2. Save it as a PNG with the **exact filename** in `E:\Cowork\invite-art-originals\`.
3. Run `npm run invite-art`. The script checks every file and turns it into small AVIF/WebP files under
   `public/invite/`, then updates `app/rsvp/[token]/artManifest.ts`. It names any file it rejects and says why.
4. Commit `public/invite/` and `artManifest.ts`. The masters stay outside the repo.

## The style (put this at the start of every painted prompt)

> Kalighat pat painting, 19th-century Kolkata bazaar painting style. Bold, confident, sweeping dark sepia-black brush outlines
> of varying thickness; flat watercolour washes; soft tonal shading only along the inside of contours; stylised rounded
> figures with large almond-shaped eyes, arched brows and small mouths; elegant, simplified, joyful. Limited palette:
> vermilion red, deep maroon (#A81D2E), saffron (#D99B0C), turmeric yellow (#E8B73A), indigo blue, leaf green, ivory
> white, on aged cream handmade paper (#F4E6C6). No text, no letters, no numbers, no signature, no watermark.

**Avoid:** photorealistic, 3D render, anime, cartoon or Pixar look, glossy, gradients, lens blur, neon, any script or
lettering, frames or borders (unless the item asks for one), drop shadows, cropped heads or hands, extra fingers, and a
checkerboard "transparency" background.

**Keep it consistent:**
- Generate all the scenes in one session or seed family.
- Reuse the same description of the couple every time, so they look like the same two people in every scene.
- Paint one test scene first and check it at phone and desktop crops before doing the rest.

## Delivery rules by kind

| Kind | Deliver | What the script does |
|---|---|---|
| **Scene** | A painting on a cream paper ground, with the edges fading softly into plain cream (no hard border). | Flattens it onto cream and writes three widths. |
| **Object** | A **truly transparent** background (PNG with alpha). If your tool can't do that, paint on plain flat white or mid-grey and remove the background (Photoshop, remove.bg, Canva). Keep the outline crisp, with no white fringe. | **Refuses** any file without alpha, or with solid corners. That is how a fake checkerboard shows up. |
| **Mask** | **Pure black line art on pure white**: high contrast, no grey wash, medium-bold lines (they must survive being shown at a quarter of their size). | Turns the ink into a mask the page fills with a theme colour, so it works in light and dark. |
| **Texture** | A seamless, tileable greyscale image. | Uses it as it is. |

**Safe zone for scenes:**
- Keep faces and key objects inside the **centre 60% of the width and centre 70% of the height**.
- Phones crop a scene to about 2:1 and desktops to about 3:1.

## P1: the first wave

| File | Kind | Master size | Where it shows | Prompt (after the style) |
|---|---|---|---|---|
| `scene-gaye-holud.png` | Scene | 2000×900 | Haldi / Gaye Holud card | Bengali Gaye Holud: the bride seated on a low wooden piri in a yellow-and-red sari, laughing, as women smear turmeric paste on her cheeks; a brass bowl of haldi, a large rui fish on a brass plate decorated with sindoor, marigold strings hanging above. |
| `scene-biye.png` | Scene | 2000×900 | Wedding / Biye card | Shubho Drishti: the bride lifted on a piri by her brothers, holding two betel leaves just lowered from her face, her eyes meeting the groom's; the groom in a white dhoti-panjabi and a white shola topor; the bride in a red Benarasi sari with gold, a white shola mukut and a sandalwood dot pattern on her forehead; the sacred fire small in the foreground. |
| `scene-bou-bhaat.png` | Scene | 2000×900 | Bou Bhaat card | Bou Bhaat: the new bride in a red-bordered sari serving rice from a brass pot onto banana leaves for smiling elders seated on the floor; clay cups, a bowl of fish curry, mishti. |
| `scene-reception.png` | Scene | 2000×900 | Reception card | The couple seated together on a stage decorated with marigold and tuberose garlands, guests bringing gifts, small lamps along the front edge. |
| `scene-celebration.png` | Scene | 2000×900 | Any other ceremony | The couple standing hand in hand under an arch of marigold garlands and mango leaves, butterflies around them, a scatter of petals. |
| `scene-kolkata-travel.png` | Scene | 2400×800 | Travel & cab tab banner | A yellow Ambassador taxi driving across Howrah Bridge, a tram and a hand-pulled rickshaw nearby, the Hooghly river below with a small boat, marigold strings on the taxi's front. Cheerful, wide, uncluttered. |
| `vignette-family.png` | Scene (oval) | 1200×660 | Guest card: family | A joint family of three generations sitting on the steps of a thakur-dalan courtyard, the grandmother in a white sari with a red border at the centre, children at her feet. Composed inside a soft oval. |
| `vignette-friends.png` | Scene (oval) | 1200×660 | Guest card: friends | Three friends at an adda, laughing, sitting on a rock with clay bhaar cups of tea, one gesturing mid-story. Inside a soft oval. |
| `vignette-colleagues.png` | Scene (oval) | 1200×660 | Guest card: colleagues | Two dapper Kalighat babus with curled moustaches, one holding a black umbrella and the other a steel tiffin carrier, heading to a wedding. Playful. Inside a soft oval. |
| `vignette-others.png` | Scene (oval) | 1200×660 | Guest card: everyone else | A smiling host with folded hands in namaskar, holding a brass plate of rosogolla and sandesh in welcome. Inside a soft oval. |
| `obj-toran.png` | Object | 2400×320 | Across the top of the page | A horizontal festive toran: alternating strings of orange and yellow marigolds and glossy mango leaves hanging from a thread, **seamlessly tileable left to right** (both ends cut mid-pattern so they join). |
| `obj-paan-left.png` / `obj-paan-right.png` | Object | 700×900 each | The Shubho Drishti reveal over the hero | One large glossy betel (paan) leaf, heart-shaped, pointing up, with gold-yellow veins and a slight curl. A mirror-image pair: the left leaf leans right and the right leaf leans left. |
| `obj-diya.png` | Object | 600×420 | Lamps on the floor; not-found card | A terracotta clay diya with simple painted dots, **with no flame** (the flame is animated in code) and a small wick tip visible. |
| `mask-alpana-corner.png` | Mask | 1400×1400 | Page corners; quiz card | Bengali alpana floor art in rice-paste style: a quarter-circle composition growing from the top-left corner, with lotus, conch-shell and creeper motifs and flowing dotted lines. Black on white. |
| `mask-alpana-mandala.png` | Mask | 1600×1600 | Behind section titles; scroll | A circular Bengali alpana mandala: a lotus at the centre, concentric rings of petals, paddy-sheaf and conch motifs, and Lakshmi's footprints between the rings. Symmetric. Black on white. |
| `mask-shola-arch.png` | Mask | 2400×700 | Top of the hero; over gallery photos | Shola-pith lacework, like a Durga chalchitra canopy or a topor: a wide, shallow arch of intricate cut-lace flowers, scallops and hanging drops. Black on white. |
| `tex-pat-paper.png` | Texture | 1024×1024 | Page background | Handmade paper with faint fibres and foxing, greyscale, **seamless tile**, very low contrast. |

## P2: the second wave

| File | Kind | Master size | Where it shows | Prompt (after the style) |
|---|---|---|---|---|
| `scene-hero-shubho-drishti.png` | Scene | 2000×1500 | Hero, when no photo is set | A close portrait of the bride and groom facing each other at Shubho Drishti, betel leaves lowered, topor and mukut, in red and white, a marigold garland between them. |
| `scene-mehendi.png` | Scene | 2000×900 | Mehendi card | Women applying intricate mehendi to the bride's palms, laughing, with brass trays of henna cones and marigolds. |
| `scene-sangeet.png` | Scene | 2000×900 | Sangeet card | A dhaaki playing a large dhaak drum with plumes, a woman doing the dhunuchi dance with a smoking clay incense burner, others clapping. |
| `scene-ashirbad.png` | Scene | 2000×900 | Ashirbad card | Elders blessing the seated bride (or groom) by placing paddy and durba grass on their head, from a bamboo kula tray with a lamp and a conch. |
| `scene-thank-you.png` | Scene (oval) | 1200×900 | After a guest says yes | The couple with folded hands, smiling in thanks, under a small marigold arch. |
| `obj-prajapati.png` | Object | 800×640 | Seal on the opening scroll | A decorative Prajapati butterfly (the Bengali wedding butterfly), wings open symmetrically, with red, saffron and gold wing patterns and alpana dots. |
| `obj-bridal-tray.png` | Object | 1000×1000 | Left margin on a laptop | A bamboo kula tray painted with alpana, holding paddy, durba grass, a sindoor box, an alta bottle, a conch shell and a small lamp. |
| `obj-tattva-fish.png` | Object | 1200×700 | Right margin on a laptop | A large rui fish dressed as a bride for tattva: a tiny red sari draped over it, sindoor on its head, a betel leaf in its mouth, on a brass plate. Humorous and festive. |
| `obj-shankha-pola.png` | Object | 600×600 | **Not used yet, so skip for now.** The page draws these bangles itself | A pair of Bengali bridal bangles: a white conch shankha with carved edges stacked on a red coral pola. |
| `obj-kalighat-cat.png` | Object | 900×900 | Quiz score | The famous Kalighat cat: a sly striped cat sitting upright with a large prawn in its mouth, a mischievous expression. |
| `mask-laal-paar.png` | Mask | 2400×180 | Top edge of ceremony cards | The border of a white Bengali sari with a red edge (laal paar): a tileable band of small repeating paisley and temple-tooth motifs. Black on white, **seamless left to right**. |
| `mask-shola-rosette.png` | Mask | 600×600 | Behind the countdown numbers | A single round shola-pith flower rosette with layered cut petals. Black on white. |

## P3: nice to have

| File | Kind | Master size | Where it shows | Prompt (after the style) |
|---|---|---|---|---|
| `scene-aiburobhat.png` | Scene | 2000×900 | Aiburobhat card | The groom eating his last bachelor feast on a banana leaf, ringed by small bowls, his mother fanning him with a palm fan. |
| `obj-mishti.png` | Object | 700×560 | Beside "Meal preference" | A clay bowl of white rosogolla in syrup, beside a few shell-shaped sandesh. |
| `obj-topor.png` / `obj-mukut.png` | Object | 700×900 each | **Not used yet, so skip for now** | The groom's white conical shola topor with lace details; the bride's white shola mukut crown. |
| `mask-howrah-skyline.png` | Mask | 2800×420 | Foot of the page on a laptop | A silhouette skyline: Howrah Bridge, Victoria Memorial's dome, a tram, palm trees. Black on white, with seamless ends. |

## P4: the opening scroll's room

Anything that moves on its own is its own image: one subject, centred, uncropped, on plain cream paper, with a bold
closed outline so `prepare-masters.cjs` can cut it out.

| File | Kind | Master size | Where it shows | Prompt (after the style) |
|---|---|---|---|---|
| `obj-prajapati-wing.png` | Object | 1200×900 | The scroll's seal, flapping as it flies off | Only ONE wing of a Prajapati butterfly, no body, red, saffron and gold patterns with alpana dots. (Delivered pointing up-right; the prep script mirrors it into the left wing.) |
| `obj-kola-gachh.png` | Object | 1400×770 | Either side of the scroll on a laptop, swaying | A young banana plant in a small clay pot, three or four broad leaves arching outward, one tied with a red thread. (A mirrored pair is fine; the left one is used.) |
| `obj-marigold.png` | Object | 700×700 | Whole flowers in the petal shower | One orange marigold head, seen from above. |
| `obj-groom_obj-bride.png` | Object | 1400×770 | Step in beside the opened scroll | Two panels: the groom alone, full figure, white dhoti-panjabi and shola topor, turned three-quarters right; the bride alone in a red Benarasi and shola mukut, turned three-quarters left. Split into `obj-groom` / `obj-bride` by the prep script. |
| `obj-chandmala.png` | Object | 400×1600 | **Not used yet** | One long vertical hanging garland of white shola-pith: stacked crescents, small rosettes and tassels. |
| `obj-shankha.png` | Object | 700×500 | **Not used yet** | A white conch with gold-capped ends, lying horizontally, a small red sindoor mark. |
| `obj-mangal-ghot.png` | Object | 700×800 | **Not used yet** | A brass mangal ghot painted with sindoor dots, five mango leaves and a green coconut on top. |

`obj-scroll-finial.png` was tried and left out: it came back as a front-facing carved disc, which can't stand in for the
rollers' side-on ends.

## Adding a new kind of piece

Give it a line in `REGISTRY` in `scripts/build-invite-art.mjs`: its kind, minimum size and output widths. Mark it
`css: true` if it is only ever a CSS background or mask. Then use it through `ArtImage` / `hasArt` in
`app/rsvp/[token]/InviteArt.tsx`, or as `var(--art-<name>)` in `globals.css`, always with a fallback.
