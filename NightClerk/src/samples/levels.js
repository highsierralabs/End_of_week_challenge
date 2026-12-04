/** The short dial reading is exact only when the stored number equals its label. */
export function displayLevel(value, approximately='≈') {
  const label=value.toFixed(3);
  return Number(label)===value ? label : approximately+label;
}

/** Include the useful extra digits of a recorded peak without printing numerical noise. */
export function peakLevel(value) {
  const label=displayLevel(value,'about ');
  if(Number(value.toFixed(3))!==value && Number(value.toFixed(6))===value)
    return label+' (recorded '+value+')';
  return label;
}
