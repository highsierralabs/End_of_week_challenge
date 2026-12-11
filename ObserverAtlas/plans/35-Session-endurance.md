# 35 · A sustained visit

Status — implemented and verified

Owns — tools/endurance-proof.mjs, references/endurance/ and this plan. Depends on the integrated clock, relief, star register and globe, sighting rule and comparative almanac.

## Goal

Exercise one production page through repeated instrument changes and long stretches of astronomical time. Measure what happens to the visitor’s clock, the displayed skies, rendering work, dedicated workers, graphics contexts and requests as instruments open and close.

## Approach

Use a private production snapshot at the nested site path, an exclusive loopback port and one Chromium tab. Record a cold sample, a complete warm-up, then repeated equivalent use cycles. Check settled live worker and WebGL counts and idle activity, trial real-time playback with changing worlds, and inspect the visible readings at endpoints. Compare post-collection main-isolate heap only under controlled Chromium CDP. Record the sample size, method and limitations, and release every process.

## Acceptance

The result is reproducible from the production build with a single command. Qualify timing and memory findings with the environment and method. Diagnose any unexpected result by repeating the smallest realistic interaction before reporting a product defect. Summarise the measurements and any reproducible defect in references/endurance/.

## Results

Two independent production visits completed. The longer visit measured eighteen circuits in one live tab, including two warm-ups, then ran the ordinary clock forward 2,395 days and backwards 219 days. The 18 graphics contexts and 36 dedicated workers all closed. Closed instruments performed no measured drawing during ordinary playback. Twenty paused measurement windows produced zero main-page timer or animation callbacks and zero mutations in the two displayed plates.

The shorter repeat completed seven circuits. Both visits kept the circuit-end DOM and listener counts steady and requested resources only from their private production origin. The longer visit’s forced-collection JavaScript heap increased 1.29 MiB over sixteen post-warm-up circuits. No reproducible functional defect emerged. The actual growth and the scope of the timing and memory observations are recorded with the original samples. [Session measurements and method](../references/endurance/README.md)
