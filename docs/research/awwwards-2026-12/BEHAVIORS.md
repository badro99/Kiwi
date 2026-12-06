# Awwwards references for kiwi-os.com · December 2026

The owner asked for a site that feels expensive: smooth, with real motion, better
backgrounds and better copy. These notes record what was measured on recent
Awwwards Site of the Day winners and what Kiwi takes from them. Kiwi keeps its
own content, brand and drawings; only techniques are reused.

## Shortlist

| Site | Award | Kept? | Why |
| --- | --- | --- | --- |
| polpharmabiologics.com (widelab) | SOTD 25 Nov 2026 | **Primary** | Corporate B2B, deep green palette close to `--riad`, calm type, the motion stack below. |
| stay22.com (MILL3) | Awwwards SaaS list | One idea | Playful illustration and italic display type clash with Kiwi rules. Kept: a hero that holds while the page scrolls. |
| deepbook.tech (Holographik) | SOTD 4 Nov 2026 | No | The domain now redirects to a rebuilt Astro site with no motion layer. |
| heronaiapp.com (Bearplus) | SOTD 12 Oct 2026 | No | Bot check in front of the page; not studied. |

## polpharmabiologics.com, measured 6 Dec 2026

Stack: Webflow, GSAP 3 (ScrollTrigger, SplitText, CustomEase, Flip), Lenis 1.0.23,
Barba page transitions, Unicorn Studio WebGL backgrounds, Swiper.

- **Smooth scroll.** `html.lenis.lenis-smooth`, `lerp: 0.05`, `wheelMultiplier: 1.2`.
  Wheel input is eased toward a target; keyboard and anchors stay native.
- **Heading reveal.** Every `h2[data-split="heading"]` is split into lines. Each
  line sits in a wrapper with `overflow: clip`; the inner line starts at
  `transform: translate(0, 110%)` and rises to 0 when the heading crosses about
  80% of the viewport (ScrollTrigger `toggleActions: play`). Lines stagger.
  The heading keeps an `aria-label` with the full sentence.
- **Stagger on rows.** Numbered rows (`1.1`, `1.2`, …, hairline between) each get
  their own trigger, about 42 px apart, so a list types itself in as it enters.
- **Sticky stages.** Tall blocks (`hwk_scroll-block`, 4 224 px = 5.5 screens) hold
  a `position: sticky; top: 0; height: 100vh` stage. Scroll progress through the
  block drives what happens on the stage (text lighting up word by word, a shape
  turning, an overlay fading). This is the "expensive" feeling: the page slows
  down and tells one sentence.
- **Word light-up.** "We know as programs pass through various stages…": words
  sit at low opacity and reach full opacity in reading order as the block scrolls.
- **Backgrounds.** Never flat. Dark sections are a deep teal (`rgb(0,84,83)`,
  `rgb(3,48,48)`) with a WebGL glass layer; light sections are soft vertical
  gradients (`#E6EFEF → #F0F8FA 35% → #FFF 50%`). Sections alternate dark and
  light, so the page has a rhythm.
- **Hero.** Background scrubs with scroll for one screen (parallax), headline is
  large, calm, centred, one short subline.
- **Buttons.** Glass pills, `rgba(255,255,255,.12)` fill, fully round, a dotted
  "read more" glyph.
- **Type.** Display face 400 at 132 px with `-0.04em` tracking and `line-height
  1.08`; body 13 to 20 px. Few words per screen.

## What Kiwi adopts (and how it stays Kiwi)

1. **Eased wheel scroll** in plain JS (no dependency): fine pointers only, off
   under reduced motion, off inside scrollable elements, native for keyboard,
   touch and anchors.
2. **Line-mask heading reveal** for section titles: words grouped into lines at
   run time, each line rises from 110% inside a clipped wrapper, 70 ms stagger,
   Kiwi's house easing. Arabic is split by words, never by letters.
3. **One sticky statement** after the hero: a single sentence in Kiwi's voice,
   lit word by word as the reader scrolls (the page slows down once).
4. **Rhythm in the backgrounds**: a deep `--riad` band for the statement and the
   security section, a fine grain over the black so it stops banding, and the
   aura glows tied to scroll.
5. **Numbered hairline rows** for the feature list instead of another card grid.
6. Nothing invented: no new numbers, no logos, no testimonials. No italics, no
   em dashes, no `transition: all`, no scale on hover.
