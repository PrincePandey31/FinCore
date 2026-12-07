export function containerSimulation(env: NodeJS.ProcessEnv = process.env) {
  if (env.FINCORE_CONTAINER_SIMULATION !== 'true') return false;
  if (env.NODE_ENV !== 'development' || env.AUTH_SIMULATED_MFA !== 'true') {
    throw new Error('Container simulation requires explicit development mode and simulated MFA');
  }
  return true;
}
export function listenHost() {
  return containerSimulation() ? '0.0.0.0' : '127.0.0.1';
}
export function analyticsOrigin() {
  return containerSimulation() ? 'http://analytics:8000' : 'http://127.0.0.1:8000';
}
