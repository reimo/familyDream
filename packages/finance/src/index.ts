/**
 * @familydream/finance — the shared finance engine.
 *
 * CONTRACT (agreed in W0): every export below is used by the API, the game rules and the app.
 * Names and signatures must not change without updating all consumers.
 * All money values are integer cents (`Cents`). Rates are decimals (0.05 = 5% APR).
 * Pure functions only: no I/O, no Date.now(), no Math.random() (use seededRandom).
 */
export * from './money';
export * from './interest';
export * from './amortization';
export * from './credit';
export * from './investing';
export * from './budget';
