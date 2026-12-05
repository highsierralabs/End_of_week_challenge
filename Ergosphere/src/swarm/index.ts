// The swarm module's public face (plan T33): specs, sampling and the Float64 reference of the
// particles' motion. For tests and the dev page.
//
// The one thing to know before changing anything: the app's first load must not come through
// here. The render layer imports the files it needs directly, and nothing imports scenarios.ts
// (a plug-in file the registry loads by itself).
export { SWARM_COUNTS, SWARM_SPECS, swarmSpecFor, type SwarmPopulation, type SwarmSpec } from './specs';
export { sampleSwarm, populationCounts, type SampleBody, type SwarmSample } from './sample';
export { SWARM_ETA, SWARM_MAX_BODIES, SWARM_MAX_HOLES, SWARM_MAX_SUBSTEPS, swarmAccel, swarmAdvance, swarmBodyAt, swarmStepSize, type SwarmBody, type SwarmField, type SwarmHole, type SwarmParticle } from './integrate';
