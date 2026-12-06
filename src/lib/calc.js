// Pure calculation helpers that replace the Google Sheet's formulas.
// Keeping these as plain functions (not stored fields) means percentages
// and statuses are always derived fresh from raw attendance/training data.
//
// One module per area under lib/calc/. Import from here ("./calc") as before;
// code that loads with the first screen imports from the specific module.

export * from './calc/constants'
export * from './calc/dates'
export * from './calc/order'
export * from './calc/attendance'
export * from './calc/trainings'
export * from './calc/products'
export * from './calc/budget'
export * from './calc/inventory'
export * from './calc/students'
export * from './calc/streaks'
